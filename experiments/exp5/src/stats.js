// Statistics used by the trial code: the normal CDF, binomial z and p, entropy, and the
// per-block coherence (cumulative range, Hurst) and resonance (lag-1 autocorrelation) measures.
// One file. The functions are unchanged from the earlier src/stats/ folder (common, binomial,
// coherence, resonance); regression-test-hurst.mjs checks the Hurst values against the Exp4 data.

// ── Core shared helpers ──────────────────────────────────────────────────────

// Fast erf approximation (Abramowitz & Stegun 7.1.26)
export function erfApprox(x) {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const a1 = 0.254829592,
    a2 = -0.284496736,
    a3 = 1.421413741,
    a4 = -1.453152027,
    a5 = 1.061405429,
    p = 0.3275911;
  const t = 1 / (1 + p * x);
  const y =
    1 -
    ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) *
      t *
      Math.exp(-x * x);
  return sign * y;
}

// Standard normal CDF Φ(x)
export function normalCdf(x) {
  return 0.5 * (1 + erfApprox(x / Math.SQRT2));
}

// Binary Shannon entropy (in bits per symbol, 0..1)
export function shannonEntropy(bits) {
  const n = bits.length;
  if (n === 0) return null;
  const ones = bits.reduce((a, b) => a + b, 0);
  const p = ones / n;
  if (p === 0 || p === 1) return 0;
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

// ── Binomial ─────────────────────────────────────────────────────────────────

export function zFromBinom(k, n, p0 = 0.5) {
  if (!n) return 0;
  const mu = n * p0,
    sd = Math.sqrt(n * p0 * (1 - p0)) || 1;
  return (k - mu) / sd;
}
// Two-sided p-value from z
export function twoSidedP(z) {
  const phi = (x) => 0.5 * (1 + erfApprox(x / Math.SQRT2));
  return Math.max(0, Math.min(1, 2 * (1 - phi(Math.abs(z)))));
}

// Coherence: cumulative ±1 walk range
export function cumulativeRange(bits /* 0/1 */) {
  let pos = 0,
    minPos = 0,
    maxPos = 0;
  for (const b of bits) {
    pos += b ? 1 : -1;
    if (pos < minPos) minPos = pos;
    if (pos > maxPos) maxPos = pos;
  }
  return maxPos - minPos;
}
// Rough Hurst via R/S on ±1 mapping
export function hurstApprox(bits) {
  const n = bits.length;
  if (n < 20) return 0.5;
  const x = bits.map((b) => (b ? 1 : -1));
  const mean = x.reduce((a, b) => a + b, 0) / n;
  let y = 0,
    minY = 0,
    maxY = 0,
    s2 = 0;
  for (let i = 0; i < n; i++) {
    const d = x[i] - mean;
    y += d;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    s2 += d * d;
  }
  const R = maxY - minY;
  const S = Math.sqrt(s2 / n) || 1;
  return Math.max(0, Math.min(1, Math.log(R / S || 1) / Math.log(n)));
}

// Resonance: lag-1 autocorrelation (on ±1 mapping)
export function lag1Autocorr(bits) {
  const n = bits.length;
  if (n < 3) return 0;
  const x = bits.map((b) => (b ? 1 : -1));
  const mean = x.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    const d = x[i] - mean;
    den += d * d;
    if (i > 0) num += (x[i - 1] - mean) * (x[i] - mean);
  }
  return den ? num / den : 0;
}
