// experiments/exp5/watch-alerts.js
//
// Phone alerts for unattended runs (baseline / AI loops). Run it on the machine that runs the loop:
//   node experiments/exp5/watch-alerts.js            (from the repo root; leave it running)
//   node experiments/exp5/watch-alerts.js --dry      one check, prints instead of sending
//   node experiments/exp5/watch-alerts.js --test     sends one test message to your phone
//
// It checks every CHECK_EVERY_MIN minutes and sends a push notification (via ntfy.sh) when:
//   1. a recent session ended early with a QRNG failure ("qrng_unavailable") or any exit_reason
//   2. the QRNG function itself fails a health check (and the LFDR fallback fails too)
//   3. the dev server (port 8888) is not answering
//   4. a session has been "in progress" for longer than STALL_MIN minutes (stuck)
//   5. the run loop is running but no new session has appeared for NO_NEW_SESSION_MIN minutes
// A message is sent at most once per problem per RESEND_MIN minutes. A "back to normal" message
// is sent when a problem clears.
//
// Notification content is generic (problem + counts + session ids). No participant data.
// Setup: install the free "ntfy" app on your phone, subscribe to a long random topic name, and put
// that topic in ~/.qart-alert-topic (one line). It lives OUTSIDE the repo; treat it like a password.
// The Firestore key is the repo-root serviceAccountKey.json (gitignored), same as the other scripts.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const admin = require(path.join(__dirname, 'node_modules', 'firebase-admin'));

const CHECK_EVERY_MIN = 5;
const STALL_MIN = 25;            // a normal session is ~7-9 minutes
const NO_NEW_SESSION_MIN = 20;
const RESEND_MIN = 60;
const BASE = process.env.EXPERIMENT_BASE_URL || 'http://localhost:8888';
const COLLECTION = 'experiment5_responses';

const topicFile = path.join(os.homedir(), '.qart-alert-topic');
const TOPIC = process.env.NTFY_TOPIC || (fs.existsSync(topicFile) ? fs.readFileSync(topicFile, 'utf8').trim() : '');
const DRY = process.argv.includes('--dry'); // print instead of sending; one check, then exit
if (!TOPIC && !DRY) { console.error(`No topic. Put a long random topic name in ${topicFile}`); process.exit(1); }

admin.initializeApp({ credential: admin.credential.cert(require(path.resolve(__dirname, '../../serviceAccountKey.json'))) });
const db = admin.firestore();

let tick = 0;
const lastSent = {};   // problem key -> time sent
const active = new Set();

async function push(title, body, priority = 'high') {
  if (DRY) { console.log('[dry] would push:', title, '-', body); return; }
  try {
    await fetch(`https://ntfy.sh/${TOPIC}`, { method: 'POST', headers: { Title: title, Priority: priority }, body });
  } catch (e) { console.error('push failed:', e.message); }
}
async function raise(key, text) {
  active.add(key);
  if (Date.now() - (lastSent[key] || 0) < RESEND_MIN * 60000) return;
  lastSent[key] = Date.now();
  console.log(new Date().toISOString(), 'ALERT', key, text);
  await push('QART alert', text);
}
async function clear(key, text) {
  if (!active.delete(key)) return;
  lastSent[key] = 0;
  console.log(new Date().toISOString(), 'CLEARED', key);
  await push('QART ok', text, 'default');
}
const loopRunning = () => { try { execSync('pgrep -f "run-baseline-loop|run-ai-loop|run-baseline.js|ai-agent.js"', { stdio: 'pipe' }); return true; } catch { return false; } };

async function check() {
  // 3. server
  let serverOk = false;
  try { serverOk = (await fetch(`${BASE}/exp5/`, { signal: AbortSignal.timeout(10000) })).ok; } catch {}
  serverOk ? await clear('server', 'Dev server answering again.') : await raise('server', `Server not answering at ${BASE}.`);

  // 2. QRNG health (same call the app makes, 8 bytes, with the LFDR fallback)
  if (serverOk && (tick++ % 3 === 0)) { // every 3rd check (15 min): each call uses a little provider quota
    let q = 'no response';
    try {
      const j = await (await fetch(`${BASE}/.netlify/functions/quantis?n=8&fallback=lfdr`, { headers: { Referer: `${BASE}/exp5/` }, signal: AbortSignal.timeout(20000) })).json();
      q = j.success === false ? (j.error || 'failed') : (j.source ? '' : 'no source');
    } catch (e) { q = e.message; }
    q ? await raise('qrng', `QRNG health check failed (${q}).`) : await clear('qrng', 'QRNG health check passing again.');
  }

  // sessions in the last 3 hours
  const since = new Date(Date.now() - 3 * 3600000).toISOString();
  const snap = await db.collection(COLLECTION).where('timestamp', '>=', since).get();
  const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

  // 1. early exits in the last 30 min
  const recent = rows.filter(r => Date.now() - Date.parse(r.timestamp) < 30 * 60000);
  const bad = recent.filter(r => r.exitedEarly === true);
  bad.length
    ? await raise('exit', `${bad.length} session(s) ended early in the last 30 min (${[...new Set(bad.map(r => r.exit_reason || 'unknown'))].join(', ')}). e.g. ${bad[0].id}`)
    : await clear('exit', 'No early exits in the last 30 min.');

  // 4. stuck session
  const stuck = rows.filter(r => !r.completed && !r.exitedEarly && Date.now() - Date.parse(r.timestamp) > STALL_MIN * 60000 && Date.now() - Date.parse(r.timestamp) < 3 * 3600000);
  stuck.length ? await raise('stuck', `${stuck.length} session(s) in progress over ${STALL_MIN} min, e.g. ${stuck[0].id}`) : await clear('stuck', 'No stuck sessions.');

  // 5. loop running but nothing new
  const newest = rows[0] ? Date.parse(rows[0].timestamp) : 0;
  if (loopRunning() && Date.now() - newest > NO_NEW_SESSION_MIN * 60000) await raise('quiet', `Run loop is active but no new session for ${NO_NEW_SESSION_MIN}+ min.`);
  else await clear('quiet', 'New sessions are arriving again.');
}

(async () => {
  console.log(`watching ${BASE} every ${CHECK_EVERY_MIN} min; topic file ${topicFile}`);
  if (process.argv.includes('--test')) { await push('QART alert test', 'Test message from watch-alerts.js. If you see this, phone alerts work.'); console.log('test message sent'); process.exit(0); }
  for (;;) {
    try { await check(); if (DRY) { console.log('dry check done'); process.exit(0); } } catch (e) { console.error(new Date().toISOString(), 'check error', e.message); await raise('watcher', `Watcher error: ${e.message.slice(0, 120)}`); }
    await new Promise(r => setTimeout(r, CHECK_EVERY_MIN * 60000));
  }
})();
