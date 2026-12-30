import { useRef, useCallback, useEffect, useState } from 'react';
import {
  saveBlockResult,
  saveBlockCommit,
  saveAudit,
  recordAuditFailure,
  markSessionExitedEarly,
  saveSessionSummary,
} from '../lib/database.js';
import { fetchQRNGBits } from '../fetchQRNGBits.js';
import { flushAiTrace } from '../lib/aiTrace.js';
import { runNISTAudit } from '../nistTests.js';
import { splitBlockBits, computeBlockStats } from '../lib/trialBlock.js';
import {
  zFromBinom, twoSidedP, cumulativeRange,
  hurstApprox, lag1Autocorr, shannonEntropy,
} from '../stats.js';

/**
 * Owns all trial-execution concerns: refs, processTrials (INTERNAL),
 * persistMinute (INTERNAL), fetching effect, audit effect,
 * and the block-persistence effect.
 *
 * Trial state (blockIdx, totals, etc.) lives in MainApp to avoid a circular
 * dependency with useSessionPersistence, which closes over those same values.
 *
 * Non-negotiable invariant: processTrials is NOT in the public API.
 * blockIdxToPersistRef is written ONLY here, never re-derived from blockIdx.
 *
 * @param {{
 *   C, phase, target, isAutoMode, isAIMode,
 *   nav: { goToScore, goToResults },
 *   runRef,
 *   trial,   // the bundle from useTrialData(): block index, totals, histories, their setters, and the
 *            // fetchTriggeredAtRef / allRawBitsRef / qrngProviderRef / qrngProviderSeqRef refs
 *   saveSessionAggregates, lastPersistedBlockRef,
 * }} options
 */
export function useTrialRunner({
  C, phase, target, isAutoMode, isAIMode,
  nav, runRef, trial,
  saveSessionAggregates, lastPersistedBlockRef,
}) {
  const { goToScore, goToResults } = nav;
  const {
    blockIdx, setblockIdx, setLastBlock,
    setTotals, setTotalGhostHits,
    setDeltaHurstHistory, setHurstSubjectHistory, setHurstDemonHistory,
    setSubjectBitsHistory, setDemonBitsHistory,
    fetchTriggeredAtRef, allRawBitsRef, qrngProviderRef, qrngProviderSeqRef,
  } = trial;

  // ── Block-data refs ──────────────────────────────────────────────────────────
  const bitsRef      = useRef([]);
  const demonBitsRef = useRef([]);
  const hitsRef      = useRef(0);
  const demonHitsRef = useRef(0);
  const blockAuthRef = useRef(null);
  const auditAuthRef = useRef(null);

  // Block index (blockIdx at the time) of the last audit break whose audit bits have come
  // back and been saved (or whose fetch failed). The audit screen keeps Continue disabled,
  // and auto-mode waits, until this equals the current blockIdx, so moving on never
  // cancels an audit that is still in flight. Same rule for human, auto and AI sessions.
  const [auditFinishedAtBlock, setAuditFinishedAtBlock] = useState(-1);

  // Written once per block in the fetching effect BEFORE processTrials increments blockIdx.
  // Never re-derived from blockIdx or history lengths.
  const blockIdxToPersistRef = useRef(-1);

  // ── processTrials — INTERNAL, not in public API ──────────────────────────────
  const processTrials = useCallback(
    (quantumBits) => {
      if (quantumBits.length !== C.BITS_PER_BLOCK) {
        throw new Error(`Expected ${C.BITS_PER_BLOCK} bits, got ${quantumBits.length}`);
      }

      // Reset per-block refs
      bitsRef.current      = [];
      demonBitsRef.current = [];
      hitsRef.current      = 0;
      demonHitsRef.current = 0;

      const targetBit = target === 'BLUE' ? 1 : 0;

      const { parsedSubjectBits, parsedDemonBits } = splitBlockBits(quantumBits, C.TRIALS_PER_BLOCK);
      const { k, kd, blockSubjHurst, blockPCSHurst, blockDeltaH, blockSummary } =
        computeBlockStats(parsedSubjectBits, parsedDemonBits, targetBit);

      bitsRef.current      = parsedSubjectBits;
      demonBitsRef.current = parsedDemonBits;
      hitsRef.current      = k;
      demonHitsRef.current = kd;

      setLastBlock(blockSummary);
      setTotals((t) => ({ k: t.k + k, n: t.n + parsedSubjectBits.length }));
      setTotalGhostHits((t) => t + kd);
      setDeltaHurstHistory((prev) => [...prev, blockDeltaH]);
      setHurstSubjectHistory((prev) => [...prev, blockSubjHurst]);
      setHurstDemonHistory((prev) => [...prev, blockPCSHurst]);
      setSubjectBitsHistory((prev) => [...prev, parsedSubjectBits]);
      setDemonBitsHistory((prev) => [...prev, parsedDemonBits]);

      // Increment block index last — the block-persistence effect fires on this change
      setblockIdx((prev) => prev + 1);
    },
    [target], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ── persistMinute — INTERNAL ────────────────────────────────────────────────
  const persistMinute = useCallback(async () => {
    if (!runRef) return;

    const saveBlockIdx = blockIdxToPersistRef.current;
    if (saveBlockIdx < 0 || saveBlockIdx >= C.BLOCKS_TOTAL) return;

    const n  = C.TRIALS_PER_BLOCK;
    const k  = hitsRef.current;
    const kd = demonHitsRef.current;

    const z    = zFromBinom(k, n, 0.5);
    const pTwo = twoSidedP(z);
    const zd   = zFromBinom(kd, n, 0.5);
    const pd   = twoSidedP(zd);

    // Subject metrics
    const cohRange = cumulativeRange(bitsRef.current);
    const hurst    = hurstApprox(bitsRef.current);
    const ac1      = lag1Autocorr(bitsRef.current);

    // Demon metrics
    const dCohRange = cumulativeRange(demonBitsRef.current);
    const dHurst    = hurstApprox(demonBitsRef.current);
    const dAc1      = lag1Autocorr(demonBitsRef.current);

    // Entropy
    const blockSubjEntropy  = bitsRef.current.length > 0      ? shannonEntropy(bitsRef.current)      : null;
    const blockDemonEntropy = demonBitsRef.current.length > 0  ? shannonEntropy(demonBitsRef.current) : null;

    // k2 split
    const half = Math.floor(n / 2);
    const blockK2Subj = [
      shannonEntropy(bitsRef.current.slice(0, half)),
      shannonEntropy(bitsRef.current.slice(half)),
    ];
    const blockK2Demon = [
      shannonEntropy(demonBitsRef.current.slice(0, half)),
      shannonEntropy(demonBitsRef.current.slice(half)),
    ];

    // k3 split
    const third = Math.floor(n / 3);
    const blockK3Subj = [
      shannonEntropy(bitsRef.current.slice(0, third)),
      shannonEntropy(bitsRef.current.slice(third, 2 * third)),
      shannonEntropy(bitsRef.current.slice(2 * third)),
    ];
    const blockK3Demon = [
      shannonEntropy(demonBitsRef.current.slice(0, third)),
      shannonEntropy(demonBitsRef.current.slice(third, 2 * third)),
      shannonEntropy(demonBitsRef.current.slice(2 * third)),
    ];

    const targetBit = target === 'BLUE' ? 1 : 0;

    await saveBlockResult(
      runRef,
      saveBlockIdx,
      {
        idx:       saveBlockIdx,
        kind:      'instant',
        ended_by:  'instant_process',
        fetch_triggered_at: fetchTriggeredAtRef.current,

        // Subject
        n, hits: k, z, pTwo,
        coherence: { cumRange: cohRange, hurst },
        resonance: { ac1 },

        // Demon
        demon_hits: kd, demon_z: zd, demon_pTwo: pd,
        demon_metrics: {
          coherence: { cumRange: dCohRange, hurst: dHurst },
          resonance: { ac1: dAc1 },
        },

        // Entropy
        entropy: {
          block_idx:           saveBlockIdx,
          block_timestamp:     new Date().toISOString(),
          block_entropy_subj:  blockSubjEntropy,
          block_entropy_demon: blockDemonEntropy,
          block_k2_subj:       blockK2Subj,
          block_k2_demon:      blockK2Demon,
          block_k3_subj:       blockK3Subj,
          block_k3_demon:      blockK3Demon,
          bits_count:          n,
        },

        // Raw trial data
        trial_data: {
          subject_bits: bitsRef.current,
          demon_bits:   demonBitsRef.current,
          target_bit:   targetBit,
          trial_count:  n,
        },

        // Hurst delta
        hurst_delta: {
          subject: hurst,
          pcs:     dHurst,
          delta:   hurst - dHurst,
        },

        // Cryptographic auth
        auth: blockAuthRef.current
          ? {
              hash:      blockAuthRef.current.hash,
              timestamp: blockAuthRef.current.timestamp,
              source:    blockAuthRef.current.source,
              bitCount:  blockAuthRef.current.bitCount,
            }
          : null,
      },
    );

    // #ai: save which model answered (set by ai-agent.js) after every block, not only at the end,
    // so a session that stops part-way still records its model, fingerprints and call ids.
    if (isAIMode && window.__QART_AI__) {
      await saveSessionSummary(runRef, { ai_agent_info: window.__QART_AI__ });
    }
    if (isAIMode) await flushAiTrace(runRef, saveBlockIdx);
  }, [runRef, target]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fetching effect ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'fetching') return;
    let isCancelled = false;

    (async () => {
      let stage = 'qrng'; // which step was running if something throws: 'qrng' or 'commit'
      try {
        const quantumData = await fetchQRNGBits(C.BITS_PER_BLOCK);
        if (isCancelled) return;

        // Capture blockIdx BEFORE processTrials increments it — invariant #1
        blockIdxToPersistRef.current = blockIdx;

        blockAuthRef.current = {
          hash:     quantumData.hash,
          timestamp: quantumData.timestamp,
          source:   quantumData.source,
          bitCount: quantumData.bits.length,
        };

        // ANTI-TIMING-ATTACK: commit bits to Firestore before processing
        stage = 'commit';
        if (runRef) {
          await saveBlockCommit(runRef, blockIdx, {
            blockIdx,
            bits: quantumData.bits,
            auth: {
              hash:      quantumData.hash,
              timestamp: quantumData.timestamp,
              source:    quantumData.source,
              bitCount:  quantumData.bits.length,
            },
            clientCommitTime: new Date().toISOString(),
            target,
          });
        }
        if (isCancelled) return; // effect was torn down during the write: do not also score this block

        // Track provider, only now that the block is committed (a failed commit leaves no
        // entry, so the provider sequence always lines up with the blocks that were recorded)
        const src = quantumData.source;
        qrngProviderSeqRef.current.push(src);
        if (qrngProviderRef.current === null) {
          qrngProviderRef.current = src;
        } else if (qrngProviderRef.current !== src && qrngProviderRef.current !== 'mixed') {
          qrngProviderRef.current = 'mixed';
        }

        allRawBitsRef.current.push(quantumData.bits.split('').map(Number));

        processTrials(quantumData.bits);
        goToScore();
      } catch (error) {
        console.error('❌ Failed to fetch bits:', error);
        const errorDetails = {
          message:   error.message || String(error),
          stack:     error.stack,
          timestamp: new Date().toISOString(),
        };
        console.error('📋 Error details:', errorDetails);

        if (!isCancelled) {
          if (runRef) {
            await markSessionExitedEarly(runRef, {
              // A failed Firestore write is not a QRNG outage: keep them apart in the data.
              exit_reason:         stage === 'commit' ? 'commit_failed' : 'qrng_unavailable',
              exit_error_details:  errorDetails,
              exit_block_index:    blockIdx,
            });
          }
          await saveSessionAggregates();
          goToResults();
        }
      }
    })();

    return () => { isCancelled = true; };
  }, [phase, blockIdx, processTrials, isAutoMode, isAIMode, runRef, target, saveSessionAggregates]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear the "audit finished" marker whenever we are not on the audit screen, so a later
  // audit (or the next back-to-back session) always starts as not finished.
  useEffect(() => {
    if (phase !== 'audit') setAuditFinishedAtBlock(-1);
  }, [phase]);

  // ── Audit effect ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'audit') return;

    let isCancelled = false;

    (async () => {
      try {
        const auditData = await fetchQRNGBits(C.AUDIT_BITS_PER_BREAK);
        if (isCancelled) return;

        auditAuthRef.current = {
          hash:     auditData.hash,
          timestamp: auditData.timestamp,
          source:   auditData.source,
          bitCount: auditData.bits.length,
        };

        const nistResults = runNISTAudit(auditData.bits);
        const isRandom    = nistResults.allTestsPass;
        const ones        = auditData.bits.split('').filter((b) => b === '1').length;
        const proportion  = ones / C.AUDIT_BITS_PER_BREAK;

        const validationStats = {
          nist: {
            allPass:    nistResults.allTestsPass,
            frequency:  {
              pValue: nistResults.tests.frequency.pValue,
              pass:   nistResults.tests.frequency.pass,
            },
            runs: {
              pValue:   nistResults.tests.runs.pValue,
              pass:     nistResults.tests.runs.pass,
              observed: nistResults.tests.runs.runsObserved,
            },
            longestRun: {
              pValue:     nistResults.tests.longestRun.pValue,
              pass:       nistResults.tests.longestRun.pass,
              chiSquared: nistResults.tests.longestRun.statistic,
              df:         nistResults.tests.longestRun.degreesOfFreedom,
            },
          },
          length:    auditData.bits.length,
          ones,
          onesRatio: (ones / auditData.bits.length).toFixed(4),
          reference: nistResults.reference,
        };

        const auditBitArray = auditData.bits.split('').map((b) => parseInt(b));
        const auditEntropy  = shannonEntropy(auditBitArray);

        if (runRef) {
          await saveAudit(runRef, blockIdx, {
            blockAfter:   blockIdx,
            totalBits:    C.AUDIT_BITS_PER_BREAK,
            auditBits:    auditData.bits,
            ones,
            proportion,
            entropy:      auditEntropy,
            isRandom,
            validation:   validationStats,
            timestamp:    Date.now(),
            auth: {
              hash:      auditData.hash,
              timestamp: auditData.timestamp,
              source:    auditData.source,
            },
          });

          if (!isRandom) {
            await recordAuditFailure(runRef, blockIdx);
          }
        }
      } catch (error) {
        console.error('❌ Audit failed:', error);
        // Don't block progression on audit failure
      } finally {
        if (!isCancelled) setAuditFinishedAtBlock(blockIdx);
      }
    })();

    return () => { isCancelled = true; };
  }, [phase, blockIdx, runRef]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Block-persistence effect ─────────────────────────────────────────────────
  // Fires when blockIdx increments (same render as processTrials).
  // lastPersistedBlockRef guards against double-saves.
  useEffect(() => {
    const blockToSave = blockIdxToPersistRef.current;
    if (blockToSave < 0 || lastPersistedBlockRef.current >= blockToSave || !runRef) return;
    lastPersistedBlockRef.current = blockToSave;
    persistMinute().catch((err) => {
      console.error('❌ Failed to save block data:', err);
    });
  }, [blockIdx, runRef, persistMinute]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    auditFinishedAtBlock,
    refs: {
      blockIdxToPersistRef,
      blockAuthRef,
      auditAuthRef,
      bitsRef,
      demonBitsRef,
      hitsRef,
      demonHitsRef,
    },
  };
}
