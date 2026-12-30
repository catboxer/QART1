import React, { useRef, useState } from 'react';
import { pkConfig as C } from '../config.js';
import { saveContactPreferences, saveConsentRecord } from '../lib/database.js';
import ConsentInfoPage from '../ui/ConsentInfoPage.jsx';
import { CONSENT_VERSION } from '../studyInfo.js';
import ReturningParticipantGate from '../ui/ReturningParticipantGate.jsx';
import WelcomeBackPage from '../ui/WelcomeBackPage.jsx';
import UserIdScreen from '../ui/UserIdScreen.jsx';
import { generateUserId, normalizeUserId } from '../lib/userId.js';

/**
 * Everything before a session starts (the "consent" phase): the first-session-or-returning gate,
 * the consent page, the welcome-back page and the user-ID screen. startEntry holds every guard
 * (consent record, contact preferences, session cap, pre-questionnaire skip), so a returning
 * participant who skips consent goes through exactly the same checks as one who consents.
 */
export default function EntryFlow({ loadParticipant, peekParticipant, resetCompletionFlag, emailOptInRef, goToPreQ, goToOnboarding, goToMaxSessions }) {
  const [declinedParticipation, setDeclinedParticipation] = useState(false);
  // Entry before consent: 'ask' ("have you taken part before?"), 'welcome_back' (already
  // consented to the current text, so skip consent), 'consent', or 'show_user_id'.
  const [entryStep, setEntryStep] = useState('ask');
  const [returning, setReturning] = useState(null); // { email } | { userId }
  const [prefillEmail, setPrefillEmail] = useState('');
  // Participant who chose a generated user ID: the new ID, and the consent details to finish with
  const [newUserId, setNewUserId] = useState(null);
  const [pendingConsent, setPendingConsent] = useState(null);
  const [entryBusy, setEntryBusy] = useState(false);
  const entryBusyRef = useRef(false); // set at once; state alone lags a render behind a fast double click
  const [entryError, setEntryError] = useState('');

  // Run one entry action at a time. A second click while one is running is ignored, and any
  // failure (for example the profile could not be loaded) shows a message and can be retried,
  // instead of carrying on without the participant's profile.
  const runEntry = async (fn) => {
    if (entryBusyRef.current) return;
    entryBusyRef.current = true;
    setEntryBusy(true);
    setEntryError('');
    try {
      await fn();
    } catch (e) {
      console.error('Entry failed:', e);
      setEntryError(
        "We couldn't load your details just now, so nothing was started. " +
        'Please check your connection and try again.',
      );
    } finally {
      entryBusyRef.current = false;
      setEntryBusy(false);
    }
  };
  const errorBanner = entryError ? (
    <div role="alert" style={{ margin: '12px auto', maxWidth: 540, padding: 12, border: '1px solid var(--danger)', borderRadius: 8, color: 'var(--danger)', textAlign: 'center' }}>
      {entryError}
    </div>
  ) : null;

  const startEntry = async ({ load, contact, consentVersion }) => {
    // Reset completion state so it's recomputed fresh for this session
    resetCompletionFlag();
    // Results-contact permission (also used when a session completes). Only set when a consent
    // page gave an answer this visit. Without an email there is nothing to contact them
    // through: false.
    if (contact) {
      emailOptInRef.current = contact.email ? contact.resultsContact : false;
    }
    const loaded = await load();
    const { skipPreQ, usableCount, participantHash: loadedHash } = loaded;
    // Remember which consent text this participant agreed to, so returning visits can skip it.
    if (consentVersion && loadedHash) {
      saveConsentRecord(loadedHash, { version: consentVersion }).catch((e) =>
        console.error('Consent record save failed:', e),
      );
    }
    // Contact preferences, saved with the private linkage record each time a consent page is
    // answered. The latest answer is current; every answer is kept in contact_history.
    if (contact?.email && loadedHash) {
      saveContactPreferences(loadedHash, {
        resultsContact: contact.resultsContact,
        futureContact: contact.futureContact,
        sessionNumber: usableCount + 1,
      }).catch((e) => console.error('Contact preferences save failed:', e));
    }
    if (usableCount >= C.MAX_SESSIONS_FOR_ANALYSIS) {
      goToMaxSessions();
      return;
    }
    // Straight on: skip the pre-questionnaire only if this participant has already submitted it.
    if (skipPreQ) goToOnboarding();
    else goToPreQ();
  };

  if (declinedParticipation) {
    return (
      <div
        className="App"
        style={{ textAlign: 'center', padding: 24 }}
      >
        <h1>You have chosen not to participate</h1>
        <p>
          No information was recorded. You may now close this
          window.
        </p>
      </div>
    );
  }

  if (entryStep === 'ask') {
    return (
      <ReturningParticipantGate
        onNew={() => setEntryStep('consent')}
        onLookup={async (typed) => {
          // An "@" means an email address; otherwise it is a four-word user ID.
          const isEmail = typed.includes('@');
          const who = isEmail
            ? { email: typed }
            : { userId: normalizeUserId(typed) };
          const r = await peekParticipant(who);
          if (r.profile?.consent_version === CONSENT_VERSION) {
            setReturning(who);
            setEntryStep('welcome_back');
            return { found: true };
          }
          if (r.profile) {
            // Known, but they have not agreed to the current consent text.
            if (isEmail) setPrefillEmail(typed);
            setEntryStep('consent');
            return { found: true };
          }
          return { found: false };
        }}
      />
    );
  }

  if (entryStep === 'welcome_back') {
    return (
      <>
        {errorBanner}
        <WelcomeBackPage
          busy={entryBusy}
          onContinue={() =>
            runEntry(() =>
              startEntry({
                load: () =>
                  loadParticipant(returning?.email || null, returning?.userId || null),
                contact: null,
                consentVersion: null,
              }),
            )
          }
        />
      </>
    );
  }

  if (entryStep === 'show_user_id' && newUserId) {
    return (
      <>
        {errorBanner}
        <UserIdScreen
          userId={newUserId}
          busy={entryBusy}
          onConfirmed={() =>
            runEntry(() =>
              startEntry({
                load: () => loadParticipant(null, newUserId),
                contact: { email: null, resultsContact: false, futureContact: false },
                consentVersion: pendingConsent?.consentVersion || null,
              }),
            )
          }
        />
      </>
    );
  }

  return (
    <div style={{ position: 'relative' }}>
      {errorBanner}
      <ConsentInfoPage
        initialEmail={prefillEmail}
        busy={entryBusy}
        onDecline={() => setDeclinedParticipation(true)}
        onAgree={({
          email,
          resultsContact,
          futureContact,
          consentVersion,
          wantsUserId,
        } = {}) =>
          runEntry(async () => {
          if (wantsUserId) {
            // Make a new, unused four-word ID, show it, and only continue once they have
            // typed it back. Nothing is saved until then.
            let id = generateUserId();
            for (let i = 0; i < 5; i++) {
              const taken = await peekParticipant({ userId: id });
              if (!taken.profile) break;
              id = generateUserId();
            }
            setNewUserId(id);
            setPendingConsent({ consentVersion });
            setEntryStep('show_user_id');
            return;
          }
          return startEntry({
            load: () => loadParticipant(email),
            contact: { email, resultsContact, futureContact },
            consentVersion,
          });
          })
        }
      />
    </div>
  );
}
