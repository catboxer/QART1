// src/ui/ConsentText.jsx
//
// The consent wording: the ten information sections shown above the consent choices
// (study identification, purpose, what participation involves, questionnaires, risks,
// voluntary participation, data collection, retention, email use, data handling, legal basis).
// Plain text and layout only, no state. The choices, checkboxes and buttons are in
// ConsentInfoPage.jsx. If you change any wording here, also change CONSENT_VERSION in
// ../studyInfo.js, so returning participants are asked to consent again.

import React from 'react';
import LmuLogo from './LmuLogo.jsx';
import {
  PI_NAME,
  PI_EMAIL,
  RESEARCHER_NAME,
  CONTACT_EMAIL,
  DATA_PROTECTION_NAME,
  DATA_PROTECTION_EMAIL,
  LMU_DPO_NAME,
  LMU_DPO_PHONE,
  SUPERVISORY_AUTHORITY_NAME,
  SUPERVISORY_AUTHORITY_URL,
  ETHICS_REFERENCE,
  CONSENT_BLOCKS,
  FIRST_SESSION_MINUTES,
  LATER_SESSION_MINUTES,
  RETENTION_DEADLINE,
  FRIENDLY_TITLE,
  FORMAL_TITLE,
} from '../studyInfo.js';

/**
 * Section wrapper matching the app's existing .question-block card styling.
 */
export function Section({ title, children }) {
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

export default function ConsentText() {
  return (
    <>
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
    </>
  );
}
