import React from 'react';

export default function FetchingScreen({ target }) {
  const targetColor = target === 'BLUE' ? '#1e40af' : '#ea580c';

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: targetColor,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* White spinner */}
        <div
          style={{
            width: 80,
            height: 80,
            border: '8px solid rgba(255, 255, 255, 0.3)',
            borderTop: '8px solid white',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            marginBottom: 24,
          }}
        />

        <style>{`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>

        <p
          style={{
            color: 'white',
            fontSize: 24,
            fontWeight: 500,
            textAlign: 'center',
          }}
        >
          Fetching quantum data...
        </p>
      </div>
    </>
  );
}
