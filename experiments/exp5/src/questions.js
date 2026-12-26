// src/questions.js
//
// The question text and answer options are plain data in questionData.json
// (`preQuestions`, `postQuestions`). This file adds the logic around them: the attention-check
// summary and how the pre-questionnaire is cut into pages.
//
// JSON cannot hold comments, so the notes that used to sit between the questions are kept here.
// Where they applied (ids are the question ids in questionData.json):
//
// - "psiPossibility" (radio): option values are the scoring codes (0 = prefer not to answer);
//   only the labels are shown.
// - Items "hsp_*": sensory-sensitivity scale (18 items, 1-7).
// - Items "attune_*": subtle-attunement items (investigator-developed; 1-7). Other
//   investigator-developed exploratory items sit among the background and psi questions.
// - Items "rts_*": Revised Transliminality Scale (29 items, true/false).
//   Scored items (analysis only; not shown to participants):
//     2, 3, 4, 5, 8, 9, 12, 13, 16, 18, 19, 20, 21, 22, 25, 26, 29
//   Displayed but unscored: all other items.
// - Items "bq18_*": Boundary Questionnaire, 18-item short form (BQ-18).
//   Hartmann, E. (1991). Boundaries in the Mind. Basic Books.
//   Short form: Kunzendorf, R. G., et al. - confirm exact citation with Andrea.
//   Scoring: BQ18_total = sum of all 18 items (range 0-72).
//     Higher scores = thinner boundaries = greater permeability.
//     No reverse-scored items (confirm from item sheet).
//     Z-score across the analyzed sample in the notebook; use for exploratory
//     correlations only (spearmanr vs minus_log_p_swap, abs_H_deviation).
//   "bq18_15" and the items after it are thick-boundary items (higher scores = thicker
//   boundaries on these; no reverse-scoring per spec - confirm).

import questionData from './questionData.json';

export const preQuestions = questionData.preQuestions;
export const postQuestions = questionData.postQuestions;

/**
 * Attention checks: three instructed-response items spread across the long scales.
 * -> { passed, total }. They are recorded only; nothing is blocked or rejected on this.
 */
export function attentionCheckSummary(answers) {
  const checks = preQuestions.filter((q) => q.isAttentionCheck);
  const passed = checks.filter((q) => answers?.[q.id] === q.expected).length;
  return { passed, total: checks.length };
}

// ── Pre-questionnaire pages ────────────────────────────────────────────────
// Page 1 (background) is always first and the psi page is always last. The four
// scale pages in between are shown in a random order per participant (the order is
// saved with the answers as `pre_q_page_order`). Question numbers follow the order
// shown. Items inside a scale keep their fixed order.
const byIds = (ids) => preQuestions.filter((q) => ids.includes(q.id));
// Keeps file order, so an attention check placed inside a scale stays where it was put.
const byPrefix = (prefix, pageId) =>
  preQuestions.filter((q) => q.id.startsWith(prefix) || (pageId && q.page === pageId));

export const preQuestionPages = {
  first: {
    id: 'background',
    questions: byIds(['age', 'gender', 'meditationLevel', 'neurodivergence']),
  },
  randomized: [
    { id: 'sensitivity', questions: byPrefix('hsp_', 'sensitivity') },
    {
      id: 'attunement',
      questions: [
        {
          id: 'attune_instruction',
          type: 'instruction',
          required: false,
          question:
            'Please rate how true each statement is of you.\n\n1 = Not at all\n2 = Very little\n3 = Slightly\n4 = Moderately\n5 = Quite a bit\n6 = Very much\n7 = Extremely',
        },
        ...byPrefix('attune_'),
      ],
    },
    { id: 'transliminality', questions: byPrefix('rts_', 'transliminality') },
    { id: 'boundary', questions: byPrefix('bq18_', 'boundary') },
  ],
  last: {
    id: 'psi',
    questions: byIds(['experienceTypes', 'psiAbility', 'psiPossibility']),
  },
};
