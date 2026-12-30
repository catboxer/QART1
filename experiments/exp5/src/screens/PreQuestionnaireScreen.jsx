import React from 'react';
import PagedQuestionnaire from '../PagedQuestionnaire.jsx';
import { preQuestionPages, attentionCheckSummary } from '../questions.js';
import { savePreQuestionnairePage, markQuestionnaireDone } from '../lib/database.js';

export default function PreQuestionnaireScreen({ requireUid, participantHash, goToOnboarding }) {
  return (
    <div style={{ position: 'relative' }}>
      <PagedQuestionnaire
        title="Before you begin"
        pages={preQuestionPages}
        onPageSaved={async ({ pageIndex, answers, order, isLast }) => {
          // Save the answers so far (merged) under this browser's private
          // participants/{uid} document, with the participant key and the
          // order the pages were shown in.
          let saved = false;
          try {
            const uidNow = await requireUid();
            await savePreQuestionnairePage(uidNow, {
              answers,
              participantKey: participantHash,
              pageOrder: order,
              pageIndex,
              // Attention-check result so far (recorded only; never blocks anyone)
              extra: (() => {
                const a = attentionCheckSummary(answers);
                return { attention_checks_passed: a.passed, attention_checks_total: a.total };
              })(),
            });
            saved = true;
          } catch (e) {
            console.warn('Pre survey save error (non-blocking):', e);
          }
          // After the last page: mark the questionnaire as submitted on THIS
          // participant's profile (the flag the next visit reads to skip it). Only when the
          // answers were saved: otherwise the flag would lock out a retry and the answers are lost.
          if (isLast) {
            if (!saved) {
              console.warn('Questionnaire flag not set: the answers were not saved, so it will be shown again next visit');
            } else if (participantHash) {
              try {
                await markQuestionnaireDone(participantHash);
              } catch (e) {
                console.error('Questionnaire flag save failed:', e);
              }
            } else {
              console.warn('Questionnaire flag not saved: no participant key');
            }
          }
        }}
        onComplete={() => goToOnboarding()}
      />
    </div>
  );
}
