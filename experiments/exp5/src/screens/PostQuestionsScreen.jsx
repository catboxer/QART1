import React from 'react';
import { QuestionsForm } from '../Forms.jsx';
import { postQuestions } from '../questions.js';
import { savePostSurvey, setUidSessionCount } from '../lib/database.js';

export default function PostQuestionsScreen({ runRef, saveSessionAggregates, participantHash, sessionCount, setSessionCount, uid, isAIMode, isAutoMode, goToSummary }) {
  // Expose phase for AI agent polling
  if (isAIMode && typeof window !== 'undefined') {
    window.expState = { phase: 'done' };
  }

  return (
    <div style={{ position: 'relative' }}>
      <QuestionsForm
        title="Quick wrap-up"
        questions={postQuestions}
        onSubmit={async (answers, { valid }) => {
          if (!valid) return;
          try {
            if (runRef) {
              await saveSessionAggregates();
              await savePostSurvey(runRef, answers);
            }

            // No email — use UID-based counter in participants/{uid} (same-device only)
            if (!participantHash) {
              const newCount = sessionCount + 1;
              if (uid) {
                try {
                  await setUidSessionCount(uid, newCount);
                } catch (e) {
                  console.error(
                    'UID count update failed (non-blocking):',
                    e,
                  );
                }
              }
              setSessionCount(newCount);
              goToSummary();
              return;
            }

            // Cumulative data already saved in results phase — just update session count and proceed.
            // In #ai mode the results-phase effect has already counted this session (via
            // onHistoryUpdated), so adding 1 here would double count: session 2 was stamped 3.
            if (!isAIMode && !isAutoMode) setSessionCount(sessionCount + 1);
            goToSummary();
          } catch (e) {
            console.warn('Post survey save error:', e);
            goToSummary();
          }
        }}
      />
    </div>
  );
}
