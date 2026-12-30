import React, { useEffect, useRef } from 'react';
import { pkConfig as C } from '../config.js';
import { FRIENDLY_TITLE } from '../studyInfo.js';

export default function OnboardingScreen({ runRef, isAutoMode, isAIMode, target, uid, ensureRunDoc, setblockIdx, goToRest, autoSessionCount, autoSessionTarget, setAutoSessionTarget }) {
  const canContinue = !!runRef; // Live mode - no tapes needed

  // Auto-mode start: once runRef is ready OR the target is assigned (for subsequent sessions),
  // create the run doc, then go to rest (auto-mode then triggers fetching). Runs once per visit
  // to this screen. The uid guard prevents racing with useParticipantProfile's sign-in effect.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!isAutoMode || autoStartedRef.current) return;
    if (!((canContinue || target) && uid)) return;
    autoStartedRef.current = true;
    ensureRunDoc()
      .then(() => {
        setblockIdx(0); // Initialize to 0 for first block
        goToRest();
      })
      .catch((err) => {
        autoStartedRef.current = false; // allow a retry on the next change
        console.error('❌ AUTO-MODE: Failed to initialize runRef:', err);
      });
  }, [isAutoMode, canContinue, target, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // AI mode: create the run doc early so Continue is enabled (the AI still has to click it).
  // MainApp has the same effect; ensureRunDoc de-duplicates, so this is only a backup.
  useEffect(() => {
    if (isAIMode && !canContinue && target && uid) {
      ensureRunDoc().catch((err) =>
        console.error('❌ AI-MODE: Failed to initialize runRef:', err),
      );
    }
  }, [isAIMode, canContinue, target, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show auto-mode status if active
  if (isAutoMode) {

    const isComplete = autoSessionCount >= autoSessionTarget;

    return (
      <div style={{ padding: 24, maxWidth: 760 }}>
        <h1>🤖 Auto-Mode Baseline Collection</h1>

        {autoSessionCount === 0 && (
          <div
            style={{
              marginBottom: 20,
              padding: 20,
              background: '#f0f0f0',
              borderRadius: 8,
            }}
          >
            <label
              style={{
                display: 'block',
                marginBottom: 5,
                fontWeight: 'bold',
              }}
            >
              Number of sessions to run:
            </label>
            <input
              type="number"
              value={autoSessionTarget}
              onChange={(e) =>
                setAutoSessionTarget(
                  Math.max(1, parseInt(e.target.value) || 1),
                )
              }
              min="1"
              max="1000"
              style={{
                padding: '8px',
                width: '100px',
                marginRight: 10,
              }}
            />
            <span style={{ fontSize: 12, color: '#666' }}>
              (Each session = {C.BLOCKS_TOTAL} blocks)
            </span>
          </div>
        )}

        <p style={{ fontSize: 18, marginTop: 20 }}>
          Sessions:{' '}
          <strong>
            {autoSessionCount} / {autoSessionTarget}
          </strong>
        </p>

        {isComplete ? (
          <p
            style={{
              color: '#1a8f1a',
              fontWeight: 'bold',
              marginTop: 10,
            }}
          >
            ✅ All sessions complete! Check QA dashboard.
          </p>
        ) : (
          <p style={{ color: '#666', marginTop: 10 }}>
            {canContinue ? 'Running...' : 'Starting...'}
          </p>
        )}
      </div>
    );
  }

  // Expose canContinue for AI agent polling (avoids waitForFunction DOM starvation)
  if (isAIMode && typeof window !== 'undefined') {
    window.expState = {
      phase: 'onboarding',
      canContinue,
      target,
      blockIdx: 0,
      totalBlocks: C.BLOCKS_TOTAL,
    };
  }

  return (
    <div
      style={{ padding: 24, maxWidth: 760, position: 'relative' }}
    >
      <h1>{isAIMode ? '🤖 AI Agent Mode' : FRIENDLY_TITLE}</h1>

      <div style={{ marginBottom: 30, marginTop: 30 }}>
        <h3 style={{ color: '#2c3e50', marginBottom: 15 }}>
          What to Expect:
        </h3>
        <ul style={{ fontSize: 16, lineHeight: 1.8 }}>
          {target && (
            <li>
              Your target color for this session is{' '}
              <strong
                style={{
                  color: target === 'BLUE' ? '#1e40af' : '#ea580c',
                }}
              >
                {target}
              </strong>
              .
            </li>
          )}
          <li>
            You'll complete {C.BLOCKS_TOTAL} short blocks with
            breaks between each. <b>Before </b>each block begins,
            take a moment to settle and direct your attention toward
            your chosen target color. This focus should begin just
            before you start the block and continue through the
            fetch period.
          </li>
          <li>
            <strong>Critical moment:</strong> Immediately before and
            as you click <em>"I'm Ready"</em>, the system will
            retrieve quantum random data while your target color
            fills the screen.{' '}
            <strong>
              This is the period to sustain clear, steady focus on
              your target color. Focus your intention before and
              during your click of the I'm Ready button.
            </strong>
          </li>

          <li>
            You will see your target color displayed steadily during
            the fetch, with a loading spinner. After the quantum
            data is retrieved, results appear instantly. The goal is
            to score over 50% as often as possible.
          </li>
          <li>
            During breaks take a moment to breathe and clear your
            mind.
          </li>
        </ul>
      </div>

      {/* Continue button */}
      <div style={{ textAlign: 'center', marginTop: 40 }}>
        <button
          onClick={() => {
            if (canContinue) {
              setblockIdx(0);
              goToRest();
            }
          }}
          disabled={!canContinue}
          style={{
            padding: '20px 60px',
            fontSize: 20,
            fontWeight: 'bold',
            background: canContinue ? '#10b981' : '#ccc',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            cursor: canContinue ? 'pointer' : 'not-allowed',
            boxShadow: canContinue
              ? '0 4px 6px rgba(0,0,0,0.1)'
              : 'none',
          }}
        >
          Continue
        </button>
      </div>
    </div>
  );
}
