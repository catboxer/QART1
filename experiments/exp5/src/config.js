// App-level settings
export const config = {
  APP_VERSION: 'STUDY2a',

  // QRNG source:
  //   'quantis'    qpsy.de via netlify/functions/quantis.js. If Quantis is down the request falls back to
  //                LFDR, and the source of every block is recorded (so far every Exp5 block used LFDR).
  //   'qrng-race'  Outshift / LFDR / ANU.
  //   'random-org' Random.org, for testing.
  //   'crypto-test' crypto.getRandomValues, local testing only (no real QRNG; timing-attack
  //                mitigations are still exercised).
  QRNG_SOURCE: 'quantis',
};

// Experiment constants grouped under experiments.pk
config.experiments = {
  pk: {
    EXPERIMENT_ID: 'STUDY2',
    VISUAL_HZ: 5, // 5 Hz pulse frequency for loading screen
    REST_MS: 2500, // 2.5 s breather
    BLOCKS_TOTAL: 80, // 80 blocks of focus → fetch → results

    // ── Bit stream size ───────────────────────────────────────────────────────
    // Change TRIALS_PER_BLOCK here — BITS_PER_BLOCK is derived automatically below.
    // Validated values: 150 | 288 | 576 | 1152
    TRIALS_PER_BLOCK: 150,

    // Firestore collection for session responses
    PRESCREEN_COLLECTION: 'experiment5_responses',
    // Multi-session accumulation
    TARGET_SESSIONS: 5, // what participants are asked to do; session 5 shows the completion message. Primary analysis: first 5.
    MAX_SESSIONS_FOR_ANALYSIS: 20, // hard cap, not advertised in the app: no further sessions once this many are completed
    PARTICIPANT_COLLECTION: 'experiment5_participants',
    EMAIL_LOOKUP_COLLECTION: 'experiment5_email_lookup',
    // Audit configuration (NIST SP 800-22 Randomness Testing)
    AUDIT_EVERY_N_BLOCKS: 10, // Run audit break every N blocks
    AUDIT_BITS_PER_BREAK: 1000, // Fetch 1000 bits for RNG quality test during audit
    // NIST tests run during audit:
    // 1. Frequency (Monobit) Test - checks proportion of 0s vs 1s (p ≥ 0.01 to pass)
    // 2. Runs Test - checks oscillation between bits (p ≥ 0.01 to pass)
    // 3. Longest Run Test - checks max consecutive 1s (p ≥ 0.01 to pass)
    // Reference: NIST SP 800-22 Rev. 1a (https://csrc.nist.gov/publications/detail/sp/800-22/rev-1a/final)

    // The target colour is drawn once at session start and held for all 80 blocks.

    AUTO_MODE_SESSIONS: 1, // Number of automated baseline sessions per launch (access via #auto URL). 1 per launch: run run-baseline-loop.sh N for N sessions, each in a fresh browser (own participant_id)
    AUTO_MODE_REST_MS: 1000, // 1 second auto-continue delay between blocks in auto-mode
    // Space #auto baseline blocks like a human: each block's wait before the fetch is drawn
    // from real human gaps (src/lib/humanPaceGaps.json). Set false for the old fixed timers.
    AUTO_MODE_HUMAN_PACE: true,
    // Part of a human gap that is the fetch itself (not waiting); subtracted from the drawn gap.
    AUTO_MODE_FETCH_ALLOWANCE_MS: 700,
    AI_MODE_SESSIONS: 1, // Number of AI agent sessions to run per launch (access via #ai URL). 1 per launch: run-ai-loop.sh N runs N sessions, each in a fresh browser
    // true (current): #ai sessions wait for the audit bits to be saved before Continue is enabled, like humans.
    // false: skip that wait (the old behaviour).
    AI_MODE_WAIT_FOR_AUDIT: true,
  },
};

// ── Derive BITS_PER_BLOCK from TRIALS_PER_BLOCK ──────────────────────────────
const pk = config.experiments.pk;

pk.BITS_PER_BLOCK = 1 + 2 * pk.TRIALS_PER_BLOCK;

// Propagate top-level fields so pkConfig consumers (C.*) can access them
pk.APP_VERSION = config.APP_VERSION;

// To test QRNG for bias run node validate-qrng-node.js. This uses 50K bits.
// Convenience export so existing imports keep working:
export const pkConfig = config.experiments.pk;
