// ai-config.js
// CommonJS version of config for Node.js AI agent
// Mirrors the AI_MODE_SESSIONS value from src/config.js

module.exports = {
  AI_MODE_SESSIONS: 1, // Number of AI agent sessions to run per launch (must match src/config.js)
  // true: close the browser and exit when the session is done (like exp5-prescreen), so a loop
  // can launch a fresh browser per session. false: leave it open until Ctrl+C.
  AI_EXIT_WHEN_DONE: true,
  // How the AI's pause before pressing "I'm Ready" is set:
  //   'fixed' - the original fixed 1 s pauses.
  //   'human' - drawn from real human gaps (src/lib/humanPaceGaps.json).
  //   'ai'    - the AI decides: once a button is loaded and enabled the AI is told so and replies
  //             "PRESS IN <N> MS" (0 = now, up to 30000). The button is pressed when its reply
  //             arrives plus any extra delay it named (its own response time is part of the gap).
  // Saved on each session doc as `pacing` ('fixed' | 'human' | 'ai').
  AI_MODE_PACING: 'ai',
  // Older switch, used only if AI_MODE_PACING is not set: true = 'human', false = 'fixed'.
  AI_MODE_HUMAN_PACE: true,
  EXPERIMENT_URL: 'http://localhost:8888/exp5/#ai' // production: 'https://experiments.whatthequark.com/exp5/#ai'
};
