import React from 'react';
import { pkConfig as C } from '../config.js';

export default function ResultsScreen({ deltaHurstHistory, totals, pastDemonTrials, pastSubjectHits, sessionCount, goToDone }) {
  const nBlocks = deltaHurstHistory.length;
  const hitRate =
    totals.n > 0
      ? ((100 * totals.k) / totals.n).toFixed(1)
      : '50.0';
  const hr = parseFloat(hitRate);
  const heroColor =
    hr > 50 ? '#15803d' : hr < 50 ? '#b45309' : '#6b7280';
  const heroBg =
    hr > 50 ? '#dcfce7' : hr < 50 ? '#fff7ed' : '#f3f4f6';
  const heroBorder =
    hr > 50 ? '#86efac' : hr < 50 ? '#fed7aa' : '#e5e7eb';

  // Cumulative average across all completed sessions, including this one.
  const cumTrials = pastDemonTrials + totals.n;
  const cumSubjectHitRate =
    cumTrials > 0
      ? ((100 * (pastSubjectHits + totals.k)) / cumTrials).toFixed(
          1,
        )
      : '50.0';

  const cumHr = parseFloat(cumSubjectHitRate);
  const cumColor = cumHr > 50 ? '#15803d' : cumHr < 50 ? '#b45309' : '#6b7280';
  const cumBg = cumHr > 50 ? '#dcfce7' : cumHr < 50 ? '#fff7ed' : '#f3f4f6';
  const cumBorder = cumHr > 50 ? '#86efac' : cumHr < 50 ? '#fed7aa' : '#e5e7eb';

  const sessionNumber = sessionCount + 1;
  const sessionsRemain = sessionNumber < C.TARGET_SESSIONS;

  return (
    <div
      className="App"
      style={{
        textAlign: 'center',
        maxWidth: 600,
        margin: '0 auto',
        padding: 24,
      }}
    >
      <h1>Session Results</h1>

      <div
        style={{
          padding: '28px 32px',
          borderRadius: 16,
          boxSizing: 'border-box',
          minHeight: 156,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          background: heroBg,
          border: `2px solid ${heroBorder}`,
          marginBottom: 20,
        }}
      >
        <div
          style={{
            fontSize: 72,
            fontWeight: 900,
            color: heroColor,
            lineHeight: 1,
            marginBottom: 6,
          }}
        >
          {hitRate}%
        </div>
        <div style={{ fontSize: 14, color: '#6b7280' }}>
          {totals.k.toLocaleString()} hits out of{' '}
          {totals.n.toLocaleString()} trials · {nBlocks} blocks
        </div>
      </div>

      <h1 style={{ marginTop: 40 }}>
        Your Average Across {sessionNumber} Session
        {sessionNumber !== 1 ? 's' : ''}:
      </h1>

      <div
        style={{
          padding: '28px 32px',
          borderRadius: 16,
          boxSizing: 'border-box',
          minHeight: 156,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          background: cumBg,
          border: `2px solid ${cumBorder}`,
          marginBottom: 20,
        }}
      >
        <div
          style={{
            fontSize: 72,
            fontWeight: 900,
            color: cumColor,
            lineHeight: 1,
            marginBottom: 6,
          }}
        >
          {cumSubjectHitRate}%
        </div>
        <div style={{ fontSize: 14, color: '#6b7280' }}>
          {(pastSubjectHits + totals.k).toLocaleString()} hits out of{' '}
          {cumTrials.toLocaleString()} trials
        </div>
      </div>

      <div
        style={{
          padding: 16,
          background: '#f0fdf4',
          borderRadius: 12,
          border: '1px solid #bbf7d0',
          marginBottom: 16,
          textAlign: 'center',
        }}
      >
        <p
          style={{
            fontSize: 15,
            color: '#15803d',
            marginBottom: 0,
            fontWeight: 600,
          }}
        >
          {sessionsRemain
            ? `Session ${sessionNumber} of ${C.TARGET_SESSIONS} complete`
            : `Thank you for completing ${sessionNumber} session${sessionNumber !== 1 ? 's' : ''}`}
        </p>
      </div>

      <div
        style={{
          padding: 16,
          background: '#eff6ff',
          borderRadius: 12,
          border: '1px solid #bfdbfe',
          marginBottom: 20,
          textAlign: 'left',
        }}
      >
        <p
          style={{
            fontSize: 13,
            color: '#1e40af',
            marginBottom: 0,
            lineHeight: 1.6,
          }}
        >
          <strong>A note on the score:</strong> The percentage is
          just part of the focusing task, not what we're measuring. We're
          looking at the underlying patterns in how the random
          numbers were generated during your session, which a simple
          hit rate doesn't reveal. A score below 50% is just as
          valuable to the research as one above it.
        </p>
      </div>

      <button
        className="primary-btn"
        onClick={() => goToDone()}
        style={{ marginTop: 8 }}
      >
        Continue
      </button>
    </div>
  );
}
