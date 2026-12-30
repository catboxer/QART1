import { useState, useRef, useCallback, useEffect } from 'react';
import {
  createSession,
  saveSessionSummary,
  markSessionCompleted,
  recordSessionCompletedOnProfile,
  saveLinkageRecord,
} from '../lib/database.js';
import { packBitsToBase64, unpackBitsFromBase64 } from '../lib/rawBitsCodec.js';
import { normalCdf } from '../stats.js';
import { getReferralSource } from '../lib/referralSource.js';
import { flushAiTrace } from '../lib/aiTrace.js';

// Linear regression of ys ~ index; returns slope + two-tailed p-value.
function linReg(ys) {
  const n = ys.length;
  if (n < 3) return { slope: null, pValue: null };
  const xMean = (n - 1) / 2;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  const Sxx = ys.reduce((s, _, i) => s + (i - xMean) ** 2, 0);
  const Sxy = ys.reduce((s, y, i) => s + (i - xMean) * (y - yMean), 0);
  const slope = Sxy / Sxx;
  const intercept = yMean - slope * xMean;
  const sse = ys.reduce((s, y, i) => s + (y - (intercept + slope * i)) ** 2, 0);
  const seSlope = Math.sqrt(sse / (n - 2) / Sxx);
  const t = seSlope > 0 ? slope / seSlope : 0;
  return { slope, pValue: 2 * (1 - normalCdf(Math.abs(t))) };
}

// Run-length encode an array of strings → [{ provider, count }, ...]
// (objects, not [value, count] pairs: Firestore rejects nested arrays)
function rleEncode(arr) {
  if (!arr.length) return [];
  const out = [];
  let cur = arr[0], count = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === cur) { count++; }
    else { out.push({ provider: cur, count }); cur = arr[i]; count = 1; }
  }
  out.push({ provider: cur, count });
  return out;
}

/**
 * Owns Firestore run-doc creation and session-level aggregate writes.
 *
 * runRef is created lazily via ensureRunDoc — never derived from blockIdx or phase.
 * lastPersistedBlockRef lives here (persistence concern, not trial concern).
 *
 * @param {{
 *   C, target, uid, requireUid,
 *   participantHash, isAutoMode, isAIMode,
 *   phase, sessionCount, usableSessionCount,
 *   participantProfile, emailPlaintext, emailOptInRef, onHistoryUpdated,
 *   trial,  // the bundle from useTrialData(): totals, histories, and the provider / raw-bit refs
 *   past,   // history carried over from earlier sessions: { pastH_s, pastH_d, pastBits,
 *           //   pastDemonBits, pastSubjectHits, pastDemonHits, pastDemonTrials }
 * }} options
 */
export function useSessionPersistence({
  C, target, uid, requireUid,
  participantHash, isAutoMode, isAIMode,
  phase, sessionCount, usableSessionCount,
  participantProfile, emailPlaintext, emailOptInRef, onHistoryUpdated,
  trial, past,
}) {
  const {
    totals, totalGhostHits,
    deltaHurstHistory, hurstSubjectHistory, hurstDemonHistory,
    subjectBitsHistory, demonBitsHistory,
    allRawBitsRef, qrngProviderRef, qrngProviderSeqRef,
  } = trial;
  const {
    pastH_s, pastH_d, pastBits, pastDemonBits,
    pastSubjectHits = 0, pastDemonHits, pastDemonTrials,
  } = past;

  const [runRef, setRunRef] = useState(null);
  const ensureRunDocPromiseRef = useRef(null);
  const isCreatingDocRef = useRef(false);

  // lastPersistedBlockRef: persistence concern — guards double-saves across renders.
  // Reset to -1 on session reset (caller's responsibility via the returned setter).
  const lastPersistedBlockRef = useRef(-1);

  // ── ensureRunDoc: idempotent run-doc creation ────────────────────────────────
  const ensureRunDoc = useCallback(async () => {
    if (runRef) return runRef;

    // If already creating, wait for the existing promise
    if (isCreatingDocRef.current || ensureRunDocPromiseRef.current) {
      console.log('[ensureRunDoc] deduped — awaiting existing promise');
      return await ensureRunDocPromiseRef.current;
    }

    isCreatingDocRef.current = true;

    const createPromise = (async () => {
      try {
        if (!target)
          throw new Error('logic/order: target must be set before creating run');
        const uidNow = uid || (await requireUid());

        const now = new Date();
        const day_bucket = now.toISOString().slice(0, 10);

        // Environment diagnostics — undefined connection.effectiveType (Safari/Firefox) becomes null for Firestore.
        const user_agent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
        const connection_type = typeof navigator !== 'undefined' ? (navigator.connection?.effectiveType ?? null) : null;

        const docRef = await createSession({
          participant_id: uidNow,
          participant_hash: participantHash || null,
          // Session number this run was started as (sessionCount = completed before it).
          session_number: sessionCount + 1,
          referral_source: getReferralSource(), // ?src= code from the link, or null
          experimentId: C.EXPERIMENT_ID,
          blocks_planned: C.BLOCKS_TOTAL,
          timestamp: now.toISOString(),
          session_type: isAutoMode ? 'baseline' : isAIMode ? 'ai_agent' : 'human',
          app_version: C.APP_VERSION,
          // Between-block pacing: 'human' (gaps drawn from real human gaps) or 'fixed' (original
          // timers). Humans are neither; null. #ai sets window.__QART_PACING__ from ai-config.js.
          // #ai: which model/agent produced the session (set by ai-agent.js); null otherwise.
          ai_agent_info: isAIMode ? (window.__QART_AI__ || null) : null,
          pacing: isAutoMode
            ? (C.AUTO_MODE_HUMAN_PACE ? 'human' : 'fixed')
            : isAIMode
              ? (window.__QART_PACING__ || null)
              : null,
          day_bucket,
          user_agent,
          connection_type,
          exitedEarly: false,
        });
        setRunRef(docRef);
        return docRef;
      } catch (error) {
        console.error('[ensureRunDoc] addDoc FAILED:', error);
        throw error;
      } finally {
        ensureRunDocPromiseRef.current = null;
        isCreatingDocRef.current = false;
      }
    })();

    ensureRunDocPromiseRef.current = createPromise;
    return await createPromise;
  }, [runRef, target, uid, requireUid, isAutoMode, isAIMode, participantHash, sessionCount]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── saveSessionAggregates: end-of-session write ──────────────────────────────
  const saveSessionAggregates = useCallback(async () => {
    if (!runRef) return;

    try {
      const hitRate      = totals.n > 0 ? totals.k / totals.n        : 0.5;
      const ghostHitRate = totals.n > 0 ? totalGhostHits / totals.n  : 0.5;
      const subjectZ     = totals.n > 0
        ? (totals.k - totals.n * 0.5) / (0.5 * Math.sqrt(totals.n))
        : 0;

      const meanDH = deltaHurstHistory.length > 0
        ? deltaHurstHistory.reduce((a, b) => a + b, 0) / deltaHurstHistory.length
        : 0;

      const splitAt = Math.floor(C.BLOCKS_TOTAL / 2);
      const early = deltaHurstHistory.slice(0, splitAt);
      const late  = deltaHurstHistory.slice(splitAt);
      const mean_deltaH_early = early.length > 0
        ? early.reduce((a, b) => a + b, 0) / early.length : null;
      const mean_deltaH_late = late.length > 0
        ? late.reduce((a, b) => a + b, 0) / late.length : null;
      const { slope: reg_slope, pValue: reg_pValue } = linReg(deltaHurstHistory);

      const raw_bits_b64 = allRawBitsRef.current.length > 0
        ? packBitsToBase64(allRawBitsRef.current)
        : null;

      // Dev-mode round-trip integrity check — zero cost in production
      if (process.env.NODE_ENV === 'development' && raw_bits_b64) {
        const orig = allRawBitsRef.current;
        const rt = unpackBitsFromBase64(raw_bits_b64, orig.length, C.BITS_PER_BLOCK);
        let ok = rt.length === orig.length;
        if (ok) {
          const checkIdxs = [0, Math.floor(orig.length / 2), orig.length - 1];
          outer: for (const bi of checkIdxs) {
            if (rt[bi].length !== orig[bi].length) { ok = false; break; }
            for (let i = 0; i < orig[bi].length; i++) {
              if (rt[bi][i] !== orig[bi][i]) { ok = false; break outer; }
            }
          }
        }
        if (!ok) console.error('❌ raw_bits_b64 round-trip FAILED — packing corruption');
        else console.log(`✅ raw_bits_b64 round-trip OK (${orig.length} blocks × ${C.BITS_PER_BLOCK} bits)`);
      }

      await saveSessionSummary(
        runRef,
        {
          block_count_actual: deltaHurstHistory.length,
          blocks_expected: C.BLOCKS_TOTAL,
          // Re-saved here so the model names the API returned during the session are included.
          ...(isAIMode && window.__QART_AI__ ? { ai_agent_info: window.__QART_AI__ } : {}),
          qrng_provider: qrngProviderRef.current,
          qrng_provider_sequence: rleEncode(qrngProviderSeqRef.current),
          aggregates: {
            totalHits: totals.k,
            totalTrials: totals.n,
            totalGhostHits,
            hitRate,
            subjectZ,
            ghostHitRate,
            blocksCompleted: deltaHurstHistory.length,
            blocksPlanned: C.BLOCKS_TOTAL,
            sessionComplete: deltaHurstHistory.length >= C.BLOCKS_TOTAL,
            lastUpdated: new Date().toISOString(),
            hurst_subject: hurstSubjectHistory,
            hurst_demon: hurstDemonHistory,
            delta_h: deltaHurstHistory,
            hurstDelta: { mean: meanDH, blockDeltas: deltaHurstHistory },
          },
          ...(raw_bits_b64 ? { raw_bits_b64 } : {}),
          demon_hits_total:    totalGhostHits,
          demon_trials_total:  totals.n,
          demon_mean_hit_rate: ghostHitRate,
          monitoring: {
            mean_deltaH_early,
            mean_deltaH_late,
            difference: mean_deltaH_early !== null && mean_deltaH_late !== null
              ? mean_deltaH_late - mean_deltaH_early : null,
            reg_slope,
            reg_pValue,
          },
        },
      );

      if (isAIMode) await flushAiTrace(runRef, 'end'); // the calls made after the last block was saved

      console.log('✅ Session aggregates saved:', runRef.id, {
        hitRate, ghostHitRate, blocks: deltaHurstHistory.length,
      });
    } catch (error) {
      console.error('❌ Failed to save session aggregates:', error);
    }
  }, [runRef, totals, totalGhostHits, deltaHurstHistory, hurstSubjectHistory, hurstDemonHistory]); // eslint-disable-line react-hooks/exhaustive-deps

  // savedCompletionRef: guards against double-writing completion/profile data per session.
  // Reset via resetCompletionFlag() on session reset (ConsentGate.onAgree, preparing_next).
  const savedCompletionRef = useRef(false);

  const resetCompletionFlag = useCallback(() => {
    savedCompletionRef.current = false;
  }, []);

  // ── Completion effect: mark session complete, update participant profile,
  // and (for auto/AI back-to-back sessions) update in-memory cumulative history ──
  useEffect(() => {
    if (phase !== 'results') return;
    if (savedCompletionRef.current) return;

    const newCount = sessionCount + 1;
    const usableNewCount = usableSessionCount + 1;

    const newH_s       = [...pastH_s,       ...hurstSubjectHistory];
    const newH_d       = [...pastH_d,       ...hurstDemonHistory];
    const newBits      = [...pastBits,      ...subjectBitsHistory];
    const newDemonBits = [...pastDemonBits, ...demonBitsHistory];
    const newSubjectHits = pastSubjectHits + totals.k;
    const newDemonHits   = pastDemonHits   + totalGhostHits;
    const newDemonTrials = pastDemonTrials + totals.n;

    if (newH_s.length === 0) return;

    savedCompletionRef.current = true;

    if (participantHash) {
      // Only a session that ran every block counts as a session. A session cut short
      // (e.g. the random-number source went down) is still saved on its own record
      // (exitedEarly), but must not add to the participant's session count or totals.
      const isFullSession = !!runRef && allRawBitsRef.current.length === C.BLOCKS_TOTAL;

      if (isFullSession) {
        // Save the session aggregates (and raw_bits_b64) here: the score screen goes
        // straight to results after the last block, so nothing else saves them until the
        // post-survey is submitted, and a participant who leaves before that would lose them.
        // The post-survey saves them again afterwards, which just overwrites. The `completed`
        // flag is set here for the same reason.
        // Auto and AI sessions are skipped: MainApp's automation effect already saves them.
        if (!isAutoMode && !isAIMode) {
          saveSessionAggregates().catch((err) =>
            console.error('saveSessionAggregates failed (results):', err),
          );
        }
        markSessionCompleted(runRef).catch(console.error);

        // Participant profile: scalars only — no growing arrays
        recordSessionCompletedOnProfile(participantHash, {
          sessionType: isAutoMode ? 'baseline' : isAIMode ? 'ai' : 'human',
          // Only written when this session's consent gave an answer (returning
          // participants skip consent, so their earlier answer must not be overwritten).
          emailOptIn:
            emailPlaintext && typeof emailOptInRef?.current === 'boolean'
              ? emailOptInRef.current
              : undefined,
          isNewProfile: !participantProfile,
          hits: totals.k,
          trials: totals.n,
        }).catch((err) => console.error('Profile save failed:', err));
      }

      // Private linkage record: plaintext email, stored separately from research data
      if (emailPlaintext) {
        saveLinkageRecord(participantHash, {
          email: emailPlaintext,
          emailOptIn:
            typeof emailOptInRef?.current === 'boolean'
              ? emailOptInRef.current
              : undefined,
        }).catch((err) => console.error('Email lookup save failed:', err));
      }
    }

    // Update in-memory history for auto/AI back-to-back sessions so the next
    // session in the same browser instance starts with the correct accumulated data.
    if ((isAutoMode || isAIMode) && onHistoryUpdated) {
      onHistoryUpdated({
        h_s: newH_s, h_d: newH_d, bits: newBits, dBits: newDemonBits,
        subjectHits: newSubjectHits, dHits: newDemonHits, dTrials: newDemonTrials,
        count: newCount, usableCount: usableNewCount,
      });
    }
  }, [phase, sessionCount, usableSessionCount, participantProfile, participantHash, emailPlaintext, runRef, isAutoMode, isAIMode, onHistoryUpdated, hurstSubjectHistory, hurstDemonHistory, subjectBitsHistory, demonBitsHistory, totalGhostHits, totals.n, totals.k, pastH_s, pastH_d, pastBits, pastDemonBits, pastSubjectHits, pastDemonHits, pastDemonTrials, allRawBitsRef, C, saveSessionAggregates]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    runRef,
    setRunRef,             // for auto-mode session reset to clear runRef
    ensureRunDoc,
    lastPersistedBlockRef,
    saveSessionAggregates,
    resetCompletionFlag,
  };
}
