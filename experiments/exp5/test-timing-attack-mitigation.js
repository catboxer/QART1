// test-timing-attack-mitigation.js
//
// READ-ONLY audit of the anti-timing-attack design for Study 2 (experiment5_responses).
//
// Design being audited: each block's raw QRNG bits are written to
//   sessions/{id}/block_commits/{blockIdx}
// BEFORE the block is processed and scored (-> sessions/{id}/minutes/{blockIdx}).
// A commit with no matching minute is an "aborted" block: bits were fetched but the block
// never got scored. If participants quit when they sense a bad block, aborted blocks would
// score BELOW chance. This script reconstructs what each aborted block would have scored and
// tests that.
//
// Usage (from the repo root):
//   node experiments/exp5/test-timing-attack-mitigation.js            # DRY RUN: prints the read cost only
//   node experiments/exp5/test-timing-attack-mitigation.js --run [--type human|baseline|ai_agent|all]
//                                                                [--min-age-hours 2]
//
// Read cost (Firestore bills per document read): one read per session document, plus ~1 read
// per count() aggregation (2 per session). Full commit/minute documents are only fetched for
// sessions where commits outnumber scored blocks. It never scans collection groups, so it
// cannot touch other experiments' data.
//
// Credentials: serviceAccountKey.json at the repo root (gitignored; same as the other export
// scripts). It is only used to read; this script never writes to Firestore.

const path = require('path');
const admin = require('firebase-admin');

const COLLECTION = 'experiment5_responses'; // C.PRESCREEN_COLLECTION in src/config.js

// ── CLI ──────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const TYPE_FILTER = argVal('--type', 'all');
// Sessions whose newest commit is younger than this may simply still be running
// (minutes are written asynchronously), so their un-scored blocks are not aborts yet.
const MIN_AGE_HOURS = Number(argVal('--min-age-hours', '2'));
const RUN = args.includes('--run');

admin.initializeApp({
  credential: admin.credential.cert(
    require(path.join(__dirname, '../../serviceAccountKey.json')),
  ),
});
const db = admin.firestore();

// ── Statistics ───────────────────────────────────────────────────────────────
function logChoose(n, k) {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}
// P(X <= k) for X ~ Binomial(n, 0.5)
function binomCdfHalf(k, n) {
  if (n === 0) return 1;
  let p = 0;
  for (let i = 0; i <= k; i++) p += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, p);
}
const fmtP = (p) => (p < 0.0001 ? '<0.0001' : p.toFixed(4));

// Layout of a committed block (same as src/lib/trialBlock.js splitBlockBits):
// bit 0 = assignment; if 1 the subject gets the first half, otherwise the second.
function scoreCommit(bits, target) {
  const n = Math.floor((bits.length - 1) / 2);
  const first = bits.slice(1, 1 + n);
  const second = bits.slice(1 + n, 1 + 2 * n);
  const subject = bits[0] === '1' ? first : second;
  const targetBit = target === 'BLUE' ? '1' : '0';
  let hits = 0;
  for (const b of subject) if (b === targetBit) hits++;
  return { hits, n };
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`🔎 Auditing ${COLLECTION} (read-only)`);
  console.log(`   session type: ${TYPE_FILTER}, ignoring sessions newer than ${MIN_AGE_HOURS}h\n`);

  // Session docs (only the few fields needed). One read per session.
  const sessionSnap = await db.collection(COLLECTION)
    .select('session_type', 'participant_id', 'completed', 'exit_reason', 'exitedEarly')
    .get();
  const sessions = sessionSnap.docs;
  const estReads = sessions.length * 3;
  console.log(`   ${sessions.length} session docs found; estimated total reads ≈ ${estReads} (+ docs of sessions with gaps)`);
  if (!RUN) {
    console.log('\nDry run only. Re-run with --run to perform the audit.');
    console.log('(Check Firebase console > Usage first if your daily read quota is a concern.)');
    process.exit(0);
  }

  // Per session: count commits and scored blocks with count() aggregations (~1 read each).
  const counts = new Map();
  const queue = [...sessions];
  async function worker() {
    while (queue.length) {
      const d = queue.pop();
      const [c, m] = await Promise.all([
        d.ref.collection('block_commits').count().get(),
        d.ref.collection('minutes').count().get(),
      ]);
      counts.set(d.id, { commits: c.data().count, minutes: m.data().count });
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));

  // Full docs only where something is unscored (or no minutes at all).
  const entries = [];
  const scoredBySession = new Map();
  let cleanCommits = 0;
  for (const d of sessions) {
    const { commits, minutes } = counts.get(d.id);
    if (commits <= minutes) { cleanCommits += commits; continue; }
    const [cs, ms] = await Promise.all([
      d.ref.collection('block_commits').get(),
      d.ref.collection('minutes').select('idx').get(),
    ]);
    entries.push({ ref: d.ref, commits: cs.docs });
    scoredBySession.set(d.id, new Set(ms.docs.map((x) =>
      typeof x.get('idx') === 'number' ? x.get('idx') : Number(x.id))));
  }
  const meta = new Map(sessions.map((d) => [d.id, d.data() || {}]));

  const now = Date.now();
  const stats = {
    sessions: 0, skippedType: 0, skippedRecent: 0,
    commits: 0, malformed: 0, cleanCommits: 0,
    sessionsWithAborts: 0, aborted: [],
  };

  for (const { ref, commits } of entries) {
    const m = meta.get(ref.id) || {};
    const type = m.session_type || 'human';
    if (TYPE_FILTER !== 'all' && type !== TYPE_FILTER) { stats.skippedType++; continue; }

    const newest = Math.max(...commits.map((c) => c.get('committedAt')?.toMillis?.() ?? 0));
    if (newest && now - newest < MIN_AGE_HOURS * 3600 * 1000) { stats.skippedRecent++; continue; }

    stats.sessions++;
    const scored = scoredBySession.get(ref.id) || new Set();
    let hadAbort = false;

    for (const c of commits) {
      const x = c.data();
      stats.commits++;
      const ok =
        typeof x.bits === 'string' && x.bits.length >= 3 &&
        x.auth && x.auth.hash && (x.target === 'BLUE' || x.target === 'ORANGE') &&
        typeof x.blockIdx === 'number';
      if (!ok) { stats.malformed++; continue; }

      if (!scored.has(x.blockIdx)) {
        const { hits, n } = scoreCommit(x.bits, x.target);
        stats.aborted.push({
          sessionId: ref.id, participant: m.participant_id, type,
          blockIdx: x.blockIdx, hits, n, completed: !!m.completed,
          exitReason: m.exit_reason || null,
        });
        hadAbort = true;
      }
    }
    if (hadAbort) stats.sessionsWithAborts++;
  }

  // ── Report ─────────────────────────────────────────────────────────────────
  stats.cleanCommits = cleanCommits;
  const A = stats.aborted;
  console.log('='.repeat(64));
  console.log('📊 SUMMARY');
  console.log(`   Sessions audited:            ${stats.sessions}`);
  console.log(`   Skipped (other type):        ${stats.skippedType}`);
  console.log(`   Skipped (possibly running):  ${stats.skippedRecent}`);
  console.log(`   Commits in fully-scored sessions (counted only): ${stats.cleanCommits}`);
  console.log(`   Commits inspected in detail: ${stats.commits}`);
  console.log(`   Malformed commits:           ${stats.malformed}${stats.malformed ? '  ⚠️' : ''}`);
  console.log(`   Sessions with aborted block: ${stats.sessionsWithAborts}`);
  console.log(`   Aborted blocks:              ${A.length}`);

  const byReason = {};
  for (const a of A) {
    const k = a.exitReason || (a.completed ? 'session completed' : 'no exit reason');
    byReason[k] = (byReason[k] || 0) + 1;
  }
  if (A.length) {
    console.log('\n   Aborted blocks by session outcome:');
    for (const [k, v] of Object.entries(byReason)) console.log(`     ${k}: ${v}`);
  }

  if (A.length === 0) {
    console.log('\n✅ No aborted blocks: every committed block was scored.');
    process.exit(stats.malformed > 0 ? 1 : 0);
  }

  // Aborts caused by QRNG outages or failed saves are not participant choices; they would dilute the test.
  const choice = A.filter((a) => a.exitReason !== 'qrng_unavailable' && a.exitReason !== 'commit_failed');
  const excluded = A.length - choice.length;
  console.log(`\n🧪 BIAS TEST on ${choice.length} aborted block(s)` +
    (excluded ? ` (excluded ${excluded} QRNG-outage / commit-failure exit(s))` : ''));

  if (choice.length === 0) process.exit(0);

  const nSessions = new Set(choice.map((a) => a.sessionId)).size;
  const nPeople = new Set(choice.map((a) => a.participant || a.sessionId)).size;
  console.log(`   From ${nSessions} session(s), ${nPeople} participant(s).`);

  // 1) Pooled trial-level test: hit rate of aborted blocks vs 0.5, one-sided (low).
  const hits = choice.reduce((s, a) => s + a.hits, 0);
  const trials = choice.reduce((s, a) => s + a.n, 0);
  const rate = hits / trials;
  const se = 0.5 / Math.sqrt(trials);
  const pLow = binomCdfHalf(hits, trials);
  console.log(`\n   Pooled hit rate: ${(100 * rate).toFixed(2)}%  (${hits}/${trials})`);
  console.log(`   95% CI (normal approx.): ${(100 * (rate - 1.96 * se)).toFixed(2)}% – ${(100 * (rate + 1.96 * se)).toFixed(2)}%`);
  console.log(`   One-sided exact binomial p (aborts score LOW): ${fmtP(pLow)}`);

  // 2) Block-level sign test: below-chance vs above-chance blocks (ties dropped).
  const below = choice.filter((a) => a.hits * 2 < a.n).length;
  const above = choice.filter((a) => a.hits * 2 > a.n).length;
  const tied = choice.length - below - above;
  // One-sided upper tail for "more low than high": P(Below >= below) = P(Above <= above).
  const pSign = binomCdfHalf(above, below + above);
  console.log(`\n   Blocks below 50%: ${below}   above 50%: ${above}   at 50%: ${tied}`);
  console.log(`   One-sided sign test p (more low than high): ${fmtP(pSign)}`);

  // Honest reading: a non-significant result from few blocks says little.
  console.log('\n   ℹ️  Interpretation');
  if (choice.length < 20) {
    console.log(`   Only ${choice.length} aborted block(s): this audit has very little power.`);
    console.log(`   A pooled hit rate must differ from 50% by about ${(100 * 1.645 * se).toFixed(1)} points to reach p<.05 here.`);
    console.log('   "Not significant" means "cannot tell", not "no selective quitting".');
  } else if (pLow < 0.05 || pSign < 0.05) {
    console.log('   ⚠️  Aborted blocks score lower than chance: consistent with selective quitting.');
    console.log('   Check for clustering by participant before drawing conclusions.');
  } else {
    console.log('   No evidence that aborted blocks score lower than chance.');
  }
  if (nPeople < choice.length) {
    console.log(`   Note: ${choice.length} blocks come from only ${nPeople} participant(s); blocks from one person are not independent.`);
  }

  console.log('\n   Sample aborted blocks:');
  choice.slice(0, 5).forEach((a) =>
    console.log(`   - ${a.sessionId.slice(0, 8)}… block ${a.blockIdx}: ${(100 * a.hits / a.n).toFixed(1)}% (${a.type})`));

  process.exit(stats.malformed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('❌ Audit failed:', err);
  process.exit(1);
});
