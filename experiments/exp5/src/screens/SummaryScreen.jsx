import React from 'react';
import { pkConfig as C } from '../config.js';
import LmuLogo from '../ui/LmuLogo.jsx';
import { CONTACT_EMAIL, PI_NAME, RESEARCHER_NAME, ETHICS_REFERENCE, RETENTION_DEADLINE, LMU_DPO_PHONE } from '../ui/ConsentInfoPage.jsx';

export default function SummaryScreen({ sessionCount, emailOptInRef, participantProfile, emailPlaintext }) {
  const sessionsRemain = sessionCount < C.TARGET_SESSIONS;

  // After the last session: the fuller end-of-study screen.
  const isFinal = !sessionsRemain;
  const optedIn =
    typeof emailOptInRef.current === 'boolean'
      ? emailOptInRef.current
      : !!participantProfile?.email_opt_in;
  const noContact = !emailPlaintext;
  const boxStyle = {
    textAlign: 'left',
    marginBottom: 24,
    padding: '20px',
    background: '#f8f9fa',
    borderRadius: 8,
  };

  if (isFinal) {
    return (
      <div
        className="App"
        style={{ textAlign: 'center', maxWidth: 600, margin: '0 auto', padding: 24 }}
      >
        <LmuLogo align="center" />
        <h1>Thank you — your participation is complete</h1>

        <div style={boxStyle}>
          <h4 style={{ marginTop: 0 }}>About this study</h4>
          <p>
            This study examined whether statistical characteristics of
            quantum random-number-generator output differ under
            specified observer-task conditions, and whether individual
            characteristics, experiences, and task strategies are
            associated with the recorded outcomes.
          </p>
          <p>
            The percentage shown during your sessions was experimental
            feedback, not an assessment of psychic, anomalous,
            psychological, or diagnostic ability. Scores above and
            below 50% were equally useful to the research.
          </p>
          <p>
            Each retrieval generated two paired data streams from the
            same QRNG call. The percentage shown to you was calculated
            from one stream; the second stream was not displayed and is
            used as a within-call comparison.
          </p>
          <p style={{ marginBottom: 0 }}>
            Interested in the background?{' '}
            <a
              href="https://doi.org/10.5281/zenodo.22552502"
              target="_blank"
              rel="noopener noreferrer"
            >
              Read about the methodology behind Study 2.
            </a>
          </p>
        </div>

        <div style={boxStyle}>
          <h4 style={{ marginTop: 0 }}>Study findings</h4>
          <p style={{ marginBottom: 0 }}>
            {noContact
              ? 'You are taking part with a user ID, so we have no way to contact you. If you would like to be informed about the findings later, you can email the research team using the contact information below.'
              : optedIn
                ? 'Since you opted in to results contact, we will email a summary of the overall study findings to the address you provided if a participant update is issued.'
                : "You did not opt in to receive a summary of the overall findings. If you'd like to be informed later, you can email the research team using the contact information below."}
          </p>
        </div>

        <div style={boxStyle}>
          <h4 style={{ marginTop: 0 }}>
            Questions, withdrawal, or data deletion
          </h4>
          <p>
            For any questions about this research, to withdraw, or to
            request deletion of your data, contact the research team at{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. For
            questions about data protection, contact LMU's data
            protection officer by phone at {LMU_DPO_PHONE}.
          </p>
          <p>
            You may request deletion of your linked research records
            while the research team can still connect your participant
            code to your contact record. The linkage record will be
            deleted no later than {RETENTION_DEADLINE}; after
            anonymization, individual deletion will no longer be
            possible.
          </p>
          <p style={{ marginBottom: 0 }}>
            Principal Investigator: {PI_NAME}, Ludwig-Maximilians-Universität
            München
            <br />
            Researcher: {RESEARCHER_NAME}
            <br />
            Ethics approval: {ETHICS_REFERENCE}
          </p>
        </div>
      </div>
    );
  }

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
      <LmuLogo align="center" />
      <h1>Thank You!</h1>

      <div
        style={{
          textAlign: 'left',
          marginBottom: 32,
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: 8,
        }}
      >
        <h3>
          {sessionsRemain
            ? `${sessionCount} Session${sessionCount !== 1 ? 's' : ''} Complete — ${C.TARGET_SESSIONS - sessionCount} more to go`
            : `${sessionCount} Sessions Complete`}
        </h3>
        <p>
          Thank you for participating in this research on temporal
          pattern influence.
        </p>

        <h4>Questions or Concerns</h4>
        <p>
          If you have any questions about this research, or would
          like to request a full debrief once the study closes,
          please contact the research team at{' '}
          <a href="mailto:a.campbell@lmu.de">a.campbell@lmu.de</a>
        </p>
      </div>

      <div
        style={{
          padding: '16px',
          background: '#fff',
          border: '1px solid #ddd',
          borderRadius: 8,
        }}
      >
        <ul style={{ textAlign: 'left', marginTop: 0 }}>
          {sessionsRemain && (
            <li>
              When you are ready for your next session, use the same link
              you used today, and enter your user ID or email address when
              asked. If you do not, your sessions will not be linked
              together.
            </li>
          )}
          <li>
            <a
              href="https://doi.org/10.5281/zenodo.22552502"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                color: '#3b82f6',
                textDecoration: 'underline',
              }}
            >
              Read about the methodology behind Study 2.
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}
