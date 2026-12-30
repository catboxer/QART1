import React, { useId, useState } from 'react';
import ConsentText, { Section } from './ConsentText.jsx';
import { CONSENT_VERSION, CONTACT_EMAIL, RETENTION_DEADLINE } from '../studyInfo.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RequiredTag() {
  return (
    <span
      style={{
        color: 'var(--danger)',
        fontWeight: 700,
        fontSize: 12,
        letterSpacing: '0.04em',
        marginLeft: 8,
        verticalAlign: 'middle',
      }}
    >
      REQUIRED
    </span>
  );
}

/**
 * A single required checkbox row. Uncontrolled-looking but fully controlled;
 * never preselected by the caller (checked starts false in the parent).
 */
function RequiredCheckbox({ id, checked, onChange, children }) {
  return (
    <label
      htmlFor={id}
      style={{
        display: 'flex',
        gap: 12,
        alignItems: 'flex-start',
        marginBottom: '0.9rem',
        cursor: 'pointer',
      }}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
        required
      />
      <span>{children}</span>
    </label>
  );
}

/**
 * Active-choice Yes/No radio group. `value` is null until the participant
 * picks one — there is no default selection.
 */
function YesNoQuestion({ legend, name, value, onChange }) {
  return (
    <fieldset
      style={{
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-sm)',
        padding: '12px 14px',
        margin: '0 0 1rem',
      }}
    >
      <legend
        style={{ fontWeight: 600, padding: '0 6px', fontSize: 14.5 }}
      >
        {legend}
      </legend>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <label
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            cursor: 'pointer',
          }}
        >
          <input
            type="radio"
            name={name}
            checked={value === true}
            onChange={() => onChange(true)}
          />
          Yes
        </label>
        <label
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            cursor: 'pointer',
          }}
        >
          <input
            type="radio"
            name={name}
            checked={value === false}
            onChange={() => onChange(false)}
          />
          No
        </label>
      </div>
    </fieldset>
  );
}

/**
 * ConsentInfoPage
 *
 * Participant-information and consent flow for Experiment 5. Pure UI: no
 * network or storage calls are made here. The parent is responsible for
 * persisting whatever `onAgree` receives.
 *
 * onAgree(payload) is called only once every required item is satisfied:
 *   {
 *     consentVersion: string,
 *     eligibilityConfirmed: true, // 18+ and understands the English-language study information (separate voluntary-consent checkbox -> consents.participation)
 *     consents: { participation, dataProcessing, withdrawalAck, deletion, anonymizedUse, emailUse, multiSession, dataHandling } // all true
 *     resultsContact: boolean,
 *     futureContact: boolean,
 *     email: string|null,      // null if wantsUserId
 *     wantsUserId: boolean,    // participant chose a generated user ID instead of an email
 *   }
 *
 * onDecline() is called when the participant chooses not to participate.
 * No record of any kind should be created by the caller in that case.
 */
export default function ConsentInfoPage({
  onAgree,
  onDecline,
  initialEmail = '',
  busy = false,
}) {
  const idBase = useId();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [participationConsent, setParticipationConsent] =
    useState(false);
  const [dataProcessingConsent, setDataProcessingConsent] =
    useState(false);
  const [withdrawalAck, setWithdrawalAck] = useState(false);
  const [deletionAck, setDeletionAck] = useState(false);
  const [anonymizedUseConsent, setAnonymizedUseConsent] =
    useState(false);
  const [emailUseAck, setEmailUseAck] = useState(false);
  const [multiSessionAck, setMultiSessionAck] = useState(false);
  const [dataHandlingAck, setDataHandlingAck] = useState(false);

  const [resultsContact, setResultsContact] = useState(null); // null | true | false
  const [futureContact, setFutureContact] = useState(null); // null | true | false
  const [email, setEmail] = useState(initialEmail);
  // Participants may give an email, or choose a user ID that the app creates for them.
  const [idMode, setIdMode] = useState('email'); // 'email' | 'generated'
  const wantsUserId = idMode === 'generated';
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const hasEmail = !wantsUserId && email.trim() !== '';
  const emailValid = wantsUserId || EMAIL_RE.test(email.trim());
  // The two contact questions are about emailing the participant, so they only
  // apply when an email is given.
  const needsContactAnswers = !wantsUserId;
  const contactAnswered =
    !needsContactAnswers || (resultsContact !== null && futureContact !== null);

  const ready =
    ageConfirmed &&
    participationConsent &&
    dataProcessingConsent &&
    withdrawalAck &&
    deletionAck &&
    anonymizedUseConsent &&
    emailUseAck &&
    multiSessionAck &&
    dataHandlingAck &&
    contactAnswered &&
    emailValid;

  const handlePrint = () => {
    window.print();
  };

  const handleAgree = () => {
    if (busy) return; // a submit is already running: ignore a second click
    setSubmitAttempted(true);
    if (!ready) return;
    onAgree?.({
      consentVersion: CONSENT_VERSION,
      eligibilityConfirmed: true,
      consents: {
        participation: true,
        dataProcessing: true,
        withdrawalAck: true,
        deletion: true,
        anonymizedUse: true,
        emailUse: true,
        multiSession: true,
        dataHandling: true,
      },
      resultsContact: hasEmail && !!resultsContact,
      futureContact: hasEmail && !!futureContact,
      email: hasEmail ? email.trim() : null,
      wantsUserId,
    });
  };

  return (
    <div className="App" style={{ textAlign: 'left' }}>
      <style>{`
        @media print {
          .consent-no-print { display: none !important; }
        }
      `}</style>

      <ConsentText />

      {/* 11. Required eligibility and consent choices */}
      <Section title="Required eligibility and consent choices">
        <div
          role="group"
          aria-labelledby={`${idBase}-required-heading`}
        >
          <h3
            id={`${idBase}-required-heading`}
            style={{ fontSize: 15, margin: '0 0 0.75rem' }}
          >
            Please confirm each of the following
            <RequiredTag />
          </h3>

          <RequiredCheckbox
            id={`${idBase}-age`}
            checked={ageConfirmed}
            onChange={setAgeConfirmed}
          >
            I confirm that I am at least 18 years old and can
            understand the English-language study information and
            instructions.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-participation`}
            checked={participationConsent}
            onChange={setParticipationConsent}
          >
            I voluntarily consent to participate in this study,
            including the questionnaires and color intent task
            described above.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-data-processing`}
            checked={dataProcessingConsent}
            onChange={setDataProcessingConsent}
          >
            I consent to the collection and pseudonymized processing
            of my questionnaire responses, session information,
            quantum random number generator data, and task results for
            the research purposes described above.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-withdrawal-ack`}
            checked={withdrawalAck}
            onChange={setWithdrawalAck}
          >
            I acknowledge that I may stop participating at any time.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-deletion-ack`}
            checked={deletionAck}
            onChange={setDeletionAck}
          >
            I understand that I can only request that my data be deleted
            before the linkage file is deleted on {RETENTION_DEADLINE}.
            Individual deletion will no longer be possible after the
            linkage file has been destroyed and the data have become
            anonymous.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-anonymized-use`}
            checked={anonymizedUseConsent}
            onChange={setAnonymizedUseConsent}
          >
            I understand that appropriately anonymized research data
            may be retained, scientifically analyzed, published, and
            shared as described above.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-email-use-ack`}
            checked={emailUseAck}
            onChange={setEmailUseAck}
          >
            I understand that my email address (or the user ID created
            for me, if I give no email) will be used to link my study
            sessions together.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-multi-session-ack`}
            checked={multiSessionAck}
            onChange={setMultiSessionAck}
          >
            I understand that this consent covers all five study
            sessions, so I will not be asked to consent again when I
            return, as long as I use the same email address or user ID.
          </RequiredCheckbox>

          <RequiredCheckbox
            id={`${idBase}-data-handling-ack`}
            checked={dataHandlingAck}
            onChange={setDataHandlingAck}
          >
            I understand how my data are collected, stored and used,
            as described in "How your data are handled".
          </RequiredCheckbox>
        </div>

          <fieldset
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              padding: '12px 14px',
              margin: '1.5rem 0 0',
            }}
          >
            <legend style={{ fontWeight: 600, padding: '0 6px', fontSize: 14.5 }}>
              How should we link your sessions together?
              <RequiredTag />
            </legend>
            <label
              style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginBottom: 8 }}
            >
              <input
                type="radio"
                name={`${idBase}-id-mode`}
                checked={idMode === 'email'}
                onChange={() => setIdMode('email')}
                style={{ marginTop: 4 }}
              />
              <span>Use my email address</span>
            </label>
            <label
              style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}
            >
              <input
                type="radio"
                name={`${idBase}-id-mode`}
                checked={idMode === 'generated'}
                onChange={() => setIdMode('generated')}
                style={{ marginTop: 4 }}
              />
              <span>
                I would rather not give my email address: create a user ID
                for me
              </span>
            </label>
            {wantsUserId && (
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}>
                After you agree, you will be shown a user ID made of four
                words. Write it down: it is the only way to link your later
                sessions, and nobody can recover it for you. You must enter
                it each time you return, or your sessions will not be linked
                together. Without an email, we cannot contact you with
                results or about future studies. If you have questions or
                problems, contact {CONTACT_EMAIL}.
              </div>
            )}
          </fieldset>

        {!wantsUserId && (
        <div style={{ marginTop: '1.5rem' }}>
          <label
            htmlFor={`${idBase}-email`}
            style={{
              display: 'block',
              fontWeight: 600,
              marginBottom: 4,
              fontSize: 14.5,
            }}
          >
            Your email address
            <RequiredTag />
          </label>
          <input
            id={`${idBase}-email`}
            type="email"
            className="text-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-invalid={
              submitAttempted && !emailValid ? 'true' : 'false'
            }
            aria-describedby={`${idBase}-email-explain${submitAttempted && !emailValid ? ` ${idBase}-email-error` : ''}`}
          />
          <div
            id={`${idBase}-email-explain`}
            style={{
              fontSize: 12.5,
              color: 'var(--muted)',
              marginTop: 4,
            }}
          >
            Used only to link your study sessions together. Stored in a restricted
            linkage record separate from the primary research dataset,
            and never included in published or publicly shared
            research data. It is not used to contact you about the
            study unless you opt in below.
          </div>
          {submitAttempted && !emailValid && (
            <div
              id={`${idBase}-email-error`}
              className="field-hint"
              role="alert"
            >
              Please enter a valid email address.
            </div>
          )}
        </div>
        )}

        {needsContactAnswers && (
        <div style={{ marginTop: '1.5rem' }}>
          <h3 style={{ fontSize: 15, margin: '0 0 0.75rem' }}>
            Contact preferences
            <RequiredTag />
          </h3>
          <p
            style={{
              fontSize: 13.5,
              color: 'var(--muted)',
              margin: '0 0 0.75rem',
            }}
          >
            You must answer Yes or No to both questions, but either
            answer is acceptable and will not affect your
            participation.
          </p>

          <YesNoQuestion
            legend="Would you like to receive a summary of the overall study findings if a participant update is issued?"
            name={`${idBase}-results-contact`}
            value={resultsContact}
            onChange={setResultsContact}
          />

          <YesNoQuestion
            legend={`May the research team contact you about a related follow-up or future study before ${RETENTION_DEADLINE}?`}
            name={`${idBase}-future-contact`}
            value={futureContact}
            onChange={setFutureContact}
          />
        </div>
        )}
      </Section>

      {/* 12. Save or print a copy */}
      <Section title="Save or print a copy">
        <p>
          You may save or print a copy of this study information for
          your records before deciding whether to participate.
        </p>
        <button
          type="button"
          className="secondary-btn consent-no-print"
          onClick={handlePrint}
          style={{ margin: '0.5rem 0 0' }}
        >
          Download or print study information
        </button>
      </Section>

      {submitAttempted && !ready && (
        <div
          className="field-hint consent-no-print"
          role="alert"
          aria-live="polite"
          style={{
            textAlign: 'center',
            marginTop: '0.5rem',
            fontSize: 14,
          }}
        >
          Please accept all required items above
          {needsContactAnswers && ' and answer both contact questions'} before
          continuing.
          {needsContactAnswers &&
            !emailValid &&
            ' A valid email address is also required.'}
        </div>
      )}

      <div
        className="consent-no-print"
        style={{
          display: 'flex',
          gap: 16,
          justifyContent: 'center',
          flexWrap: 'wrap',
          marginTop: '1.5rem',
        }}
      >
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onDecline?.()}
        >
          I do not wish to participate
        </button>
        <button
          type="button"
          className={`primary-btn ${ready && !busy ? '' : 'looks-disabled'}`}
          aria-disabled={ready && !busy ? 'false' : 'true'}
          onClick={handleAgree}
        >
          {busy ? 'Please wait…' : 'I consent and wish to begin'}
        </button>
      </div>

      <div
        style={{
          marginTop: '1.25rem',
          fontSize: 12,
          color: 'var(--muted)',
          textAlign: 'center',
        }}
      >
        Consent form version {CONSENT_VERSION}
      </div>
    </div>
  );
}
