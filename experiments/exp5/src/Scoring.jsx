// src/Scoring.jsx
import React from 'react';

/**
 * BlockScoreboard
 * Show the last block's score and total-to-date while the next block prepares.
 */
export function BlockScoreboard({
  last = { k: 0, n: 0, z: 0, pTwo: 1, kg: 0, ng: 0, zg: 0, pg: 1, kind: '?' },
  totals = { k: 0, n: 0 },
  targetSide = 'RED',
  hideGhost = false,
  hideBlockType = false,
}) {
  return (
    <div style={{ maxWidth: 760, margin: '16px auto', textAlign: 'center' }}>
      {!hideBlockType && (
        <div style={{ fontSize: 18, marginBottom: 8 }}>
          Last block ({last.kind?.toUpperCase?.() || last.kind})
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
        <MiniGauge label={`Toward ${targetSide}`} value={last.n ? last.k / last.n : 0.5} />
        {!hideGhost && (
          <MiniGauge label="Ghost control" value={last.ng ? last.kg / last.ng : 0.5} muted />
        )}
      </div>

      {!hideGhost && (
        <div style={{ fontSize: 14, opacity: 0.8, marginTop: 8 }}>
          ghost: {last.kg}/{last.ng} → {last.ng ? Math.round((100 * last.kg) / last.ng) : 50}%
        </div>
      )}

      <hr style={{ margin: '16px auto', maxWidth: 380 }} />

      <div style={{ fontSize: 16 }}>
        Totals so far: <b>{totals.k} hits/{totals.n} trials</b> 

      </div>
    </div>
  );
}

function MiniGauge({ value = 0.5, label = 'Score', width = 220, muted = false }) {
  const r = Math.round((width * 0.72) / 2);
  const cx = width / 2;
  const cy = r + 16;
  const halfLen = Math.PI * r;
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);

  const d = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const dashArray = `${halfLen} ${halfLen}`;
  const dashOffset = halfLen * (1 - Math.max(0, Math.min(1, value)));

  return (
    <svg
      width={width}
      height={r + 60}
      viewBox={`0 0 ${width} ${r + 60}`}
      style={{ opacity: muted ? 0.7 : 1, background: '#fff', border: '1px solid #eee', borderRadius: 12, padding: 8 }}
    >
      <path d={d} stroke="#e6e6e6" strokeWidth="14" fill="none" />
      <path
        d={d}
        stroke="#222"
        strokeWidth="14"
        fill="none"
        strokeLinecap="round"
        style={{ strokeDasharray: dashArray, strokeDashoffset: dashOffset, transition: 'stroke-dashoffset 120ms linear' }}
      />
      <text x={cx} y={cy - 10} textAnchor="middle" fontSize="22" fill="#222" fontWeight="700">
        {pct}%
      </text>
      <text x={cx} y={cy + 24} textAnchor="middle" fontSize="12" fill="#444">
        {label}
      </text>
    </svg>
  );
}
