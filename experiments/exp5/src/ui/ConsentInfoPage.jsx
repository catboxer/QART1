import React, { useId, useState } from 'react';
import LmuLogo from './LmuLogo.jsx';

// Stored with each participant's record: a returning participant can skip the consent page
// only if their stored version equals this one.
export const CONSENT_VERSION = 'STUDY_2_CONSENT_V3_2026-12-05';

export const PI_NAME = 'Prof. Dr. Markus A. Maier';
const PI_EMAIL = 'markus.maier@psy.lmu.de';
export const RESEARCHER_NAME = 'Andrea Campbell';
export const CONTACT_EMAIL = 'a.campbell@lmu.de';
export const DATA_PROTECTION_NAME = 'Prof. Dr. Nicolae Nistor';
export const DATA_PROTECTION_EMAIL = 'datenschutz.psychologie@psy.lmu.de';
// LMU-wide data protection officer and the supervisory authority for LMU (a Bavarian public body)
export const LMU_DPO_NAME = 'Dr. Marco Wehling';
export const LMU_DPO_PHONE = '+49 89 2180-2414';
export const SUPERVISORY_AUTHORITY_NAME = 'the Bavarian State Commissioner for Data Protection (Der Bayerische Landesbeauftragte für den Datenschutz)';
export const SUPERVISORY_AUTHORITY_URL = 'https://www.datenschutz-bayern.de';
export const ETHICS_REFERENCE =
  'Approved by the Ethics Committee of the Faculty of Psychology and Education, LMU Munich, on 30 November 2026';
// Stated in the consent text. Deliberately not C.BLOCKS_TOTAL, which is set to 5 for preview/testing.
const CONSENT_BLOCKS = 80;
const FIRST_SESSION_MINUTES = 25;
const LATER_SESSION_MINUTES = 5;
export const RETENTION_DEADLINE = 'December 30, 2028';
export const FRIENDLY_TITLE = 'Study 2 – Mind & Temporal Structure';
export const FORMAL_TITLE =
  'Paired-Delta Protocol: Study 2 - A Preregistered Replication and Extension of the Pilot Study';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Section wrapper matching the app's existing .question-block card styling.
 */
function Section({ title, children }) {
  return (
    <section className="question-block" style={{ textAlign: 'left' }}>
      {title && (
        <h2 style={{ fontSize: '1.3rem', margin: '0 0 0.75rem' }}>
          {title}
        </h2>
      )}
      <div
        style={{
          fontSize: 15,
          lineHeight: 1.65,
          color: 'var(--text)',
        }}
      >
        {children}
      </div>
    </section>
  );
}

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

      {/* 1. Study identification */}
      <Section>
        <LmuLogo />
        <h1 style={{ marginTop: 0, marginBottom: 4 }}>
          {FRIENDLY_TITLE}
        </h1>
        <p
          style={{
            margin: '0 0 1rem',
            fontSize: 14,
            color: 'var(--muted)',
          }}
        >
          Formal study title: {FORMAL_TITLE}
        </p>
        <p style={{ margin: '0.25rem 0' }}>
          <strong>Principal Investigator:</strong> {PI_NAME},
          Ludwig-Maximilians-Universität München
          <br />
          <strong>Contact:</strong>{' '}
          <a href={`mailto:${PI_EMAIL}`}>{PI_EMAIL}</a>
        </p>
        <p style={{ margin: '0.25rem 0' }}>
          <strong>Researcher:</strong> {RESEARCHER_NAME}
          <br />
          <strong>Contact:</strong>{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p style={{ margin: '0.25rem 0' }}>
          <strong>Data-protection contact:</strong>{' '}
          {DATA_PROTECTION_NAME}, Ludwig-Maximilians-Universität
          München
          <br />
          <strong>Contact:</strong>{' '}
          <a href={`mailto:${DATA_PROTECTION_EMAIL}`}>
            {DATA_PROTECTION_EMAIL}
          </a>
        </p>
        <p style={{ margin: '0.25rem 0' }}>
          <strong>Data protection officer of LMU:</strong>{' '}
          {LMU_DPO_NAME}, Behördlicher Datenschutzbeauftragter,
          Ludwig-Maximilians-Universität München, Geschwister-Scholl-Platz 1,
          80539 München
          <br />
          <strong>Contact:</strong>{' '}
          Tel. {LMU_DPO_PHONE}
        </p>
        <p style={{ margin: '0.25rem 0' }}>
          <strong>Ethics approval:</strong>{' '}
          {ETHICS_REFERENCE}
        </p>
      </Section>

      {/* 2. Purpose of the study */}
      <Section title="Purpose of the study">
        <p>
          This study asks whether the pattern of random numbers
          differs when a person focuses their intention on a target,
          compared with when no person is involved. We also ask
          whether people's experiences, personal traits and task
          strategies, measured by the questionnaires, are related to
          the results.
        </p>
        <p>
          The random numbers come from a quantum random number
          generator, a device that produces numbers from unpredictable
          physical events instead of a computer formula. In this study
          it measures single particles of light. Nobody, including the
          researchers, can predict the numbers, so they work like a
          fair coin flip.
        </p>
        <p>
          This is experimental research. The study is not a test of
          paranormal ability, and your individual results cannot
          establish whether you possess any particular ability.
        </p>
      </Section>

      {/* 3. What participation involves */}
      <Section title="What participation involves">
        <p>Participation consists of five online sessions.</p>
        <p>
          The first session includes study questionnaires followed by
          the color intent task. The first session
          is expected to take approximately {FIRST_SESSION_MINUTES}{' '}
          minutes. A few questions simply ask you to select a specific
          answer, to check that you are reading carefully.
        </p>
        <p>
          Later sessions contain a shorter set of questions and
          the color intent task. Each later session
          is expected to take less than {LATER_SESSION_MINUTES}{' '}
          minutes.
        </p>
        <p>
          During the task, you will focus on an assigned target color
          and mentally intend for the target color result to exceed
          50%. There is no required mental strategy. Each session
          consists of {CONSENT_BLOCKS} blocks, and you will receive
          experimental feedback after each block.
        </p>
        <p>
          We ask you to complete all five sessions, as the study
          depends on it. Taking part is still voluntary. You may stop
          at any time.
        </p>
        <p>
          Immediate experimental feedback is part of the task but does
          not constitute an individual assessment of psychic,
          anomalous, psychological, or diagnostic ability. The study
          will not provide participants with an individualized
          assessment of such abilities.
        </p>
      </Section>

      {/* 4. Questionnaires */}
      <Section title="Questionnaires">
        <p>
          The first session includes 80 questionnaire items, including three attention checks, covering
          demographic characteristics, meditation experience, beliefs
          and experiences concerning anomalous phenomena,
          self-assessed intuitive or extrasensory ability,
          psychological boundaries, sensory sensitivity,
          transliminality, and related individual characteristics.
        </p>
        <p>
          Later sessions may ask brief questions about your focus,
          calmness, confidence, self-selected mental approach, surroundings, and
          experience during that session.
        </p>
        <p>
          Some questions may feel personal. You must provide a response
          to each required questionnaire item in order to continue. Where
          "Prefer not to answer" is offered, selecting that option counts
          as a response. Required items cannot be left blank. You may stop
          participating at any time.
        </p>
      </Section>

      {/* 5. Risks and discomforts */}
      <Section title="Risks and discomforts">
        <p>
          This study is considered low risk. Possible temporary
          discomforts include:
        </p>
        <ul>
          <li>Fatigue or loss of concentration</li>
          <li>Eyestrain or discomfort from viewing a screen</li>
          <li>
            Discomfort when answering questions about personal
            beliefs, experiences, diagnoses, or psychological
            characteristics
          </li>
          <li>
            The ordinary privacy risk associated with providing
            information online
          </li>
        </ul>
        <p>You may pause or stop the study at any time.</p>
        <p>
          The study is not intended to provide medical, psychological,
          or diagnostic information.
        </p>
      </Section>

      {/* 6. Voluntary participation and withdrawal */}
      <Section title="Voluntary participation and withdrawal">
        <p>
          Participation is voluntary. You may decline to participate
          or stop participating at any time without giving a reason
          and without penalty.
        </p>
        <p>
          While the research team can still connect your participant
          code to your contact record, you may request deletion of
          your identifiable contact information and linked research
          records by contacting{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
        <p>
          The participant-code linkage file will be deleted no later
          than {RETENTION_DEADLINE}. After that file is deleted and the
          remaining research records have been anonymized, the
          research team will
          no longer be able to identify your individual record or
          delete it in response to an individual request.
        </p>
      </Section>

      {/* 8. Data collection and pseudonymization */}
      <Section title="Data collection and pseudonymization">
        <p>The study may collect:</p>
        <ul>
          <li>A randomly generated participant code</li>
          <li>Session number, date, and time</li>
          <li>
            A code in your study link showing where the link was posted
            (for example, which online group)
          </li>
          <li>
            Age, gender, and other approved demographic information
          </li>
          <li>Questionnaire responses</li>
          <li>
            Quantum random number generator output and derived task
            scores
          </li>
          <li>Task timing and completion information</li>
          <li>Post-session ratings and strategy responses</li>
          <li>
            Your email address, or a user ID created for you if you prefer
            not to give an email, used to link your study sessions together
          </li>
        </ul>
      </Section>

      {/* 9. Data retention and sharing */}
      <Section title="Data retention and sharing">
        <p>
          Pseudonymized linkage information will be retained only as
          long as necessary for approved contact, withdrawal, and data
          verification, and no later than{' '}
          {RETENTION_DEADLINE}.
        </p>
        <p>
          After removal of the linkage information and review of
          disclosure risk, anonymized scientific data may be retained for at least ten years after
          analysis or publication in accordance with
          research-integrity requirements.
        </p>
        <p>
          Study findings may be published in scientific articles,
          presentations, grant reports, and research repositories.
          Publications will not include names, email addresses,
          private participant codes, or other
          information intended to identify individual participants.
        </p>
        <p>
          Only data reviewed for disclosure risk and determined to be
          appropriately anonymized may be placed in a public
          repository.
        </p>
      </Section>

      {/* 10. Email use */}
      <Section title="Email use">
        <p>
          To link your study sessions together, you can either give
          your email address or, if you prefer not to, use a user ID
          created for you. If you choose a user ID, we cannot contact
          you or help you if you lose it. An email address is stored
          in a restricted linkage record separate from the primary
          research dataset, and will not be used for study updates or
          future-study contact unless you separately opt in below. If
          you ask for your data to be deleted, you will need to give
          us the email address or user ID you used.
        </p>
        <p>
          If you choose to receive the study results, we will
          email you a copy of the results when they are available.
          If you are open to taking part in future studies,
          answer Yes to the second question below. Neither choice
          affects your participation.
        </p>
      </Section>

      {/* 10b. How your data are handled */}
      <Section title="How your data are handled">
        <p>
          <strong>Research responses</strong> (questionnaires, task
          results, and quantum random number generated data) are
          stored on a server at Ludwig-Maximilians-Universität München
          (LMU) under your participant code.
        </p>
        <p>
          <strong>Linkage record.</strong>{' '}
          If you give your email address, it is connected to your
          participant code in a separate restricted linkage record, which
          is not part of the research dataset. If you choose a user ID
          instead, no email address is stored, and your ID is kept only in
          scrambled (one-way) form.{' '}
          This makes the data pseudonymized until the linkage record is
          destroyed. {RESEARCHER_NAME} will have routine access to the
          linkage record. {PI_NAME} may access it when necessary for
          project oversight.
        </p>
        <p>
          <strong>Website hosting.</strong> The study website, the
          database and the random number generator are all run by
          Ludwig-Maximilians-Universität München. As with any website,
          the server may record your IP address and the web address you
          opened in its technical log files, which are used only to keep
          the website running securely and are not linked to your
          answers.
        </p>
        <p>
          <strong>Transfers outside the EU.</strong> Your data are stored
          in the European Union. A member of the research team is located
          in the United States and will download the research data for
          analysis, using cloud-based analysis tools such as Google
          Colab (USA). Your email address is never part of this
          download, and these transfers are made with the safeguards
          that data protection law requires.
        </p>
      </Section>

      {/* 10c. Legal basis, rights and complaints */}
      <Section title="Legal basis, your rights and complaints">
        <p>
          <strong>Legal basis.</strong> LMU is responsible for your
          data. We process it with your consent (Art. 6(1)(a) GDPR; for
          sensitive questionnaire answers, Art. 9(2)(a) GDPR).
        </p>
        <p>
          <strong>Your rights.</strong> You can ask to see, correct,
          delete, restrict or move your data, or object to its use, as
          long as it can still be linked to you. To do so, contact the
          research team at{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. You
          can withdraw your consent at any time; this does not affect
          what was done before. Data that has been fully anonymized and
          shared openly, for example on the Open Science Framework,
          cannot be deleted afterwards. For questions about data
          protection, you can also contact LMU's data protection
          officer, {LMU_DPO_NAME}, by phone at {LMU_DPO_PHONE}.
        </p>
        <p>
          <strong>Complaints.</strong> You can complain to{' '}
          {SUPERVISORY_AUTHORITY_NAME},{' '}
          <a
            href={SUPERVISORY_AUTHORITY_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            www.datenschutz-bayern.de
          </a>
          .
        </p>
      </Section>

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
          className={`primary-btn ${ready ? '' : 'looks-disabled'}`}
          aria-disabled={ready ? 'false' : 'true'}
          onClick={handleAgree}
        >
          I consent and wish to begin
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
