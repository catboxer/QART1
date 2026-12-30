import React, { useState } from 'react';
import { normalizeUserId } from '../lib/userId.js';
import { CONTACT_EMAIL, FRIENDLY_TITLE } from '../studyInfo.js';

/**
 * Shows a volunteer their new user ID once, and asks them to type it back so we know they have
 * saved it. The ID is the only way to link their later sessions (there is no email), and
 * nobody can recover it for them.
 */
export default function UserIdScreen({ userId, onConfirmed, busy = false }) {
  const [typed, setTyped] = useState('');
  const matches = normalizeUserId(typed) === normalizeUserId(userId);

  return (
    <div className="App" style={{ textAlign: 'center', maxWidth: 540 }}>
      <h1 style={{ marginTop: 0 }}>Your user ID</h1>
      <p style={{ fontSize: 15, color: 'var(--muted)', marginTop: -8 }}>
        {FRIENDLY_TITLE}
      </p>

      <p style={{ fontSize: 16, lineHeight: 1.6 }}>
        Please write this down or save it somewhere safe. You must enter
        this ID each time you come back, or your sessions will not be linked
        together.
      </p>

      <div
        className="question-block"
        style={{
          fontFamily: 'monospace',
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: '0.02em',
          padding: '18px 12px',
          wordBreak: 'break-word',
        }}
        data-testid="user-id"
      >
        {userId}
      </div>

      <p style={{ fontSize: 14, lineHeight: 1.6, textAlign: 'left' }}>
        This ID is what links your sessions together. Because you chose not to
        give an email address, the research team cannot look it up or send it
        to you again. If you lose it, you can still take part, but your next
        session will count as a new start.
      </p>

      <p style={{ fontSize: 14, lineHeight: 1.6, textAlign: 'left' }}>
        If you have questions or problems with your ID, please contact the
        research team at{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>

      <div style={{ textAlign: 'left', marginTop: '1rem' }}>
        <label htmlFor="user-id-confirm" style={{ fontWeight: 600 }}>
          Type your ID again to confirm you copied it correctly
        </label>
        <input
          id="user-id-confirm"
          type="text"
          className="text-input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="word-word-word-word"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>

      <button
        type="button"
        className={`primary-btn ${matches && !busy ? '' : 'looks-disabled'}`}
        aria-disabled={matches && !busy ? 'false' : 'true'}
        onClick={() => matches && !busy && onConfirmed?.()}
        style={{ marginTop: '1.25rem' }}
      >
        {busy ? 'Please wait…' : "I've written down my ID — Continue"}
      </button>
    </div>
  );
}
