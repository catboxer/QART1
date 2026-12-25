import React from 'react';
import { pkConfig as C } from '../config.js';

export default function TargetAnnounceScreen({ target, blockIdx, isAIMode, sessionCount, fetchTriggeredAtRef, goToFetching }) {
  const targetColor = target === 'BLUE' ? '#1e40af' : '#ea580c';
  const targetEmoji = target === 'BLUE' ? '🟦' : '🟠';
  const isFirstBlock = blockIdx === 0;

  // Expose state for AI agent to read
  if (isAIMode && typeof window !== 'undefined') {
    window.expState = {
      target,
      score: 0,
      hits: 0,
      trials: 0,
      totalTrials: C.TRIALS_PER_BLOCK,
      blockIdx: blockIdx,
      totalBlocks: C.BLOCKS_TOTAL,
    };
  }

  return (
    <div
      style={{
        padding: 24,
        textAlign: 'center',
        maxWidth: 600,
        margin: '0 auto',
      }}
    >
      {/* Large target display */}
      <div
        style={{
          padding: 60,
          background: '#f9f9f9',
          borderRadius: 20,
          border: `4px solid ${targetColor}`,
          marginBottom: 40,
        }}
      >
        <p
          style={{
            fontSize: 24,
            fontWeight: 'bold',
            marginBottom: 20,
            color: '#666',
          }}
        >
          Your Target:
        </p>
        <div
          style={{ fontSize: 96, marginBottom: 10, lineHeight: 1 }}
        >
          {targetEmoji}
        </div>
        <div
          style={{
            fontSize: 48,
            fontWeight: 'bold',
            color: targetColor,
          }}
        >
          {target}
        </div>
      </div>

      {/* Ready prompt */}
      <div
        style={{
          padding: 24,
          background: '#f0f7ff',
          borderRadius: 12,
          border: '2px solid #3b82f6',
          marginBottom: 24,
        }}
      >
        <p
          style={{
            fontSize: 18,
            marginBottom: 16,
            fontWeight: 500,
          }}
        >
          {isFirstBlock
            ? 'Ready to begin?'
            : 'Ready for the next block?'}
        </p>
        <p style={{ fontSize: 16, marginBottom: 8, color: '#555' }}>
          We're about to fetch quantum data from the QRNG.
        </p>
        <p
          style={{ fontSize: 16, marginBottom: 20, color: '#555' }}
        >
          <strong>
            Bring your attention to your target color and form your
            intent before clicking the button.
          </strong>
        </p>
        <p>Click when ready.</p>
        <button
          onClick={() => {
            fetchTriggeredAtRef.current = new Date().toISOString();
            goToFetching();
          }}
          style={{
            padding: '16px 48px',
            fontSize: 20,
            fontWeight: 'bold',
            borderRadius: 8,
            border: 'none',
            background: '#10b981',
            color: '#fff',
            cursor: 'pointer',
            transition: 'transform 0.1s',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
          }}
          onMouseDown={(e) =>
            (e.currentTarget.style.transform = 'scale(0.95)')
          }
          onMouseUp={(e) =>
            (e.currentTarget.style.transform = 'scale(1)')
          }
          onMouseLeave={(e) =>
            (e.currentTarget.style.transform = 'scale(1)')
          }
        >
          I'm Ready
        </button>
      </div>

      <div style={{ fontSize: 14, opacity: 0.75, marginTop: 16 }}>
        Block {blockIdx + 1} of {C.BLOCKS_TOTAL}
        {sessionCount > 0 && (
          <span
            style={{
              marginLeft: 10,
              fontSize: 11,
              color: '#9ca3af',
            }}
          >
            · Session {sessionCount + 1}
          </span>
        )}
      </div>
    </div>
  );
}
