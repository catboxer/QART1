import React from 'react';

export default function AutoAiCompleteScreen({ phase, autoSessionCount }) {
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
      <h1>
        🤖 {phase === 'ai_complete' ? 'AI-Mode' : 'Auto-Mode'}{' '}
        Complete
      </h1>
      <div
        style={{
          marginTop: 32,
          padding: '24px',
          background: '#f0fdf4',
          border: '2px solid #10b981',
          borderRadius: 8,
        }}
      >
        <h2 style={{ color: '#059669', marginBottom: 16 }}>
          ✓{' '}
          {phase === 'ai_complete'
            ? 'AI Agent Sessions'
            : 'Baseline Data Collection'}{' '}
          Complete
        </h2>
        <p style={{ fontSize: 18, marginBottom: 12 }}>
          Successfully completed {autoSessionCount}{' '}
          {phase === 'ai_complete' ? 'AI agent' : 'baseline'}{' '}
          session{autoSessionCount !== 1 ? 's' : ''}
        </p>
        <p style={{ color: '#6b7280', fontSize: 14 }}>
          Data has been saved to the database. You can now view the
          results in the QA dashboard.
        </p>
      </div>

      <div
        style={{
          marginTop: 24,
          padding: '16px',
          background: '#fff',
          border: '1px solid #ddd',
          borderRadius: 8,
        }}
      >
        <p
          style={{
            fontFamily: 'monospace',
            fontSize: 12,
            color: '#6b7280',
          }}
        >
          {phase === 'ai_complete'
            ? 'AI-mode enabled via #ai URL hash'
            : 'Auto-mode enabled via #auto URL hash'}
        </p>
      </div>
    </div>
  );
}
