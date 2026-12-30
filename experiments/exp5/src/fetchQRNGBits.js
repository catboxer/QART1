// fetchQRNGBits.js
// Utility to fetch quantum bits on-demand using qrng-race or random-org endpoint
import { config } from './config.js';

// Session-level flag: once Outshift hits its daily limit, skip it for the rest of the session
let outshiftDailyLimited = false;

/**
 * Compute SHA-256 hash of a bitstream for cryptographic authentication
 * @param {string} bits - String of '0' and '1' characters
 * @returns {Promise<string>} - Hex-encoded SHA-256 hash
 */
async function hashBitstream(bits) {
  const encoder = new TextEncoder();
  const data = encoder.encode(bits);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fetch n bits from QRNG using the qrng-race endpoint
 * @param {number} nBits - Number of bits to fetch
 * @param {number} retries - Number of retry attempts (default 3)
 * @returns {Promise<{bits: string, hash: string, timestamp: string, source: string}>} - Bits with cryptographic authentication
 */
export async function fetchQRNGBits(nBits, retries = 3) {
  // SECURITY: Verify crypto APIs haven't been tampered with
  if (typeof window !== 'undefined') {
    if (!Object.isFrozen(crypto)) {
      throw new Error('SECURITY VIOLATION: crypto object has been unfrozen');
    }
    if (crypto.subtle && !Object.isFrozen(crypto.subtle)) {
      throw new Error('SECURITY VIOLATION: crypto.subtle has been unfrozen');
    }

    // SECURITY: Verify network APIs haven't been tampered with
    if (window.fetch !== window.__originalFetch) {
      throw new Error('SECURITY VIOLATION: fetch has been replaced');
    }
    if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest !== window.__originalXMLHttpRequest) {
      throw new Error('SECURITY VIOLATION: XMLHttpRequest has been replaced');
    }
  }

  const source = config.QRNG_SOURCE || 'qrng-race';

  // Handle test mode with crypto.getRandomValues
  if (source === 'crypto-test') {
    const nBytes = Math.ceil(nBits / 8);
    const randomBytes = new Uint8Array(nBytes);
    crypto.getRandomValues(randomBytes);

    let bits = '';
    for (const byte of randomBytes) {
      bits += (byte >>> 0).toString(2).padStart(8, '0');
    }
    const result = bits.slice(0, nBits);

    const hash = await hashBitstream(result);
    const timestamp = new Date().toISOString();

    return {
      bits: result,
      hash,
      timestamp,
      source: 'crypto-test'
    };
  }

  const endpoint =
    source === 'random-org'
      ? 'random-org-proxy'
      : source === 'quantis'
        ? 'quantis'
        : 'qrng-race';

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const nBytes = Math.ceil(nBits / 8);
      const MAX_CHUNK = 1024; // max bytes per request
      let allBits = '';
      let fetchedSource = endpoint;

      // Fetch in chunks if needed
      let remaining = nBytes;
      while (remaining > 0) {
        const chunk = Math.min(MAX_CHUNK, remaining);

        const skipParam =
          endpoint === 'quantis'
            ? '&fallback=lfdr' // Quantis down -> LFDR; source is recorded per block
            : outshiftDailyLimited
              ? '&skipOutshift=1'
              : '';
        const response = await fetch(`/.netlify/functions/${endpoint}?n=${chunk}${skipParam}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        // Reject fallback PRNG - we need true QRNG for valid data
        if (data.success === false || data.fallback === true || data.source === 'fallback_prng') {
          const reason = data.error || data.message || data.reason || 'unknown reason';

          // Check if this is a quota/exhaustion error (don't retry these)
          const isQuotaError = reason.toLowerCase().includes('quota') ||
            reason.toLowerCase().includes('exhausted') ||
            reason.toLowerCase().includes('rate limit') ||
            reason.toLowerCase().includes('insufficient');

          if (isQuotaError) {
            console.error(`❌ QRNG quota exhausted: ${reason} (no retry)`);
            throw new Error(`QRNG quota exhausted: ${reason} - DO NOT RETRY`);
          }

          throw new Error(`QRNG unavailable (${reason}) - fallback PRNG rejected for data integrity`);
        }

        if (!Array.isArray(data.bytes)) {
          throw new Error(`Invalid response: ${JSON.stringify(data)}`);
        }

        // A short read would silently shrink the block (and its halves): fail and retry instead.
        if (data.bytes.length !== chunk) {
          throw new Error(`Short QRNG read: asked for ${chunk} bytes, got ${data.bytes.length}`);
        }

        // Capture the actual provider (outshift / lfdr / anu)
        if (data.source) fetchedSource = data.source;

        // If Outshift hit its daily limit, skip it for the rest of this session
        if (data.outshift_daily_limit) outshiftDailyLimited = true;

        // Convert bytes to bits
        for (const byte of data.bytes) {
          allBits += (byte >>> 0).toString(2).padStart(8, '0');
        }

        remaining -= chunk;
      }

      if (allBits.length < nBits) {
        throw new Error(`Short QRNG read: needed ${nBits} bits, got ${allBits.length}`);
      }
      const result = allBits.slice(0, nBits);

      // Compute cryptographic hash for authentication
      const hash = await hashBitstream(result);
      const timestamp = new Date().toISOString();

      return {
        bits: result,
        hash,
        timestamp,
        source: fetchedSource
      };
    } catch (error) {
      console.error(`❌ Attempt ${attempt}/${retries} failed:`, error);

      // Check if this is a non-retryable error
      const isNonRetryable = error.message.includes('DO NOT RETRY') ||
        error.message.includes('quota exhausted');

      if (isNonRetryable || attempt === retries) {
        // Final attempt failed or non-retryable error
        console.error(`❌ ${isNonRetryable ? 'Non-retryable error' : 'All retry attempts exhausted'}`);
        throw error;
      }

      // Wait before retrying (exponential backoff)
      const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
}