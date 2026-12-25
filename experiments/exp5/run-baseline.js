// experiments/exp5/run-baseline.js
// Runs exp5 baseline ("auto-mode", #auto) sessions in a real, visible Chromium window against the
// dev server, so the run goes through the same client code path a human session does. #auto skips
// consent/questionnaires and advances itself (see src/MainApp.jsx), so this script clicks nothing:
// it opens the page, logs what the app logs, and closes the browser after SESSIONS_PER_RUN sessions.
// Adapted from experiments/exp4/run-baseline.js.
//
// One launch = one session in a fresh browser = one new anonymous participant (own participant_id).
// Run run-baseline-loop.sh N for N sessions. With SESSIONS_PER_RUN > 1 the sessions share one browser,
// and so one participant (session_number 1, 2, 3, ...). Keep SESSIONS_PER_RUN equal to
// AUTO_MODE_SESSIONS in src/config.js (1 by default).
//
// Usage (repo root, dev server up):  node experiments/exp5/run-baseline.js        (one session)
//   caffeinate -di bash experiments/exp5/run-baseline-loop.sh 3                     (three, one window each)
// Use `caffeinate -di` in front so the Mac cannot sleep during the run.

const puppeteer = require('puppeteer');

const EXPERIMENT_URL = (process.env.EXPERIMENT_BASE_URL || 'http://localhost:8888') + '/exp5/#auto';
const SESSIONS_PER_RUN = parseInt(process.env.SESSIONS_PER_RUN, 10) || 1;
// Ceiling for the WHOLE run (all sessions): 80 blocks x human pacing + fetches, with margin.
const RUN_TIMEOUT_MS = parseInt(process.env.RUN_TIMEOUT_MS, 10) || 90 * 60 * 1000;
// After the app says the last session finished, give its background writes time to reach Firestore.
const FLUSH_MS = 5000;

(async () => {
  console.log(`🧪 exp5 baseline run: ${SESSIONS_PER_RUN} session(s) at ${EXPERIMENT_URL}`);
  const browser = await puppeteer.launch({ headless: false, defaultViewport: { width: 1280, height: 720 } });
  const page = await browser.newPage();
  let finished = false;
  let intentionalClose = false;
  let disconnected = false;
  browser.on('disconnected', () => { disconnected = true; if (!intentionalClose) console.error('❌ Browser disconnected/crashed unexpectedly.'); });

  page.on('dialog', async (d) => { console.log(`⚠️ DIALOG ${d.type()}: ${d.message()}`); await d.accept(); });
  page.on('pageerror', (e) => console.error('❌ Page error:', e.message));

  const done = new Promise((resolve) => {
    page.on('console', (msg) => {
      const t = msg.text();
      if (t.includes('[auto/ai] session finished')) console.log(`[page ${new Date().toISOString()}] ${t}`);
      else if (/error|failed/i.test(t)) console.log(`[page ${new Date().toISOString()}] ${t.slice(0, 200)}`);
      if (/session finished: count \d+ -> \d+, target \d+, complete/.test(t)) resolve('done');
    });
  });
  const poll = setInterval(async () => {
    try { console.log(`[screen ${new Date().toISOString()}] ${JSON.stringify((await page.evaluate(() => document.body.innerText)).slice(0, 80))}`); }
    catch (e) { console.log(`[screen] (cannot read page: ${e.message})`); }
  }, 60000);
  const timeout = new Promise((r) => setTimeout(() => r('timeout'), RUN_TIMEOUT_MS));
  const lost = new Promise((r) => { const c = setInterval(() => { if (disconnected) { clearInterval(c); r('disconnected'); } }, 1000); });

  page.goto(EXPERIMENT_URL).then(() => console.log('✅ Page opened')).catch((e) => { console.error('❌ Navigation failed:', e.message); process.exit(1); });

  const outcome = await Promise.race([done, timeout, lost]);
  clearInterval(poll);
  if (outcome !== 'done') { console.error(`❌ Run ended early: ${outcome}`); intentionalClose = true; await browser.close().catch(() => {}); process.exit(1); }
  await new Promise((r) => setTimeout(r, FLUSH_MS));
  intentionalClose = true;
  await browser.close().catch(() => {});
  console.log('✅ Baseline run complete. Browser closed.');
  process.exit(0);
})().catch((e) => { console.error('❌ Fatal:', e); process.exit(1); });
