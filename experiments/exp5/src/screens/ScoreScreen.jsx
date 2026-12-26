import React from 'react';
import { pkConfig as C } from '../config.js';
import { BlockScoreboard } from '../Scoring.jsx';

export default function ScoreScreen({ lastBlock, blockIdx, completedBlockIdx, isAIMode, totals, sessionCount, target, goToResults, goToAudit, goToTargetAnnounce }) {
  const pctLast =
    lastBlock && lastBlock.n
      ? Math.round((100 * lastBlock.k) / lastBlock.n)
      : 0;
  // Use the just-completed block index (the one that was saved, not the incremented one)
  const completedBlockNum = completedBlockIdx + 1; // Human-readable (1-based)
  // An audit break follows every C.AUDIT_EVERY_N_BLOCKS-th block (every 10th: blocks 10, 20, ... 70),
  // but not the last block.
  const needsAudit =
    completedBlockIdx >= 0 &&
    (completedBlockIdx + 1) % C.AUDIT_EVERY_N_BLOCKS === 0 &&
    blockIdx < C.BLOCKS_TOTAL;
  const isSessionComplete = blockIdx >= C.BLOCKS_TOTAL;

  // Expose state for AI agent to read
  if (isAIMode && typeof window !== 'undefined') {
    window.expState = {
      phase: 'score',
      blockIdx: completedBlockNum, // Use human-readable block number (1-30) for consistency with other phases
      completedBlock: completedBlockNum,
      totalBlocks: C.BLOCKS_TOTAL,
      score: pctLast,
      hits: lastBlock?.k || 0,
      trials: lastBlock?.n || 0,
      totalHits: totals?.k ?? 0,     // "Totals so far" line on the score screen
      totalTrials: totals?.n ?? 0,
      isSessionComplete,
      needsAudit,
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
      <h2 style={{ marginBottom: sessionCount > 0 ? 4 : 20 }}>
        Block {completedBlockNum} of {C.BLOCKS_TOTAL}
      </h2>
      {sessionCount > 0 && (
        <div
          style={{
            fontSize: 11,
            color: '#9ca3af',
            marginBottom: 14,
          }}
        >
          Session {sessionCount + 1}
        </div>
      )}

      {lastBlock && lastBlock.n > 0 && (
        <div
          style={{
            display: 'inline-block',
            padding: '16px 24px',
            borderRadius: 12,
            border: '2px solid #ddd',
            background: '#f9f9f9',
            marginBottom: 24,
            fontSize: 24,
            fontWeight: 600,
          }}
        >
          Your Score: {pctLast}% ({lastBlock.k}/{lastBlock.n} HITs)
        </div>
      )}

      <BlockScoreboard
        last={lastBlock || { k: 0, n: 0, kind: 'instant' }}
        totals={totals}
        targetSide={target}
        hideGhost={true}
        hideBlockType={true}
      />

      <button
        onClick={() => {
          if (blockIdx >= C.BLOCKS_TOTAL) {
            goToResults();
          } else if (needsAudit) {
            goToAudit();
          } else {
            goToTargetAnnounce();
          }
        }}
        style={{
          marginTop: 28,
          padding: '16px 32px',
          fontSize: 18,
          fontWeight: 600,
          background: '#10b981',
          color: 'white',
          border: 'none',
          borderRadius: 8,
          cursor: 'pointer',
          boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
        }}
      >
        Continue
      </button>
    </div>
  );
}
