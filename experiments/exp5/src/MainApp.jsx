// src/MainApp.jsx
import './App.css';
import React, { useEffect, useRef, useState } from 'react';
import { pkConfig as C } from './config.js';
import { markSessionCompleted } from './lib/database.js';
import EntryFlow from './screens/EntryFlow.jsx';
import { usePhaseRouter } from './hooks/usePhaseRouter.js';
import { useParticipantProfile } from './hooks/useParticipantProfile.js';
import { useSessionPersistence } from './hooks/useSessionPersistence.js';
import { sampleHumanGapMs } from './lib/humanPace.js';
import { useTrialRunner } from './hooks/useTrialRunner.js';
import MaxSessionsScreen from './screens/MaxSessionsScreen.jsx';
import PreQuestionnaireScreen from './screens/PreQuestionnaireScreen.jsx';
import OnboardingScreen from './screens/OnboardingScreen.jsx';
import ScoreScreen from './screens/ScoreScreen.jsx';
import TargetAnnounceScreen from './screens/TargetAnnounceScreen.jsx';
import AuditScreen from './screens/AuditScreen.jsx';
import FetchingScreen from './screens/FetchingScreen.jsx';
import PostQuestionsScreen from './screens/PostQuestionsScreen.jsx';
import ResultsScreen from './screens/ResultsScreen.jsx';
import AutoAiCompleteScreen from './screens/AutoAiCompleteScreen.jsx';
import SummaryScreen from './screens/SummaryScreen.jsx';

// ── Monitoring helpers ────────────────────────────────────────────────────────

// Runtime configuration validation
function validateConfig() {
  const errors = [];

  if (!C.VISUAL_HZ || C.VISUAL_HZ <= 0)
    errors.push('VISUAL_HZ must be positive');
  if (!C.BLOCKS_TOTAL || C.BLOCKS_TOTAL <= 0)
    errors.push('BLOCKS_TOTAL must be positive');
  if (!C.TRIALS_PER_BLOCK || C.TRIALS_PER_BLOCK <= 0)
    errors.push('TRIALS_PER_BLOCK must be positive');
  if (!C.BITS_PER_BLOCK || C.BITS_PER_BLOCK <= 0)
    errors.push('BITS_PER_BLOCK must be positive');
  // Cross-validation: Ensure config values are consistent
  if (C.BITS_PER_BLOCK !== 1 + 2 * C.TRIALS_PER_BLOCK) {
    errors.push(
      `BITS_PER_BLOCK must equal 1 + 2*TRIALS_PER_BLOCK (expected ${1 + 2 * C.TRIALS_PER_BLOCK}, got ${C.BITS_PER_BLOCK})`,
    );
  }

  if (errors.length > 0) {
    throw new Error(
      `Configuration validation failed: ${errors.join(', ')}`,
    );
  }
}

// Validate configuration on load
validateConfig();

// ===== main =====
export default function MainApp() {
  // Auto-mode for baseline data collection (activated via URL hash #auto)
  const isAutoMode = window.location.hash === '#auto';
  // AI-mode for AI agent sessions (activated via URL hash #ai)
  const isAIMode = window.location.hash === '#ai';
  // Preview mode: jump straight to the invite/summary screen for UI review (activated via URL hash #preview)
  const isPreviewMode = window.location.hash === '#preview';
  const [autoSessionCount, setAutoSessionCount] = useState(0);
  const [autoSessionTarget, setAutoSessionTarget] = useState(
    isAIMode ? C.AI_MODE_SESSIONS : C.AUTO_MODE_SESSIONS,
  );

  // ---- participant profile, sign-in, session history
  const {
    loading: profileLoading,
    uid,
    participantHash,
    participantProfile,
    emailPlaintext,
    sessionCount,
    setSessionCount,
    usableSessionCount,
    pastH_s,
    pastH_d,
    pastBits,
    pastDemonBits,
    pastSubjectHits,
    pastDemonHits,
    pastDemonTrials,
    requireUid,
    loadParticipant,
    peekParticipant,
    initAutoParticipant,
    setCumulativeHistory,
  } = useParticipantProfile({ C });

  // ---- consent: email-contact permission (set in ConsentInfoPage.onAgree)
  // null until a consent page gives an answer this visit (returning participants skip consent,
  // so their earlier answer must not be overwritten)
  const emailOptInRef = useRef(null);

  // ---- target assignment
  const [target, setTarget] = useState(null);
  const targetAssignedRef = useRef(false);
  const targetRef = useRef(target); // Keep ref in sync for audit phase to avoid dependency issues

  useEffect(() => {
    if (targetAssignedRef.current) {
      return;
    }
    if (!target) {
      targetAssignedRef.current = true; // Set flag immediately to prevent second execution

      const randomByte = crypto.getRandomValues(new Uint8Array(1))[0];
      const randomBit = randomByte & 1;
      const t = randomBit ? 'BLUE' : 'ORANGE';
      setTarget(t);
    }
  }, [target]);

  // Keep targetRef in sync with target state
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  // Preview mode: jump to summary screen as soon as app is ready
  useEffect(() => {
    if (!isPreviewMode || profileLoading || !target) return;
    goToSummary();
  }, [isPreviewMode, profileLoading, target]); // eslint-disable-line react-hooks/exhaustive-deps

  // Set up the auto/AI-mode participant once uid is available.
  // Uses uid as participantHash so each fresh incognito/Puppeteer batch is isolated.
  const autoParticipantReadyRef = useRef(false);
  useEffect(() => {
    if (!isAutoMode && !isAIMode) return;
    if (profileLoading || !uid) return;
    if (autoParticipantReadyRef.current) return;
    autoParticipantReadyRef.current = true;
    initAutoParticipant();
  }, [isAutoMode, isAIMode, profileLoading, uid, initAutoParticipant]);

  const fetchTriggeredAtRef = useRef(null); // Capture when fetching was triggered (button press or auto-timer)
  const qrngProviderRef = useRef(null); // Track QRNG provider across blocks ('mixed' if it changes)
  const qrngProviderSeqRef = useRef([]); // Per-block provider labels, for RLE encoding at session end
  const allRawBitsRef = useRef([]); // Full 301-bit calls per block (assignment + both halves)

  // ---- phase & per-minute state
  const {
    phase,
    goToPreQ,
    goToOnboarding,
    goToTargetAnnounce,
    goToFetching,
    goToScore,
    goToRest,
    goToAudit,
    goToNext,
    goToPreparingNext,
    goToResults,
    goToSummary,
    goToDone,
    goToAutoComplete,
    goToAIComplete,
    goToMaxSessions,
  } = usePhaseRouter();
  const [blockIdx, setblockIdx] = useState(-1);
  const [lastBlock, setLastBlock] = useState(null);
  const [totals, setTotals] = useState({ k: 0, n: 0 });
  const [totalGhostHits, setTotalGhostHits] = useState(0);

  // Hurst delta tracking across blocks
  const [deltaHurstHistory, setDeltaHurstHistory] = useState([]);
  const [hurstSubjectHistory, setHurstSubjectHistory] = useState([]);
  const [hurstDemonHistory, setHurstDemonHistory] = useState([]);
  const [subjectBitsHistory, setSubjectBitsHistory] = useState([]);
  const [demonBitsHistory, setDemonBitsHistory] = useState([]);

  // ---- session persistence: runRef creation + aggregate writes + completion bookkeeping
  const {
    runRef,
    setRunRef,
    ensureRunDoc,
    lastPersistedBlockRef,
    saveSessionAggregates,
    resetCompletionFlag,
  } = useSessionPersistence({
    C,
    target,
    uid,
    requireUid,
    participantHash,
    isAutoMode,
    isAIMode,
    totals,
    totalGhostHits,
    deltaHurstHistory,
    hurstSubjectHistory,
    hurstDemonHistory,
    allRawBitsRef,
    qrngProviderRef,
    qrngProviderSeqRef,
    phase,
    sessionCount,
    usableSessionCount,
    subjectBitsHistory,
    demonBitsHistory,
    pastH_s,
    pastH_d,
    pastBits,
    pastDemonBits,
    pastSubjectHits,
    pastDemonHits,
    pastDemonTrials,
    participantProfile,
    emailPlaintext,
    emailOptInRef,
    onHistoryUpdated: setCumulativeHistory,
  });

  // ---- trial runner: refs, processTrials (internal), persistMinute (internal),
  //      fetching effect, audit effect, block-persistence effect
  const { refs: trialRunnerRefs, auditFinishedAtBlock } = useTrialRunner({
    C,
    phase,
    target,
    isAutoMode,
    isAIMode,
    goToScore,
    goToResults,
    runRef,
    blockIdx,
    setblockIdx,
    setLastBlock,
    setTotals,
    setTotalGhostHits,
    setDeltaHurstHistory,
    setHurstSubjectHistory,
    setHurstDemonHistory,
    setSubjectBitsHistory,
    setDemonBitsHistory,
    saveSessionAggregates,
    lastPersistedBlockRef,
    fetchTriggeredAtRef,
    allRawBitsRef,
    qrngProviderRef,
    qrngProviderSeqRef,
  });

  // Human pacing for #auto: when a block's score screen appears, draw this block-to-block gap
  // once (from the audit table if an audit break follows this block) and remember when the
  // block ended, so the wait before the next fetch can be measured from the block's end.
  const blockEndedAtRef = useRef(null);
  const drawnGapMsRef = useRef(null);
  useEffect(() => {
    if (phase !== 'score' || !isAutoMode) return;
    const doneIdx = trialRunnerRefs.blockIdxToPersistRef.current;
    const auditFollows =
      doneIdx >= 0 &&
      (doneIdx + 1) % C.AUDIT_EVERY_N_BLOCKS === 0 &&
      blockIdx < C.BLOCKS_TOTAL;
    blockEndedAtRef.current = Date.now();
    drawnGapMsRef.current = sampleHumanGapMs({ afterAudit: auditFollows });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isAutoMode]);

  // Auto-mode and AI-mode: Skip consent/questions, auto-restart, and auto-continue rest screens
  useEffect(() => {
    if (!isAutoMode && !isAIMode) return;

    // Auto-mode: skip all screens
    // AI-mode: skip consent/pre-questions
    if (
      phase === 'consent' ||
      phase === 'preQ'
    ) {
      goToOnboarding();
    } else if (phase === 'score' && isAutoMode) {
      // Auto-continue score screens in auto-mode
      const timer = setTimeout(() => {
        // Check if session is complete (all 40 blocks done)
        if (blockIdx >= C.BLOCKS_TOTAL) {
          goToResults();
        } else {
          // Check if audit is needed based on the just-completed block (not the incremented blockIdx)
          const completedBlockIdx =
            trialRunnerRefs.blockIdxToPersistRef.current;
          const needsAudit =
            completedBlockIdx >= 0 &&
            (completedBlockIdx + 1) % C.AUDIT_EVERY_N_BLOCKS === 0 &&
            blockIdx < C.BLOCKS_TOTAL;
          needsAudit ? goToAudit() : goToTargetAnnounce();
        }
      }, C.AUTO_MODE_REST_MS);
      return () => clearTimeout(timer);
    } else if (
      (phase === 'rest' || phase === 'target_announce') &&
      isAutoMode
    ) {
      // Auto-continue rest/target_announce screens in auto-mode. With human pacing, the whole
      // block-to-block gap was drawn from real human gaps when the score screen appeared; wait
      // out what is left of it, less the fetch itself (a first block has no earlier block).
      const elapsedMs = blockEndedAtRef.current
        ? Date.now() - blockEndedAtRef.current
        : 0;
      const gapMs = drawnGapMsRef.current ?? sampleHumanGapMs();
      const waitMs = C.AUTO_MODE_HUMAN_PACE
        ? Math.max(300, gapMs - elapsedMs - C.AUTO_MODE_FETCH_ALLOWANCE_MS)
        : C.AUTO_MODE_REST_MS;
      const timer = setTimeout(() => {
        blockEndedAtRef.current = null;
        drawnGapMsRef.current = null;
        fetchTriggeredAtRef.current = new Date().toISOString();
        goToFetching(); // Go to fetching phase instead of old startNextMinute
      }, waitMs);
      return () => clearTimeout(timer);
    } else if (phase === 'audit' && isAutoMode) {
      // Auto-continue audit screens in auto-mode, but only once the audit bits have come
      // back and been saved (same rule as the Continue button for human and AI sessions).
      if (auditFinishedAtBlock !== blockIdx) return;
      const timer = setTimeout(() => {
        goToTargetAnnounce();
      }, C.AUTO_MODE_REST_MS);
      return () => clearTimeout(timer);
    } else if (phase === 'results') {
      // Fire-and-forget — transition immediately like exp4; writes complete in background
      if (runRef) {
        const isFullSession =
          allRawBitsRef.current.length === C.BLOCKS_TOTAL;
        saveSessionAggregates().catch((err) =>
          console.error(
            'saveSessionAggregates failed (background):',
            err,
          ),
        );
        if (isFullSession) {
          markSessionCompleted(runRef).catch(console.error);
        }
      }
      isAIMode ? goToDone() : goToNext(); // #ai shows the wrap-up questionnaire (the agent's model answers it); #auto skips it
    } else if (
      (phase === 'done' && isAutoMode) ||
      phase === 'summary'
    ) {
      // Auto-mode: skip post-questionnaire; AI-mode: show questions for agent to fill
      goToNext();
    } else if (phase === 'next') {
      // Immediately transition to avoid re-triggering
      const newCount = autoSessionCount + 1;
      console.log(
        `[auto/ai] session finished: count ${autoSessionCount} -> ${newCount}, target ${autoSessionTarget}, ${newCount < autoSessionTarget ? 'starting another session' : 'complete'}`,
      );

      if (newCount < autoSessionTarget) {
        // Reset for next session
        setAutoSessionCount(newCount);
        goToPreparingNext();
      } else {
        setAutoSessionCount(newCount); // Update count before showing completion
        isAIMode ? goToAIComplete() : goToAutoComplete();
      }
    } else if (phase === 'preparing_next') {
      // Delayed reset to ensure clean state transition
      setTimeout(() => {
        // Reset state
        setRunRef(null);
        setblockIdx(-1);
        setTotals({ k: 0, n: 0 });
        setTotalGhostHits(0);
        setLastBlock(null);
        setDeltaHurstHistory([]);
        setHurstSubjectHistory([]);
        setHurstDemonHistory([]);
        setSubjectBitsHistory([]);
        setDemonBitsHistory([]);
        resetCompletionFlag();

        // Reset target flag so new target gets assigned
        targetAssignedRef.current = false;
        setTarget(null);

        // Reset per-session refs
        qrngProviderRef.current = null;
        qrngProviderSeqRef.current = [];
        allRawBitsRef.current = [];
        lastPersistedBlockRef.current = -1;
        trialRunnerRefs.blockIdxToPersistRef.current = -1;

        goToOnboarding();
      }, 100);
    }
    // Note: blockIdxToPersistRef is a ref, not state, so it doesn't need to be in the dep array
    // All goTo* functions, resetCompletionFlag, setRunRef, lastPersistedBlockRef are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isAutoMode,
    isAIMode,
    phase,
    blockIdx,
    auditFinishedAtBlock,
    autoSessionCount,
    autoSessionTarget,
    runRef,
    saveSessionAggregates,
  ]);

  // Note: processTrials, persistMinute, fetching effect, audit effect,
  // and block-persistence effect are owned by useTrialRunner above.

  // Note: Exit functionality removed - sessions complete automatically or handle early exits in useEffect

  // Ensure document is created early in onboarding phase.
  // Wait for uid — calling ensureRunDoc with uid=null triggers requireUid() which races
  // with the sign-in effect in useParticipantProfile and creates a duplicate anonymous user.
  useEffect(() => {
    if (phase === 'onboarding' && !runRef && target && uid) {
      console.log(
        '[ensureRunDoc] onboarding useEffect firing — calling ensureRunDoc',
      );
      ensureRunDoc().catch(console.error);
    }
  }, [phase, runRef, target, uid, ensureRunDoc]);

  // ===== flow gates =====
  if (profileLoading || !target) {
    return <div style={{ padding: 24 }}>Loading…</div>;
  }

  if (phase === 'consent') {
    // Auto and AI modes skip consent and questions
    if (isAutoMode || isAIMode) {
      goToOnboarding();
      return null;
    }
    return (
      <EntryFlow
        loadParticipant={loadParticipant}
        peekParticipant={peekParticipant}
        resetCompletionFlag={resetCompletionFlag}
        emailOptInRef={emailOptInRef}
        goToPreQ={goToPreQ}
        goToOnboarding={goToOnboarding}
        goToMaxSessions={goToMaxSessions}
      />
    );
  }

  // MAX SESSIONS REACHED
  if (phase === 'max_sessions') {
    return <MaxSessionsScreen />;
  }

  // PRE QUESTIONS - Skip for auto/AI modes
  if (phase === 'preQ') {
    // Auto and AI modes skip questions
    if (isAutoMode || isAIMode) {
      goToOnboarding();
      return null;
    }
    return <PreQuestionnaireScreen requireUid={requireUid} participantHash={participantHash} goToOnboarding={goToOnboarding} />;
  }

  // ONBOARDING
  if (phase === 'onboarding') {
    return <OnboardingScreen runRef={runRef} isAutoMode={isAutoMode} isAIMode={isAIMode} target={target} uid={uid} ensureRunDoc={ensureRunDoc} setblockIdx={setblockIdx} goToRest={goToRest} autoSessionCount={autoSessionCount} autoSessionTarget={autoSessionTarget} setAutoSessionTarget={setAutoSessionTarget} />;
  }

  // SCORE - Show last block results
  if (phase === 'score') {
    return <ScoreScreen lastBlock={lastBlock} blockIdx={blockIdx} completedBlockIdx={trialRunnerRefs.blockIdxToPersistRef.current} isAIMode={isAIMode} totals={totals} sessionCount={sessionCount} target={target} goToResults={goToResults} goToAudit={goToAudit} goToTargetAnnounce={goToTargetAnnounce} />;
  }

  // TARGET_ANNOUNCE / REST - Large target display with "I'm Ready" button
  if (phase === 'target_announce' || phase === 'rest') {
    return <TargetAnnounceScreen target={target} blockIdx={blockIdx} isAIMode={isAIMode} sessionCount={sessionCount} fetchTriggeredAtRef={fetchTriggeredAtRef} goToFetching={goToFetching} />;
  }

  // AUDIT - Rest & recovery screen with audit fetch in background
  if (phase === 'audit') {
    return <AuditScreen completedBlockIdx={trialRunnerRefs.blockIdxToPersistRef.current} isAIMode={isAIMode} auditFinishedAtBlock={auditFinishedAtBlock} blockIdx={blockIdx} sessionCount={sessionCount} goToTargetAnnounce={goToTargetAnnounce} />;
  }

  // FETCHING - Full-screen solid target color + white spinner (no flashing,
  // for photosensitivity safety; the spinner alone carries the loading signal)
  if (phase === 'fetching') {
    return <FetchingScreen target={target} />;
  }

  // RUNNING phase removed - trials process instantly now

  // POST QUESTIONS (shown after results screen — scoring already saved)
  if (phase === 'done') {
    // Auto-mode skips post-questionnaire (handled by useEffect); AI-mode renders it for the agent
    if (isAutoMode) {
      return null;
    }
    return <PostQuestionsScreen runRef={runRef} saveSessionAggregates={saveSessionAggregates} participantHash={participantHash} sessionCount={sessionCount} setSessionCount={setSessionCount} uid={uid} isAIMode={isAIMode} isAutoMode={isAutoMode} goToSummary={goToSummary} />;
  }

  // RESULTS
  if (phase === 'results') {
    // If session exited early (not all blocks completed), skip to summary
    const sessionCompleted = blockIdx >= C.BLOCKS_TOTAL;
    if (!sessionCompleted) {
      goToSummary();
      return null;
    }
    return <ResultsScreen deltaHurstHistory={deltaHurstHistory} totals={totals} pastDemonTrials={pastDemonTrials} pastSubjectHits={pastSubjectHits} sessionCount={sessionCount} goToDone={goToDone} />;
  }

  // AUTO-MODE / AI-MODE COMPLETION SCREEN
  if (phase === 'auto_complete' || phase === 'ai_complete') {
    return <AutoAiCompleteScreen phase={phase} autoSessionCount={autoSessionCount} />;
  }

  // FINAL SCREEN
  if (phase === 'summary') {
    return <SummaryScreen sessionCount={sessionCount} emailOptInRef={emailOptInRef} participantProfile={participantProfile} emailPlaintext={emailPlaintext} />;
  }
}
