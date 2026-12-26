# Exp5 — Changes

The earlier contents of this file documented the prescreen eligibility system (KS and shuffle-collapse gates, gold/silver/candidate ranks, intensity tiers, PCS and artifact warnings, `computeSessionAnalysis` / `evaluatePrescreen`). That system has been removed from the app and those notes no longer describe the code. They remain in git history.

For the current design see `README.md`. For open problems see `notebooks/KNOWN_ISSUES.md`.

## Current state (as of 2026-10-27)

- No in-app scoring, gating or ranking. The app collects data and shows participants hit rate only.
- 80 blocks per session, 301 bits per block, `TARGET_SESSIONS: 5`, `MAX_SESSIONS_FOR_ANALYSIS: 10` (updated 2026-12-23 from config.js; was written as 20).
- Target colour is fixed for the whole session (`TARGET_ASSIGNMENT: 'per_session'`).
- Bit source is `QRNG_SOURCE: 'quantis'` (qpsy.de, with `&fallback=lfdr`). Updated 2026-12-23 from config.js; this line used to say `qrng-race`. See the known problem below: the Quantis endpoint returned 404 in local tests, so every block fell back to LFDR.
- Session docs go to `experiment5_responses`, with `block_commits`, `minutes` and `audits` subcollections.

## 2026-12-20 — Human pacing for #auto / #ai, and audit-break gating (uncommitted)

### Between-block pacing (flagged, reversible)
- New: the wait between blocks in `#auto` and `#ai` sessions can be drawn from real human gaps instead of fixed timers.
  - Table: `src/lib/humanPaceGaps.json` (101 quantiles of block-to-block gaps, plus a separate table for gaps that span an audit break). Source: Exp4 human sessions (141 sessions, PI account excluded, frozen files from 2026-02-10, hashes in the JSON). Tails trimmed at 30 s (ordinary) and 60 s (audit).
  - A gap is measured between consecutive blocks' QRNG timestamps, so it includes the fetch. 700 ms (`AUTO_MODE_FETCH_ALLOWANCE_MS`) is subtracted before waiting.
  - `#auto`: `AUTO_MODE_HUMAN_PACE` in `src/config.js`. `#ai`: `AI_MODE_HUMAN_PACE` in `ai-config.js`. Both currently `true`. `false` restores the original fixed timers (`AUTO_MODE_REST_MS` = 1 s; the agent's fixed 1 s pauses).
  - Purpose: sensitivity check against the existing fixed-timer baseline and AI data. The fixed-timer behaviour is the replication.
- New session-doc field `pacing`: `'human'` | `'fixed'` for `#auto` / `#ai` sessions, `null` for humans. Sessions written before this change have no field; treat as fixed-timer (confirm against dates).
- AI prompt wording changed: the focus moment is now "immediately before and as you click I'm Ready, while the quantum data is retrieved", where it used to refer to the screen pulsing. NOT behind a flag, so it applies in both pacing arms.

### Audit-break gating (NOT flagged: applies to human, auto and AI sessions)
- Before: the audit screen's Continue button was always enabled. The audit fetch effect in `useTrialRunner.js` is cancelled when the phase changes, so leaving the audit screen before the audit bits came back meant the audit was never saved (the cancel check runs before `saveAudit`). The old agent waited 2 s on an audit screen and then clicked; `#auto` continued after `AUTO_MODE_REST_MS` (1 s).
- Now: `useTrialRunner` exposes `auditFinishedAtBlock`, set when the audit has been saved (or its fetch failed). The Continue button is disabled until then, `#auto` waits for it, and the agent polls (every 500 ms, up to 2 min) for an enabled Continue button.
- Consequence for AI sessions: the old agent could leave before a slow audit finished, so some `after_block_N` audit docs may be missing or incomplete in earlier AI sessions (and in `#auto` sessions, where the 1 s timer is shorter than a typical fetch). With the change, every audit break is saved, and the break takes at least as long as the audit fetch. In the human-pacing arm, audit-spanning gaps are therefore max(drawn gap, audit time).
- So between the old data and new human-pacing sessions there are two differences, not one: pacing, and audit completion. To separate them, run `pacing: 'fixed'` sessions with the new code, or check the old sessions' audit counts first (expected audits = `BLOCKS_TOTAL / AUDIT_EVERY_N_BLOCKS`, less one if the last break is skipped).
- Also in `useSessionPersistence.js`: a session cut short is no longer added to the participant's session count or totals (unrelated to pacing).

### Other uncommitted edits in the working tree (not described above)
- Consent wording changes (`ConsentInfoPage.jsx`, `RESEARCHER_NAME`, "just part of the focusing task").
- `fetchQRNGBits.js`, `config.js` and `README.md` edits.

## 2026-12-23 — AI agent redesign, session counts, wording and layout (all uncommitted)

Nothing in this section is committed or pushed. Several settings in `src/config.js` / `ai-config.js` are TEST values and must be reviewed before real use (list at the end). The 2026-12-20 section above is partly superseded: `AI_MODE_PACING` (below) replaces `AI_MODE_HUMAN_PACE` in `ai-config.js`, which is only read if `AI_MODE_PACING` is unset.

### AI agent (`ai-agent.js`, `ai-config.js`, `#ai`)
- **The AI decides when to press every button.** `AI_MODE_PACING: 'fixed' | 'human' | 'ai'` (saved on the session doc as `pacing`). In `'ai'` mode, once a button is loaded and enabled, the agent asks the model when to press it and the model replies `PRESS IN N MS` (N from 0 to 30000). The press happens when the reply arrives plus N ms. The model's own response time (about 0.6 to 2.3 s in tests) is part of the gap, so the earliest press is about 1 s after the button loads. The 30 s cap was chosen by hand, not derived from the human data (the human ordinary-gap table is trimmed at 30 s, audit gaps at 60 s). The agent also clamps N to 30000.
  - Buttons covered: onboarding Continue (first session and between sessions), I'm Ready, score-screen Continue, audit Continue, results Continue.
  - Every press is logged: reply time, the model's words, the chosen delay, and the measured wait (matched within about 1 to 30 ms in tests).
  - The prompt names a range and gives no example value, to avoid anchoring.
  - Earlier in the day the model chose `{"wait_seconds": N}` / `{"wait_ms": N}` JSON; replaced by the `PRESS IN N MS` form above. A reply that names no delay presses at once.
- **What the model is told and remembers.** Instructions are pinned: the onboarding text from the screen and the target colour are the first message of every call, so they never drop out. The memory window is the last 12 messages (about 2 blocks; it was 20). The score message mirrors the human's score screen: block number, this block's score, and "Totals so far: X hits/Y trials" (the totals line was not given to the model before). `expState` on the score screen now carries `totalHits` and `totalTrials`. Checked in a 5-block run: the on-screen totals include the block just finished (295/600 after block 4, 374/750 after block 5, matching the sums of the blocks). The exact message sent to the model is not logged.
- **Wrap-up questionnaire for `#ai` is kept.** It was skipped for a while on 2026-12-23 (so some test AI docs have no `post_survey`), then restored. The model answers it each time from its own conversation (nothing is hard-coded; if the model gives no usable answers the agent skips the form and the doc has no `post_survey`, see 2026-12-25). In the AI sessions checked, the answers were nearly identical (`focusStyle: active_push`, `auditoryEnvironment: silence`, `focusTarget: target_color`, sliders 6 to 8, free text always about a strong connection to the colour). The end-of-run debrief question was removed (its answers were only printed, never saved, and were the same every time). The form is filled with short fixed waits (200 to 800 ms), and the submit button is not timed by the model.
- **Audit gate is ON for the AI** (`AI_MODE_WAIT_FOR_AUDIT: true`). The agent waits for the audit Continue button to be enabled (audit bits saved) before asking the model.
- **Fixed pauses removed in `'ai'` mode:** the 2 s after onboarding, the 2 s before and 1 s after the audit click, the 1 s before the results Continue, and the 1 s render wait before reading the target (now waits for the target text). Remaining fixed waits: 3 s plus 2 s at launch, 3 s before closing the browser at the end (so the last database writes flush), and 500 ms polling.
- **One session per launch.** `AI_MODE_SESSIONS: 1` and `AI_EXIT_WHEN_DONE: true`: the agent closes the browser and exits after one session. `run-ai-loop.sh N` (new, repo root: `bash experiments/exp5/run-ai-loop.sh 3`) launches N fresh browsers in a row. Each launch is a new anonymous Firebase user, so AI sessions have separate participant ids and each has `session_number: 1`. Decide before analysis whether to cluster AI sessions.
- **Bug fixes in the agent:** the onboarding screen was missed in session 2 because its text contains "Your target color" (an old text check rejected any page with "YOUR TARGET"); now detected through `expState.phase === 'onboarding'`. The "pulsing screen stuck" timeout was raised from 5 s to 45 s (the app retries a failed fetch 3 times). Only one monitor tick runs at a time (overlapping ticks caused duplicate model calls). Repeated "detached Frame" errors are counted, logged with diagnostics, and after 40 in a row the agent closes and exits. A session-count guard stops a run that starts more sessions than `AI_SESSIONS`. The root cause of the original page loss is not proven.

### Session counts and sessions saved
- `#ai` sessions were counted twice (the results phase and the post-survey both added one), so the second session in a browser got `session_number` 3. Fixed in `MainApp.jsx`: the post-survey `setSessionCount(+1)` is skipped for `#ai` and `#auto`.
- The participants profile `session_count` had stopped at 5 because `firestore.rules` capped it at `<= 5` and the write failed silently. The local rules file now allows `<= 20`. **NOT DEPLOYED**, and `firestore.rules` is listed in `.gitignore`. Check that the live rules match the local file before deploying.

### Human-facing screens
- Results screen: big score box for the session, then the heading "Your Average Across N Session(s):", then a same-height box with the cumulative average, then the thank-you line. Both boxes have `minHeight: 156`, and the heading has extra space above it. "Thank you for completing N session(s)" uses the real count. The final screen shows the real count ("N Sessions Complete"). "TARGET: EXCEED 50%" was removed.
- Consent page: Principal Investigator, Researcher and Ethics approval each on their own line.
- Returning-participant question reworded because "Have you already taken part in this study?" read as "have you finished?": now "Is this your first session, or have you done a session of this study before?", with the buttons "This is my first session" / "I have done a session before".

### Known issues and open points
- **Quantis returns 404** (also without a key); every block currently records `lfdr`. If LFDR also fails the app gets a 503, retries 3 times, then stops that block. Needs whoever runs qpsy.de, or the LMU setup.
- **Participant-code (volunteer ID) users have no `experiment5_email_lookup` doc.** That doc is written only when an email was given (both save paths are gated on it). A code leads to the records directly: hash = first 32 hex characters of SHA-256 of `volunteer-id:<code>` (code lowercased, words joined by hyphens), which is the id of the profile in `experiment5_participants` and the `participant_hash` on session docs. The hash cannot be reversed to a code.
- Deleting a session doc does not change the participant's profile counters (`session_count`, `total_hits`, `total_trials`); they must be corrected by hand.
- Several test sessions from 2026-12-20 to 2026-12-23 (AI and baseline, including 5-block ones) are in the real `experiment5_responses` collection and need marking or excluding.
- The first answer the model gives can anchor later ones (in one earlier run it chose 0 s every time; in recent 5-block runs it chose delays of 500 to 3000 ms and never 0). Not tested over 80 blocks or many launches.
- LMU migration: see `LMU_MIGRATION_SECURITY_PLAN.md`. A watcher that starts one baseline and one AI session after each completed human session is designed (source-agnostic) but not built.

### Test settings to review before real use
- `AUTO_MODE_SESSIONS: 3` (production 5), `AI_MODE_SESSIONS: 1` per launch (run N launches instead).
- `BLOCKS_TOTAL` and `AUDIT_EVERY_N_BLOCKS` are back at 80 and 10 (they were set to 5 and 3 for short test runs).
- `AI_MODE_PACING: 'ai'`.

## Draft methods text: AI agent in Exp5 compared with Exp4 (written 2026-12-23, not yet used in a paper)

Describes the `pacing: 'ai'` arm as it runs on 2026-12-23. Sessions with `pacing: 'fixed'` or `'human'` need their own sentence, because their timing is set by the agent, not by GPT. Sessions written before 2026-12-20 have no `pacing` field; treat them as fixed-timer after checking the dates.

Checked against `experiments/exp4/ai-agent.js` (one commit, "Add complete exp4 implementation from exp4-ai branch"). It is not confirmed that this is the exact file that produced the Exp4 data, nor were the model string and token limits compared.

> **AI agent (Exp5).** The AI condition again used GPT-4o-mini, which generated text responses, and a Puppeteer automation layer, which executed the corresponding browser actions. As in Exp4, Puppeteer detected the "Ready" screen and gave GPT a prompt mirroring what a human participant would see (e.g., "Focus intention on BLUE."), and a second prompt aligned with the pulsing target display during the "Fetching quantum data..." phase.
>
> Exp5 differed from Exp4 in four ways. **(1) Timing.** In Exp4 the click followed GPT's reply after a fixed 1 s pause, and the content of the reply played no role. In Exp5 GPT was told that the button was available and asked to choose when to press it, replying "PRESS IN N MS" with N between 0 and 30,000. Puppeteer waited N milliseconds after the reply arrived and then pressed the button. This applied to every button the agent pressed: the onboarding Continue, "I'm Ready", the Continue after each block's score, the Continue after each audit break, and the final Continue. GPT's own response time (about 0.6 to 2.3 s) is part of every gap, so it could not press earlier than that after a button appeared. **(2) Feedback.** After each block the agent received the same information as a human's score screen: that block's score and hits, and the running total of hits and trials for the session ("Totals so far"). In Exp4 it received the block's hit-rate percentage only. **(3) Memory.** The task instructions (the onboarding text and the target colour) were sent with every call, and the model also saw its last 12 messages, about two blocks. In Exp4 it saw the last 6 messages, and the instructions dropped out of view early in the session. **(4) Audit breaks.** The agent was asked about the audit screen's Continue button only after the audit data had been saved, as for human participants.
>
> Each AI session was run in a fresh browser, as a separate anonymous participant, with no carry-over from one session to the next. The AI condition is a procedural control and an exploratory probe, as in Exp4. It still differs from human participation: it cannot act without an API reply, it has no view of the screen except the text it is given, and its choices about timing are limited to the numbers it writes.

### Exp4 agent vs Exp5 agent (the facts behind the text above)

| | Exp4 (`experiments/exp4/ai-agent.js`) | Exp5, `'ai'` arm |
|---|---|---|
| Click timing | Click after GPT's reply plus a fixed 1000 ms; reply content not used | GPT replies `PRESS IN N MS` (0 to 30000); click after reply plus N ms; the agent also clamps N to 30000 |
| Buttons GPT is asked about | "I'm Ready" only | Every button (onboarding, I'm Ready, score Continue, audit Continue, results Continue) |
| Ready prompt | "Block N. Focus intention on BLUE. Ready?" | Same opening, plus the instruction to choose when to press |
| Pulsing prompt | "Pulsing BLUE NOW. Focus." | Unchanged |
| Block feedback | "Block N done. Score: X%. Target?" (percentage only) | Block score and hits/trials, plus "Totals so far: X hits/Y trials", as on the human screen |
| Memory | Last 6 messages (3 exchanges) | Instructions pinned on every call, plus last 12 messages (about 2 blocks) |
| Sessions | Up to 12 sessions in one browser (`AI_MODE_SESSIONS: 12`); whether history carried across sessions was not checked | One session per launch, separate anonymous participant each |
| Audit break | The old agent could leave before the audit was saved | Continue waits until the audit is saved |

### To confirm before use
- The reply-time range (0.6 to 2.3 s) and the delays the AI chose come from a few runs. Recompute them from the three full 80-block runs of 2026-12-23 once they have finished.
- The questionnaire is left out of the text. The model answers it from its own session; in the sessions checked the answers were nearly identical.

## 2026-12-25 — Agent: model-call timeout, questionnaire skip, baseline launcher (uncommitted, untested)

Not run since these edits. The agent file passes `node --check`.

### `ai-agent.js`
- **Model-call timeout: 30 s per attempt, 2 retries** (`new OpenAI({ timeout: 30000, maxRetries: 2 })`). The library default is 10 min per attempt with 2 retries. On 2026-12-23 one call (the first reply, at the onboarding Continue of the first full 80-block launch, doc `5OZ3EH`) was logged as taking 2,114,969 ms (about 35 min) before block 1; no sleep (the Mac was under `caffeinate`) and no rate-limit lines, so the cause is not proven, but it fits a stalled connection plus the default timeout and retries. Normal replies in the three full runs (504 replies): median 0.9 s, 99th percentile 2.7 s, slowest normal 5.5 s.
  - Analysis consequence: a block-to-block gap longer than about 30 s now means a stalled call, not the AI's choice. Gaps over about 30 s should be flagged or excluded from timing comparisons.
  - Analysis consequence for that one session: its doc `createdAt` (14:22:55 PST) is 35 min before its first block (14:58:23). Use the first-block time as the session time.
- **Questionnaire is skipped when the model gives no usable answers.** Before, a failed or unreadable reply made the agent submit built-in default answers (sliders 5 and 5, `meditative`, `prefer_not_to_answer`), which would have looked like real answers in the data. Now it logs `SKIPPED the post-session questionnaire` and the doc has no `post_survey`. The session is already saved and marked completed at the results phase, so only the survey is missing. With `AI_EXIT_WHEN_DONE: true` (the current setting) the agent then closes the browser after 3 s and exits with code 0, so a loop carries on to the next launch; with it `false`, the browser is left open. The app cannot go to another session without the form being submitted, so with several sessions per launch this would end the run. The skip path has not been exercised.

### New `experiments/exp5/run-baseline.js`
- Launches the `#auto` baseline in a visible Chromium window at `http://localhost:8888/exp5/#auto` (override with `EXPERIMENT_BASE_URL`), clicks nothing, logs what the app logs, and closes the browser 5 s after the app logs `session finished ... complete`. Adapted from `experiments/exp4/run-baseline.js` (exp5 has no `Session marked as completed` log line, so it watches the `[auto/ai] session finished: count X -> Y, target T, complete` line instead).
- **One launch = one session in a fresh browser = one new anonymous participant** (default `SESSIONS_PER_RUN` is 1; `AUTO_MODE_SESSIONS` in `src/config.js` is now 1). New `run-baseline-loop.sh N` runs N launches in a row (`caffeinate -di bash experiments/exp5/run-baseline-loop.sh 3`), like `run-ai-loop.sh`. Whole-run timeout 90 min. With `SESSIONS_PER_RUN` above 1 the sessions share one browser and so one participant.
- Why: for `#auto` and `#ai` the participant id is the browser's anonymous Firebase user. The first baseline test of 2026-12-23 ran 3 sessions in one browser and all three share one `participant_id` (`5xWZRM`); the three AI launches each used a fresh browser and have three different `participant_id`s. The three baseline sessions of 2026-12-23 are therefore one cluster, not three.
- Known quirk, not changed: `participant_hash` on the first session doc of a launch is `null`, and is set on later sessions in the same browser. AI docs (one session per launch) always have `participant_hash: null`. Use `participant_id` to identify a participant.
- Run with `caffeinate -di` (repo root, dev server up). The Mac's power setting is `sleep 1`, and an idle sleep at 12:50:27 on 2026-12-23 stopped a launch 17 s after its last saved block (detached-frame errors followed).

### Runs of 2026-12-23 that these notes refer to
- AI, `pacing: 'ai'`: `2rNtqb` (12:20 PST), `5OZ3EH`, `Ih5gqz`, `8IFb6x`, all 80 blocks, 7 audits, completed, with `post_survey`. `Qpvn8N` stopped at block 52 (sleep) and was never completed.
- Baseline, `pacing: 'human'`: `zf61wa`, `A51ips`, `LC1nb0` (one participant, sessions 1 to 3), all 80 blocks, 7 audits, completed.
- A comparison with the Exp4 AI and baseline groups showed no differences beyond chance at this sample size (3 per arm; the smallest detectable hit-rate difference is about 0.76 percentage points). New AI block-to-block gaps: median 8.2 to 9.2 s against 5.0 s for the Exp4 AI. New baseline: median 4.8 to 5.5 s with a long tail, as designed, against 2.4 s for the Exp4 baseline (fixed timers). Inputs: Exp4 frozen files from 2026-02-10 (blocks `3328875750873c70`, sessions `6b54ae50ba65bcfa`); new data `new_blocks_2026-12-23.csv`, hash `55dcc3d058d81863` (kept in the session scratchpad, not in the repo). The per-block QRNG source was missing from that export only because the export read the wrong place (see the 2026-12-25 run below): the provider is stored on the session doc, not on the per-block docs. Checked afterwards: all of these sessions used `lfdr` for all 80 blocks.
- All of these are test-period docs in the real `experiment5_responses` collection; mark or exclude them as needed.

### Runs of 2026-12-25 (10:29 to about 11:40 PST; one `caffeinate -di`, fresh browser per launch)
- AI, `pacing: 'ai'`: `UewcnP`, `pckC3Y`, `A7AlM6`. Baseline, `pacing: 'human'`: `ArxPdH`, `aNn85Q`, `FVGFzP`. All six: 80 blocks, 7 audits, completed, six different `participant_id`s (so the fresh-browser change works). The AI sessions have a `post_survey`. Both loops exited 0, with no errors.
- Hit rate against Exp4 same-class sessions: new AI 0.5011 against 0.5001 (z +0.38; delta z +1.24); new baseline 0.4988 against 0.5002 (z -0.52; delta z +0.21). No single session is significant against chance (largest hit-rate z -1.06, largest delta z +1.37). Block z SD: new AI 1.033, new baseline 1.084 (each +/-0.046); Exp4 groups 0.994 to 1.006. The baseline value is 1.8 SE above 1.0, probably noise with 240 blocks, but worth watching as sessions accumulate.
- Timing (block-to-block gaps): AI median 7.5 to 9.3 s, longest 20 s; baseline median 4.5 to 5.2 s, p95 16 to 18 s, with one gap over 30 s in each of two baseline sessions (37.1 s and 32.3 s), consistent with long human-pace draws, not checked further.
- Data: `new_blocks_2026-12-25.csv`, hash `6e4bc84c5fb0df42` (session scratchpad, not in the repo); Exp4 inputs as above.
- **QRNG provider:** stored on the session doc (`qrng_provider`, `qrng_provider_sequence`, run-length encoded), not on the per-block `minutes` docs, so a per-block export has to take it from the session doc. For every session of 2026-12-23 and 2026-12-25 it is `lfdr` for all 80 blocks: the Quantis request fails (404) and the fallback is used each time. Exp5's data so far therefore comes from LFDR, not Quantis.
- All 2026 sessions in `experiment5_responses` are test data; no marking needed.

## 2026-12-25 — AI model moved to gpt-6-luna; model details saved on each AI session doc
- **Design change:** the AI arm no longer uses `gpt-4o-mini`. `AI_MODEL` in `ai-config.js` is now `gpt-6-luna`. AI sessions from this point are **not comparable** to Exp4's AI sessions (different model, different design). Third-party sites say the `gpt-4o-mini-2024-07-18` snapshot is retired by OpenAI on 2027-01-14; not checked against OpenAI's own page.
- **`ai_agent_info` (new field on `#ai` session docs; `null` for human and baseline):** `requested_model`, `returned_models` (the model name the API answered with), `system_fingerprints`, `request_ids` (one `x-request-id` per model call), `temperature` (`api_default`, not set), `max_completion_tokens` (1000, a ceiling that includes hidden reasoning), `reasoning_effort`, `memory_window_messages` (12), `pacing`, `agent_commit` (`+uncommitted` if `ai-agent.js` or `ai-config.js` had local changes), `node_version`, `openai_sdk_version`. Written when the session doc is created and again at each save, so the model names and request ids returned during the session are included.
- **What Luna does and does not tell you (tested 2026-12-25):** it returns only the name `gpt-6-luna`, with no dated snapshot and `system_fingerprint: null`. A change in the model behind that name would not show in the data; the session `timestamp` is the only way to split sessions around a known update. A change in `returned_models` to a dated name would be a sign of a change.
- **Code changes needed for Luna:** it rejects `max_tokens` and needs `max_completion_tokens`. It reasons internally and the hidden reasoning counts against that cap: with caps of 20 and 50 the reply was EMPTY (the agent would have read that as "press at once"); 100 worked. The agent now uses a ceiling of 1000 tokens on every call (`MIN_COMPLETION_TOKENS`). All model calls go through `createChat()` in `ai-agent.js`.
- **Reasoning effort:** `AI_REASONING_EFFORT: 'high'` (options `none`, `low`, `medium`, `high`; `minimal` is not accepted). Set 2026-12-25 and sent with every call. **The first Luna session (started 18:44 PST) ran before this and used the API default**; its doc has no `reasoning_effort` field. In short tests the default used about 51 reasoning tokens against 0, 33, 56 and 73 for none, low, medium and high, so it looked like `medium`; that is a guess from token counts.
- The earlier 2026-12-25 `gpt-4o-mini` AI session (80 blocks, 17:44 PST) has `ai_agent_info` with returned model `gpt-4o-mini-2024-07-18` and three different fingerprints within the one session; `openai_sdk_version` was null (fixed afterwards).
