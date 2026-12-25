import React from 'react';
import { pkConfig as C } from '../config.js';

export default function AuditScreen({ completedBlockIdx, isAIMode, auditFinishedAtBlock, blockIdx, sessionCount, goToTargetAnnounce }) {
  // Use the just-completed block for display
  const completedBlockNum = completedBlockIdx + 1;
  // Continue stays disabled until the audit bits have come back and been saved
  // #ai sessions skip the gate while C.AI_MODE_WAIT_FOR_AUDIT is false (bisecting the agent
  // page-loss problem); humans and #auto always wait.
  const auditDone =
    (isAIMode && !C.AI_MODE_WAIT_FOR_AUDIT) || auditFinishedAtBlock === blockIdx;

  return (
    <div
      style={{
        padding: 24,
        textAlign: 'center',
        maxWidth: 600,
        margin: '0 auto',
      }}
    >
      <h2 style={{ marginBottom: 32 }}>
        Block {completedBlockNum} Complete
      </h2>

      {/* Audit rest prompt */}
      <div
        style={{
          marginTop: 32,
          padding: 32,
          background: '#f0fdf4',
          borderRadius: 12,
          border: '2px solid #10b981',
        }}
      >
        <h3 style={{ color: '#059669', marginBottom: 16 }}>
          Rest & Recovery
        </h3>
        <p
          style={{
            fontSize: 18,
            lineHeight: 1.6,
            marginBottom: 16,
          }}
        >
          Take a moment to breathe and relax...
        </p>
        <p style={{ fontSize: 14, color: '#6b7280' }}>
          Clear your mind. Let go of any focus or intention.
        </p>
      </div>

      {/* Continue button */}
      <button
        onClick={() => auditDone && goToTargetAnnounce()}
        disabled={!auditDone}
        style={{
          marginTop: 32,
          padding: '16px 32px',
          fontSize: 18,
          fontWeight: 600,
          background: auditDone ? '#10b981' : '#ccc',
          color: 'white',
          border: 'none',
          borderRadius: 8,
          cursor: auditDone ? 'pointer' : 'not-allowed',
          boxShadow: auditDone ? '0 4px 6px rgba(0,0,0,0.1)' : 'none',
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
        Continue
      </button>

      <p style={{ marginTop: 16, fontSize: 14, color: '#6b7280' }}>
        Block {completedBlockNum} of {C.BLOCKS_TOTAL}
        {sessionCount > 0 && (
          <span style={{ marginLeft: 10 }}>
            · Session {sessionCount + 1}
          </span>
        )}
      </p>
    </div>
  );
}
