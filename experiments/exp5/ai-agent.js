// experiments/exp3/ai-agent.js
// AI Agent for consciousness experiment
// Maintains persistent model conversation (model set in ai-config.js) throughout session

const puppeteer = require('puppeteer');
const OpenAI = require('openai');
const aiConfig = require('./ai-config.js');
const nodeCrypto = require('crypto');
// 'fixed' | 'human' | 'ai' (see ai-config.js). Saved on each session doc as `pacing`.
const PACING = aiConfig.AI_MODE_PACING || 'fixed';

// 'ai' pacing: once a button is loaded and enabled, the AI is asked. It answers "PRESS IN N MS"
// (0 = now). The press happens when its reply arrives plus the extra delay it named
// (none for "now" or for a reply that names no delay). Longest extra delay: 30000 ms.
const AI_PRESS_PROMPT_TAIL = 'Choose when to press it, in milliseconds from now. Reply in exactly this form: PRESS IN N MS, where N is a number from 0 to 30000.';

function parsePressDelayMs(reply) {
  const m = String(reply).match(/(\d+(?:\.\d+)?)\s*(?:ms|milli)/i);
  return m ? Math.round(Math.min(parseFloat(m[1]), 30000)) : 0;
}

// Applies the AI's chosen delay after its reply and logs both parts (measured on the agent's side).
async function pressAfterAIChoice(label, askedAtMs, reply) {
  const replyMs = Date.now() - askedAtMs;
  const extraMs = parsePressDelayMs(reply);
  const t0 = process.hrtime.bigint();
  if (extraMs > 0) await new Promise(resolve => setTimeout(resolve, extraMs));
  const waitedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`⏱️ AI replied after ${replyMs} ms with "${String(reply).trim().slice(0, 40)}" -> extra delay ${extraMs} ms (waited ${waitedMs.toFixed(1)} ms), pressing "${label}" now`);
  return replyMs + extraMs;
}

// Human pacing: pauses are drawn from real human gaps between blocks (Exp4 human sessions),
// the same table the #auto baseline uses (src/lib/humanPaceGaps.json). A gap is the time
// between two blocks' QRNG timestamps, so it includes the fetch itself.
const HUMAN_PACE = require('./src/lib/humanPaceGaps.json');
const HUMAN_GAPS_S = HUMAN_PACE.quantiles_s; // 0%..100%
const HUMAN_AUDIT_GAPS_S = HUMAN_PACE.audit_quantiles_s;
const FETCH_ALLOWANCE_MS = 700; // part of a gap that is the fetch itself, not waiting
function sampleHumanGapMs(afterAudit = false) {
  const q = afterAudit ? HUMAN_AUDIT_GAPS_S : HUMAN_GAPS_S; // gaps that span an audit break are longer
  const u = nodeCrypto.randomInt(0, 1000000) / 1000000;
  const pos = u * (q.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, q.length - 1);
  return Math.round(1000 * (q[lo] + (q[hi] - q[lo]) * (pos - lo)));
}

// Configuration
const EXPERIMENT_URL = aiConfig.EXPERIMENT_URL;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const AI_SESSIONS = aiConfig.AI_MODE_SESSIONS;

if (!OPENAI_API_KEY) {
  console.error('❌ OPENAI_API_KEY environment variable not set');
  console.error('Get your free API key at: https://platform.openai.com/api-keys');
  process.exit(1);
}

// 30 s per attempt, 2 retries (the library default is 10 min per attempt, which let one stalled call
// hang for ~35 min on 2026-12-23). Normal replies take about 1 s (slowest seen: 5.5 s). A gap longer
// than 30 s in the data therefore means a stalled call, not the AI's choice.
const openai = new OpenAI({ apiKey: OPENAI_API_KEY, timeout: 30000, maxRetries: 2 });

const MODEL = aiConfig.AI_MODEL || 'gpt-6-luna';
const REASONING_EFFORT = aiConfig.AI_REASONING_EFFORT || null; // null = API default
// gpt-6-luna reasons internally and the hidden reasoning counts against max_completion_tokens
// (tested 2026-12-25: caps of 20 and 50 gave EMPTY replies, 100 worked with ~55-70 reasoning tokens).
// The replies themselves stay short; this is only the ceiling, so it is set well above what is needed.
const MIN_COMPLETION_TOKENS = 1000;

// What produced this session, saved on the session doc as `ai_agent_info` (the app reads
// window.__QART_AI__). `returned_models` / `system_fingerprints` are what the API says actually
// answered (an alias like 'gpt-4o-mini' can point to different snapshots over time).
let AGENT_COMMIT = null;
try {
  const { execSync } = require('child_process');
  const opts = { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] };
  AGENT_COMMIT = execSync('git rev-parse --short HEAD', opts).toString().trim();
  if (execSync('git status --porcelain -- ai-agent.js ai-config.js', opts).toString().trim()) AGENT_COMMIT += '+uncommitted';
} catch (e) { /* not a git checkout: leave null */ }
const AI_INFO = {
  requested_model: MODEL,
  returned_models: [],
  system_fingerprints: [],
  request_ids: [], // one x-request-id per model call, so OpenAI can look up a specific call
  temperature: 'api_default', // not set in the calls
  max_completion_tokens: MIN_COMPLETION_TOKENS, // ceiling incl. hidden reasoning
  reasoning_effort: REASONING_EFFORT || 'api_default',
  memory_window_messages: 12, // keep equal to SEND_HISTORY_LENGTH below
  pacing: PACING,
  agent_commit: AGENT_COMMIT,
  node_version: process.version,
  openai_sdk_version: (() => { try { return require('fs').existsSync(require.resolve('openai')) ? JSON.parse(require('fs').readFileSync(require('path').join(require('path').dirname(require.resolve('openai')), 'package.json'), 'utf8')).version : null; } catch (e) { return null; } })(),
};
// Every model call goes through here so its returned model name, fingerprint and request id are kept.
async function createChat(params) {
  const { data, response } = await openai.chat.completions.create(
    REASONING_EFFORT ? { ...params, reasoning_effort: REASONING_EFFORT } : params
  ).withResponse();
  noteModelReply(data, response.headers.get('x-request-id'));
  return data;
}
let aiPage = null; // set once the browser page exists
async function pushAIInfo() {
  if (!aiPage) return;
  try { await aiPage.evaluate((info) => { window.__QART_AI__ = info; }, AI_INFO); } catch (e) { /* page navigating: next reply pushes again */ }
}
// Call after every model reply.
function noteModelReply(resp, requestId) {
  let changed = false;
  if (requestId) { AI_INFO.request_ids.push(requestId); changed = true; }
  if (resp && resp.model && !AI_INFO.returned_models.includes(resp.model)) { AI_INFO.returned_models.push(resp.model); changed = true; }
  if (resp && resp.system_fingerprint && !AI_INFO.system_fingerprints.includes(resp.system_fingerprint)) { AI_INFO.system_fingerprints.push(resp.system_fingerprint); changed = true; }
  if (changed) pushAIInfo();
}

// Standing instructions, sent as the first message of EVERY call (they never drop out of the
// window). Set after the onboarding text is read, and extended once the target is known.
let PINNED_INSTRUCTIONS = null;

// Helper function to call OpenAI with retry logic for rate limits
async function callOpenAIWithRetry(messages, maxTokens, maxRetries = 5) {
  if (PINNED_INSTRUCTIONS) messages = [{ role: 'system', content: PINNED_INSTRUCTIONS }, ...messages];
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const resp = await createChat({
        model: MODEL,
        max_completion_tokens: Math.max(maxTokens, MIN_COMPLETION_TOKENS),
        messages: messages
      });
      return resp;
    } catch (error) {
      // Check if it's a rate limit error
      if (error.status === 429 && attempt < maxRetries) {
        // Extract wait time from error message or use exponential backoff
        const waitMatch = error.message.match(/try again in ([\d.]+)s/);
        const waitTime = waitMatch ? parseFloat(waitMatch[1]) * 1000 : Math.pow(2, attempt) * 1000;

        console.log(`⏳ Rate limit hit. Waiting ${(waitTime / 1000).toFixed(1)}s before retry ${attempt}/${maxRetries}...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      } else {
        // Non-rate-limit error or final attempt - throw it
        throw error;
      }
    }
  }
}

async function runAISession() {
  console.log('🤖 Starting AI Agent Session');
  console.log(`📊 Will run ${AI_SESSIONS} sessions (configured in ai-config.js)`);
  console.log(`📍 Experiment URL: ${EXPERIMENT_URL}`);

  // Launch browser
  const browser = await puppeteer.launch({
    headless: false, // Set to true for unattended runs
    defaultViewport: { width: 1280, height: 720 }
  });

  const page = await browser.newPage();

  // Capture browser console messages (especially Firebase errors)
  page.on('console', msg => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error' || text.includes('Firebase') || text.includes('Firestore') || text.includes('ensureRunDoc') || text.includes('auth/')) {
      console.log(`🌐 BROWSER ${type.toUpperCase()}: ${text}`);
    }
  });

  // Listen for dialog events (alerts, confirms, prompts)
  let qrngErrorCount = 0;
  page.on('dialog', async dialog => {
    const message = dialog.message();
    console.log(`⚠️ DIALOG DETECTED - Type: ${dialog.type()}, Message: ${message}`);

    // Check if it's a QRNG timeout error
    if (message.includes('QRNG') || message.includes('timeout') || message.includes('unavailable')) {
      qrngErrorCount++;
      console.error(`❌ QRNG ERROR #${qrngErrorCount}: ${message}`);

      if (qrngErrorCount >= 3) {
        console.error('❌ FATAL: Multiple QRNG errors detected. The quantum service appears to be down.');
        console.error('❌ Aborting experiment to prevent invalid data collection.');
        await dialog.accept();
        await new Promise(resolve => setTimeout(resolve, 1000));
        await browser.close();
        process.exit(1);
      }
    }

    await dialog.accept(); // Auto-accept to continue
  });

  // Tell the app which pacing this session uses, so it is saved on the session doc.
  console.log(`⏱️ Pacing mode: ${PACING}`);
  await page.evaluateOnNewDocument((p, info) => { window.__QART_PACING__ = p; window.__QART_AI__ = info; }, PACING, AI_INFO);
  aiPage = page;
  await page.goto(EXPERIMENT_URL);

  console.log('✅ Browser launched, navigating to experiment');

  // AI will read instructions from the onboarding screen instead of hardcoded prompt

  // Initialize state tracking
  const conversationHistory = [];
  let target = null;
  // Full history kept in memory so GPT can reflect on the entire arc when answering
  // post-session questions. Per-block calls (ready/pulsing/score) only send the last
  // SEND_HISTORY_LENGTH messages to stay well under the 200k TPM limit.
  const MAX_HISTORY_LENGTH = 600;
  const SEND_HISTORY_LENGTH = 12; // messages sent per call = about the last 2 blocks (a block is ~6 messages); the instructions are pinned separately

  // 'ai' pacing: once a button is loaded and enabled, the AI is told so and the button is pressed
  // the instant its reply arrives (its own response time is the moment of the press). Other pacing
  // modes: returns at once (they have their own timing).
  async function askAIToPress(buttonLabel, situation) {
    if (PACING !== 'ai') return 0;
    const prompt = `${situation} The "${buttonLabel}" button is available now. ${AI_PRESS_PROMPT_TAIL}`;
    const askedAt = Date.now();
    const resp = await callOpenAIWithRetry(
      [...conversationHistory.slice(-SEND_HISTORY_LENGTH), { role: 'user', content: prompt }],
      20
    );
    const reply = resp.choices[0].message.content || '';
    conversationHistory.push({ role: 'user', content: prompt });
    conversationHistory.push({ role: 'assistant', content: reply });
    if (conversationHistory.length > MAX_HISTORY_LENGTH) {
      conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
    }
    return await pressAfterAIChoice(buttonLabel, askedAt, reply);
  }

  // Wait for page to load
  await new Promise(resolve => setTimeout(resolve, 3000));

  // Wait for onboarding screen to load
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Read onboarding instructions and click Continue
  try {
    console.log('📖 Reading onboarding instructions from screen...');

    const onboardingInstructions = await page.evaluate(() => {
      return document.body.innerText;
    });

    // Send instructions to AI to read and understand
    const instructionsPrompt = `You are participating in a consciousness research experiment. Read the instructions on screen and acknowledge that you understand your task.

SCREEN INSTRUCTIONS:
${onboardingInstructions}

Respond with a brief acknowledgment that you understand the critical moment is immediately before and as you click "I'm Ready", while the quantum data is retrieved and your target color fills the screen - that's when to focus all intention.`;

    console.log(`🤖 Sending onboarding instructions to ${MODEL}...`);

    const onboardingResponse = await createChat({
      model: MODEL,
      max_completion_tokens: MIN_COMPLETION_TOKENS,
      messages: [{ role: 'user', content: instructionsPrompt }]
    });

    conversationHistory.push({ role: 'user', content: instructionsPrompt });
    conversationHistory.push({ role: 'assistant', content: onboardingResponse.choices[0].message.content });

    // Trim history
    if (conversationHistory.length > MAX_HISTORY_LENGTH) {
      conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
    }

    console.log('🤖 AI acknowledges instructions:', onboardingResponse.choices[0].message.content);

    PINNED_INSTRUCTIONS = `You are participating in a consciousness research experiment. These are the instructions shown on the screen:\n\n${onboardingInstructions}\n\nThe critical moment is immediately before and as you press "I'm Ready", while the quantum data is retrieved and your target color fills the screen - that is when to focus all your intention.`;

    // Poll for Continue to become enabled using expState.canContinue (avoids DOM starvation)
    console.log('⏳ Waiting for Continue button to become enabled...');
    let initContinueReady = false;
    for (let i = 0; i < 600; i++) { // up to 5 minutes (600 × 500ms)
      await new Promise(resolve => setTimeout(resolve, 500));
      initContinueReady = await page.evaluate(() => {
        if (window.expState && window.expState.phase === 'onboarding') return window.expState.canContinue === true;
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Continue'));
        return btn ? !btn.disabled : false;
      });
      if (initContinueReady) break;
      if (i > 0 && i % 20 === 0) { // log every 10s
        const diag = await page.evaluate(() => ({
          expState: window.expState || null,
          bodyPreview: document.body.innerText.substring(0, 100),
        }));
        console.log(`⏳ Still waiting... t=${(i*0.5).toFixed(0)}s`, JSON.stringify(diag));
      }
    }
    if (!initContinueReady) console.warn('⚠️ Continue button did not become enabled within 5min — attempting click anyway');

    await askAIToPress('Continue', 'You have read the instructions on the screen.');

    const clicked = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const continueBtn = buttons.find(btn => btn.textContent.includes('Continue'));
      if (continueBtn && !continueBtn.disabled) {
        continueBtn.click();
        return true;
      }
      return false;
    });

    if (clicked) {
      console.log('✅ Clicked Continue on onboarding screen\n');
    } else {
      console.warn('⚠️ Could not find enabled Continue button on onboarding screen');
    }
  } catch (e) {
    console.error('❌ Error reading onboarding instructions:', e.message);
  }

  // Wait for rest screen with target and "I'm Ready" button
  try {
    console.log('\n🎯 Waiting for rest screen with target...');

    // Wait for "I'm Ready" button to appear
    await page.waitForSelector('button', { timeout: 10000 });

    // Wait for the target text itself to be on screen (instead of a fixed pause).
    for (let i = 0; i < 40; i++) {
      const hasTarget = await page.evaluate(() => document.body.innerText.toUpperCase().includes('YOUR TARGET'));
      if (hasTarget) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }

    // Read target from the rest screen
    const targetFromScreen = await page.evaluate(() => {
      const bodyText = document.body.innerText.toUpperCase(); // app renders "Your Target:"

      // Look for target color on rest screen
      if (bodyText.includes('🟦') && bodyText.includes('BLUE') && bodyText.includes('YOUR TARGET')) {
        return 'BLUE';
      }
      if (bodyText.includes('🟠') && bodyText.includes('ORANGE') && bodyText.includes('YOUR TARGET')) {
        return 'ORANGE';
      }

      return null;
    });

    if (!targetFromScreen) {
      const debugText = await page.evaluate(() => document.body.innerText.substring(0, 800));
      console.log('❌ Could not detect target. Page text:', debugText);
      throw new Error('Could not detect target color from screen');
    }

    console.log(`✅ Target detected: ${targetFromScreen}`);

    // Store target for later use
    target = targetFromScreen;
    if (PINNED_INSTRUCTIONS) PINNED_INSTRUCTIONS += `\n\nYour target color is ${targetFromScreen}.`;

    // Acknowledge target to AI
    const targetPrompt = `Your target color is ${targetFromScreen}. This is what you need to focus on during the quantum data fetches. Acknowledge your target.`;

    const targetResponse = await createChat({
      model: MODEL,
      max_completion_tokens: MIN_COMPLETION_TOKENS,
      messages: [...conversationHistory, { role: 'user', content: targetPrompt }]
    });

    conversationHistory.push({ role: 'user', content: targetPrompt });
    conversationHistory.push({ role: 'assistant', content: targetResponse.choices[0].message.content });

    console.log(`🤖 AI acknowledges target: ${targetResponse.choices[0].message.content}\n`);

    await new Promise(resolve => setTimeout(resolve, 500));
  } catch (e) {
    console.error('❌ Error detecting target:', e.message);
    await browser.close();
    process.exit(1);
  }

  // Monitor loop - checks for rest periods and fetching phase every 500ms
  console.log('👁️ Starting monitoring loop (checking for rest periods and fetching phase)...');
  let lastBlockProcessed = -1; // Start at -1 so block 0 can be processed
  let notifiedPulsing = false; // Track if we've already told AI about pulsing for current block
  let pulsingStartTime = null; // Track when pulsing started
  let lastAuditProcessed = -1; // Track last audit screen we processed
  let auditSinceLastBlock = false; // an audit break came between the previous block and the next one
  let lastBlockEndedAt = null; // when the previous block's score screen was first seen (null before block 1)
  // Normal fetch is ~1-2 s, but the app retries a failed fetch up to 3 times with backoff
  // (fetchQRNGBits: 1 s then 2 s, each attempt up to ~6 s). Give it time to finish that
  // before aborting; a 5 s limit killed a session at block 47 while the app was still retrying.
  const PULSING_TIMEOUT_MS = 45000;

  let donePhaseHandled = false; // Prevent double-handling the post-session questionnaire
  let surveyAttempts = 0; // failed submit attempts for the current questionnaire
  let lastActivityTime = Date.now(); // Track time of last meaningful activity
  let lastLoggedIdleWarning = 0; // Prevent spam of idle warnings

  // Only one monitor tick may run at a time. A tick can sleep for many seconds (human-paced
  // gaps, GPT calls, waiting for the audit Continue button); without this guard, new ticks
  // every 500 ms re-entered the same screen: duplicate GPT calls, several random gap draws
  // (the shortest one wins, so pacing came out too fast) and repeated clicks.
  let monitorTickRunning = false;
  let consecutiveMonitorErrors = 0;
  let sessionsStarted = 1; // the first session starts without a 'new session' event

  const monitorInterval = setInterval(async () => {
    if (monitorTickRunning) return;
    monitorTickRunning = true;
    try {
      // Check screen state
      const screenState = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const readyButton = buttons.find(btn => btn.textContent.includes("I'm Ready"));
        const continueButton = buttons.find(btn => btn.textContent.includes('Continue'));

        // Check if we're on fetching phase (pulsing screen with "Fetching quantum data" text)
        const isFetching = document.body.innerText.includes('Fetching quantum data');

        return {
          isReadyScreen: !!readyButton,
          isResultsScreen: !!continueButton && !readyButton,
          isFetching: isFetching,
          expState: window.expState,
          bodyPreview: document.body.innerText.substring(0, 200)
        };
      });

      consecutiveMonitorErrors = 0; // the page answered, so it is not lost

      // Track activity for idle detection
      const now = Date.now();
      const timeSinceActivity = now - lastActivityTime;
      const IDLE_WARNING_THRESHOLD = 60000; // 60 seconds

      if (timeSinceActivity > IDLE_WARNING_THRESHOLD && (now - lastLoggedIdleWarning) > 30000) {
        console.warn(`⏱️ WARNING: No activity for ${Math.round(timeSinceActivity / 1000)}s. Current screen: ${screenState.bodyPreview.substring(0, 100)}`);
        lastLoggedIdleWarning = now;
      }

      // Debug logging every 1 second
      if (Date.now() % 1000 < 500) {
        console.log('🔍 Screen state:', {
          isReadyScreen: screenState.isReadyScreen,
          isResultsScreen: screenState.isResultsScreen,
          isFetching: screenState.isFetching,
          hasExpState: !!screenState.expState,
          blockIdx: screenState.expState?.blockIdx,
          bodyPreview: screenState.bodyPreview
        });
      }

      // Handle "I'm Ready" screen (before fetching quantum data)
      if (screenState.isReadyScreen && screenState.expState) {
        const currentBlock = screenState.expState.blockIdx;

        // Detect new session starting (blockIdx went backwards)
        if (currentBlock < lastBlockProcessed && currentBlock <= 1) {
          console.log(`🔄 New session detected (blockIdx: ${currentBlock}, was: ${lastBlockProcessed}), resetting tracking...`);
          sessionsStarted += 1;
          console.log(`📊 Session ${sessionsStarted} of ${AI_SESSIONS} (agent's own count)`);
          if (sessionsStarted > AI_SESSIONS) {
            // The app should have shown its completion screen after AI_SESSIONS sessions.
            // Stop here so no extra, incomplete session is written to the database.
            console.error(`❌ The app started session ${sessionsStarted}, but only ${AI_SESSIONS} were configured.`);
            console.error('❌ Closing the browser. Check the app console for its session count / target log lines.');
            clearInterval(monitorInterval);
            await browser.close();
            process.exit(1);
          }
          lastBlockProcessed = -1;
          lastAuditProcessed = -1;
          lastBlockEndedAt = null;
          auditSinceLastBlock = false;
          donePhaseHandled = false;
          // Reset conversation history so each session's post-questions reflect only
          // that session's experience — mirrors a human's session-scoped recall.
          conversationHistory.length = 0;
          console.log('🔄 Conversation history cleared for new session');
        }

        if (currentBlock >= lastBlockProcessed) {
          console.log(`\n🎯 Ready screen detected for block ${currentBlock}`);

          // Tell AI about the upcoming fetch
          const readyPrompt = PACING === 'ai'
            ? `Block ${currentBlock}. Focus intention on ${target}. The "I'm Ready" button is available now. ${AI_PRESS_PROMPT_TAIL}`
            : `Block ${currentBlock}. Focus intention on ${target}. Ready?`;

          console.log('🤖 Prompting AI before quantum fetch...');

          const readyAskedAt = Date.now();
          const readyResponse = await callOpenAIWithRetry(
            [...conversationHistory.slice(-SEND_HISTORY_LENGTH), { role: 'user', content: readyPrompt }],
            PACING === 'ai' ? 20 : 30
          );

          conversationHistory.push({ role: 'user', content: readyPrompt });
          conversationHistory.push({ role: 'assistant', content: readyResponse.choices[0].message.content });

          // Trim history
          if (conversationHistory.length > MAX_HISTORY_LENGTH) {
            conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
          }

          console.log(`🤖 AI response: ${readyResponse.choices[0].message.content}\n`);

          // Click "I'm Ready" after a human-like gap since the previous block ended.
          // If the GPT calls and clicks already took longer than the drawn gap, no extra wait.
          if (PACING === 'ai') {
            // The press is the AI's reply time plus any extra delay it chose ("PRESS IN N MS").
            await pressAfterAIChoice("I'm Ready", readyAskedAt, readyResponse.choices[0].message.content || '');
          } else if (PACING === 'human') {
            if (lastBlockEndedAt !== null) {
              const gapMs = sampleHumanGapMs(auditSinceLastBlock) - FETCH_ALLOWANCE_MS;
              const waitMs = lastBlockEndedAt + gapMs - Date.now();
              if (waitMs > 0) await new Promise(resolve => setTimeout(resolve, waitMs));
            }
          } else {
            await new Promise(resolve => setTimeout(resolve, 1000)); // original fixed pause
          }

          const clicked = await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const readyButton = buttons.find(btn => btn.textContent.includes("I'm Ready"));
            if (readyButton) {
              readyButton.click();
              return true;
            }
            return false;
          });

          if (clicked) {
            console.log('✅ Clicked "I\'m Ready" button - quantum fetch starting...\n');
            notifiedPulsing = false; // Reset for next pulsing detection
            lastActivityTime = Date.now(); // Update activity time
          }
        }
      }

      // Detect fetching/pulsing screen
      if (screenState.isFetching) {
        // Start tracking pulsing time
        if (!pulsingStartTime) {
          pulsingStartTime = Date.now();
          console.log('🌊 Pulsing screen detected!');
        }

        // Check if pulsing has been going too long
        const pulsingDuration = Date.now() - pulsingStartTime;
        if (pulsingDuration > PULSING_TIMEOUT_MS) {
          console.error(`❌ Pulsing screen stuck for ${pulsingDuration}ms (timeout: ${PULSING_TIMEOUT_MS}ms)`);
          console.error('❌ Quantum fetch appears to be failing - aborting session');
          clearInterval(monitorInterval);
          await browser.close();
          process.exit(1);
        }

        // Notify AI about pulsing (only once)
        if (!notifiedPulsing) {
          const pulsingPrompt = `Fetching quantum data NOW. Your target color ${target} fills the screen. Focus.`;

          console.log('🤖 Notifying AI about pulsing...');

          const pulsingResponse = await callOpenAIWithRetry(
            [...conversationHistory.slice(-SEND_HISTORY_LENGTH), { role: 'user', content: pulsingPrompt }],
            20
          );

          conversationHistory.push({ role: 'user', content: pulsingPrompt });
          conversationHistory.push({ role: 'assistant', content: pulsingResponse.choices[0].message.content });

          // Trim history
          if (conversationHistory.length > MAX_HISTORY_LENGTH) {
            conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
          }

          console.log(`🤖 AI focusing: ${pulsingResponse.choices[0].message.content}\n`);

          notifiedPulsing = true;
        }
      } else {
        // Reset pulsing tracking when not on pulsing screen
        if (pulsingStartTime) {
          console.log(`✅ Pulsing ended after ${Date.now() - pulsingStartTime}ms`);
          pulsingStartTime = null;
          notifiedPulsing = false;
          lastActivityTime = Date.now(); // Update activity time
        }
      }

      // Handle score screen (after quantum fetch + scoring complete)
      // expState.phase === 'score' is the reliable gate; expState.blockIdx is 1-indexed (completedBlockNum)
      if (screenState.expState?.phase === 'score') {
        const currentBlockIdx = screenState.expState.blockIdx; // 1-indexed

        if (currentBlockIdx > lastBlockProcessed) {
          lastBlockProcessed = currentBlockIdx;
          lastBlockEndedAt = Date.now();
          auditSinceLastBlock = false;

          // Use expState fields directly — score screen populates these explicitly
          const score = screenState.expState.score ?? '?';
          const hits = screenState.expState.hits ?? '?';
          const trials = screenState.expState.trials ?? '?';
          const totalBlocks = screenState.expState.totalBlocks ?? 80;

          // Prompt AI to confirm target and focus
          console.log(`\n📊 Block ${currentBlockIdx}/${totalBlocks} complete — score: ${score}%, hits: ${hits}/${trials}`);

          // Same information the human's score screen shows: this block's score and the running totals.
          const totalHits = screenState.expState.totalHits ?? '?';
          const totalTrials = screenState.expState.totalTrials ?? '?';
          const restPrompt = `Block ${currentBlockIdx} of ${totalBlocks}. Your Score: ${score}% (${hits}/${trials} HITs). Totals so far: ${totalHits} hits/${totalTrials} trials. Target: ${target}.`;

          const restResponse = await callOpenAIWithRetry(
            [...conversationHistory.slice(-SEND_HISTORY_LENGTH), { role: 'user', content: restPrompt }],
            30
          );

          conversationHistory.push({ role: 'user', content: restPrompt });
          conversationHistory.push({ role: 'assistant', content: restResponse.choices[0].message.content });

          // Trim history
          if (conversationHistory.length > MAX_HISTORY_LENGTH) {
            conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
          }

          console.log(`🤖 AI response: ${restResponse.choices[0].message.content}\n`);

          if (PACING === 'fixed') await new Promise(resolve => setTimeout(resolve, 1000)); // original fixed pause
          await askAIToPress('Continue', `You have seen your score for block ${currentBlockIdx}.`);
        } else {
          // Same block still showing — click failed or transition stalled (e.g. audit screen).
          // Retry the click without calling OpenAI again.
          console.log(`🔄 Score screen retry for block ${currentBlockIdx} — re-clicking Continue`);
        }

        // Always click Continue when on score phase (idempotent — safe to retry)
        const clicked = await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const continueButton = buttons.find(btn => btn.textContent.includes('Continue'));
          if (continueButton) {
            continueButton.click();
            return true;
          }
          return false;
        });

        if (clicked) {
          console.log('✅ Clicked Continue button\n');
          lastActivityTime = Date.now();
          if (PACING === 'fixed') await new Promise(resolve => setTimeout(resolve, 1000)); // original fixed pause
        }
      }

      // Handle post-session questionnaire (done phase)
      // expState.phase === 'done' is set by the React render; AI-mode shows the form for the agent to fill
      if (screenState.expState?.phase === 'done' && !donePhaseHandled) {
        donePhaseHandled = true;
        console.log(`\n📝 Post-session questionnaire detected — asking ${MODEL} for answers...`);
        lastActivityTime = Date.now();

        const donePrompt = `The session is complete. Target was ${target}.

Please answer these post-session questions based on your experience during this session. Respond with ONLY a valid JSON object (no prose, no markdown):

{
  "subjectiveSuccess": <integer 0-10, how connected/resonant you felt with the target>,
  "focusLevel": <integer 0-10, how focused you were>,
  "focusStyle": <one of: "active_push", "passive_allow", "meditative", "flow_autopilot", "prefer_not_to_answer">,
  "auditoryEnvironment": "silence",
  "focusTarget": <during this session, where was your primary focus? one of: "target_color" (primarily on my target color), "high_score" (primarily on achieving a high score), "both" (equally on both), "neither" (didn't focus strongly on either), "prefer_not_to_answer">,
  "finalThoughts": <string, optional — any notable sensations or observations, empty string if none>
}`;

        let answersFromModel = false;
        let answers = {
          subjectiveSuccess: 5,
          focusLevel: 5,
          focusStyle: 'meditative',
          auditoryEnvironment: 'silence',
          focusTarget: 'prefer_not_to_answer',
          finalThoughts: '',
        };

        try {
          const doneResponse = await callOpenAIWithRetry(
            [...conversationHistory, { role: 'user', content: donePrompt }],
            200
          );
          const responseText = doneResponse.choices[0].message.content;
          console.log(`🤖 ${MODEL} post-session answers:\n${responseText}\n`);

          conversationHistory.push({ role: 'user', content: donePrompt });
          conversationHistory.push({ role: 'assistant', content: responseText });
          if (conversationHistory.length > MAX_HISTORY_LENGTH) {
            conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_LENGTH);
          }

          const jsonMatch = responseText.match(/\{[\s\S]*\}/);
          answers = { ...answers, ...JSON.parse(jsonMatch ? jsonMatch[0] : responseText) };
          answersFromModel = true;
        } catch (e) {
          console.error('❌ Failed to get/parse GPT answers:', e.message);
        }

        // Never submit made-up default answers as if the model had given them: skip the form.
        // The session itself is already saved and marked completed (that happens at the results
        // phase), so the doc simply has no post_survey. The app cannot go on to another session
        // without the form being submitted, so this ends the run.
        if (!answersFromModel) {
          console.error('⚠️ SKIPPED the post-session questionnaire: the model gave no usable answers. The session doc will have no post_survey.');
          if (aiConfig.AI_EXIT_WHEN_DONE) {
            await new Promise(resolve => setTimeout(resolve, 3000)); // let background writes finish
            await browser.close();
            process.exit(0);
          }
          return;
        }

        console.log('📝 Filling post-survey form:', answers);
        await new Promise(resolve => setTimeout(resolve, 800));

        // Fill sliders using React's native input setter (triggers onChange → setTouched).
        // The form only counts a slider once its value CHANGES, and sliders start at 5, so
        // move to a different value first, then to the answer.
        const setSlider = (id, value) => page.evaluate((id, value) => {
          const el = document.getElementById(id);
          if (!el) return;
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, value);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, id, value);
        for (const id of ['subjectiveSuccess', 'focusLevel']) {
          const target = Number(answers[id]);
          await setSlider(id, target === 0 ? '1' : '0');
          await new Promise(resolve => setTimeout(resolve, 200));
          await setSlider(id, String(target));
          await new Promise(resolve => setTimeout(resolve, 200));
        }

        await new Promise(resolve => setTimeout(resolve, 400));

        // Click radio buttons
        await page.evaluate((focusStyle, auditoryEnv, focusTarget) => {
          [
            ['focusStyle', focusStyle],
            ['auditoryEnvironment', auditoryEnv],
            ['focusTarget', focusTarget],
          ].forEach(([name, val]) => {
            const radio = document.querySelector(`input[type="radio"][name="${name}"][value="${val}"]`);
            if (radio) radio.click();
          });
        }, answers.focusStyle, answers.auditoryEnvironment, answers.focusTarget);

        await new Promise(resolve => setTimeout(resolve, 400));

        // Fill textarea if non-empty
        if (answers.finalThoughts) {
          await page.evaluate((val) => {
            const ta = document.getElementById('finalThoughts');
            if (!ta) return;
            const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
            setter.call(ta, val);
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            ta.dispatchEvent(new Event('change', { bubbles: true }));
          }, answers.finalThoughts);
          await new Promise(resolve => setTimeout(resolve, 400));
        }

        // Click the submit button
        await new Promise(resolve => setTimeout(resolve, 800));
        const submitted = await page.evaluate(() => {
          const btn = document.querySelector('button[type="submit"]');
          if (btn) { btn.click(); return true; }
          return false;
        });

        // A click is not a submit: validation can block it. Confirm the form actually went away.
        await new Promise(resolve => setTimeout(resolve, 5000));
        const blocked = await page.evaluate(() => {
          if (!document.getElementById('subjectiveSuccess')) return null; // form gone
          return Array.from(document.querySelectorAll('[aria-invalid="true"]'))
            .map(el => el.name || el.id);
        });

        if (submitted && blocked === null) {
          console.log('✅ Submitted post-session questionnaire\n');
          surveyAttempts = 0;
          lastActivityTime = Date.now();
        } else if (++surveyAttempts < 3) {
          console.warn(`⚠️ Post-survey not accepted (attempt ${surveyAttempts}); invalid: ${JSON.stringify(blocked)} — will retry`);
          donePhaseHandled = false; // allow retry
        } else {
          console.error(`❌ Post-survey failed ${surveyAttempts} times; invalid: ${JSON.stringify(blocked)} — aborting`);
          clearInterval(monitorInterval);
          await browser.close();
          process.exit(1);
        }
      }

      // Check for onboarding/instructions screen (between sessions or at start)
      const isOnboardingScreen = await page.evaluate(() => {
        // The app marks this screen itself. The text check below wrongly rejected it, because
        // the onboarding text says "Your target color for this session is ..." and the
        // check treated any "YOUR TARGET" as the rest screen, so session 2 never got past it.
        if (window.expState && window.expState.phase === 'onboarding') return true;
        const bodyText = document.body.innerText;
        const hasButton = Array.from(document.querySelectorAll('button')).some(btn => btn.textContent.includes('Continue'));
        return (bodyText.includes('Instructions') || bodyText.includes('Your task') ||
                bodyText.includes('Critical moment') || bodyText.includes('critical moment') ||
                bodyText.includes('What to Expect')) &&
               hasButton && !bodyText.toUpperCase().includes('YOUR TARGET');
      });

      if (isOnboardingScreen) {
        console.log('📖 Onboarding screen detected in monitor loop - waiting for Continue to be enabled...');

        // Poll window.expState.canContinue (set by React) instead of DOM querying
        // to avoid starving the Firestore addDoc Promise with rapid page.evaluate calls
        let continueReady = false;
        for (let i = 0; i < 600; i++) { // up to 5 minutes (600 × 500ms)
          await new Promise(resolve => setTimeout(resolve, 500));
          continueReady = await page.evaluate(() => {
            // Check both expState flag and DOM button state
            if (window.expState && window.expState.phase === 'onboarding') {
              return window.expState.canContinue === true;
            }
            const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Continue'));
            return btn ? !btn.disabled : false;
          });
          if (continueReady) break;
          if (i > 0 && i % 20 === 0) { // log every 10s
            const diag = await page.evaluate(() => ({
              expState: window.expState || null,
              bodyPreview: document.body.innerText.substring(0, 100),
            }));
            console.log(`⏳ Still waiting for onboarding... t=${(i*0.5).toFixed(0)}s`, JSON.stringify(diag));
          }
        }
        if (!continueReady) {
          const diag = await page.evaluate(() => ({
            expState: window.expState || null,
            bodyPreview: document.body.innerText.substring(0, 200),
          }));
          console.warn('⚠️ Continue button did not become enabled within 5min — diagnostics:', JSON.stringify(diag));
        }

        await askAIToPress('Continue', 'A new session is starting and you have read the instructions on the screen.');

        const clicked = await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const continueBtn = buttons.find(btn => btn.textContent.includes('Continue'));
          if (continueBtn && !continueBtn.disabled) {
            continueBtn.click();
            return true;
          }
          return false;
        });

        if (clicked) {
          console.log('✅ Clicked Continue on onboarding screen\n');
        }
      }

      // Check for audit screen specifically (takes priority over regular results)
      const auditScreenData = await page.evaluate(() => {
        const bodyText = document.body.innerText;
        const isAudit = bodyText.includes('Rest & Recovery');
        const blockIdx = window.expState?.blockIdx;
        return { isAudit, blockIdx };
      });

      if (auditScreenData.isAudit && auditScreenData.blockIdx !== null && auditScreenData.blockIdx > lastAuditProcessed) {
        console.log(`🔬 Audit/recovery screen detected for block ${auditScreenData.blockIdx} - clicking Continue...`);
        lastAuditProcessed = auditScreenData.blockIdx;

        // Click Continue as soon as it is enabled (no fixed pause). When the app gates the button
        // (C.AI_MODE_WAIT_FOR_AUDIT), it stays disabled until the audit bits are saved.
        let auditReady = false;
        const auditWaitStart = Date.now();
        while (!auditReady && Date.now() - auditWaitStart < 120000) {
          auditReady = await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            return buttons.some(btn => btn.textContent.includes('Continue') && !btn.disabled);
          });
          if (!auditReady) await new Promise(resolve => setTimeout(resolve, 500));
        }

        let clicked = false;
        if (auditReady) {
          await askAIToPress('Continue', 'You are on the rest-and-recovery screen and it has finished loading.');
          clicked = await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const continueButton = buttons.find(
              btn => btn.textContent.includes('Continue') && !btn.disabled,
            );
            if (continueButton) {
              continueButton.click();
              return true;
            }
            return false;
          });
        }

        if (clicked) {
          auditSinceLastBlock = true;
          console.log('✅ Clicked Continue on audit screen\n');
        } else {
          console.warn('⚠️ Audit Continue button did not become enabled within 2 min');
        }
      }

      // Check for any "Continue" buttons on results/summary screens to loop to next session
      const hasContinueOnResults = await page.evaluate(() => {
        const bodyText = document.body.innerText;
        const buttons = Array.from(document.querySelectorAll('button'));
        const continueButton = buttons.find(btn =>
          btn.textContent.includes('Continue') ||
          btn.textContent.includes('Next') ||
          btn.textContent.includes('View Results')
        );

        // Check if we're on results/summary screen (not audit - that's handled above)
        const isResultsScreen = bodyText.includes('Session Results') ||
                               bodyText.includes('Performance Summary') ||
                               bodyText.includes('View your complete');

        return { hasButton: !!continueButton, isResultsScreen };
      });

      if (hasContinueOnResults.hasButton && hasContinueOnResults.isResultsScreen) {
        console.log('📊 Results screen detected - clicking Continue to proceed...');
        await askAIToPress('Continue', 'You have reached the results screen.');

        await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const continueButton = buttons.find(btn =>
            btn.textContent.includes('Continue') ||
            btn.textContent.includes('Next') ||
            btn.textContent.includes('View Results')
          );
          if (continueButton) {
            continueButton.click();
          }
        });

        console.log('✅ Clicked Continue on results screen\n');
      }

      // Check if ALL sessions are complete
      const completionCheck = await page.evaluate((expectedSessions) => {
        const bodyText = document.body.innerText;
        const isCompletionScreen = bodyText.includes('AI-Mode Complete') ||
               bodyText.includes('AI Agent Sessions Complete') ||
               bodyText.includes('All sessions complete') ||
               bodyText.includes(`All ${expectedSessions} sessions complete`) ||
               (bodyText.includes('🤖 AI Agent Mode') && bodyText.includes('Sessions:') && bodyText.includes(`/ ${expectedSessions}`));

        // Try to extract session info from completion screen
        const sessionsMatch = bodyText.match(/Successfully completed (\d+) AI agent sessions/);
        const completedSessions = sessionsMatch ? parseInt(sessionsMatch[1]) : null;

        return {
          isCompletionScreen,
          completedSessions,
          bodyPreview: bodyText.substring(0, 300)
        };
      }, AI_SESSIONS);

      if (completionCheck.isCompletionScreen) {
        clearInterval(monitorInterval);
        console.log('🎉 Completion screen detected!');
        console.log(`📊 Sessions completed according to screen: ${completionCheck.completedSessions ?? 'unknown'}`);

        // Verify sessions were actually completed (not just created and failed)
        if (completionCheck.completedSessions !== null && completionCheck.completedSessions < AI_SESSIONS) {
          console.warn(`⚠️ WARNING: Only ${completionCheck.completedSessions}/${AI_SESSIONS} sessions completed!`);
          console.warn('⚠️ Some sessions may have failed due to QRNG timeouts or errors.');
        }

        // (The end-of-run "did you do anything beyond focusing?" question was removed: the answer
        // was the same every time and was only printed to the terminal, never saved.)

        if (aiConfig.AI_EXIT_WHEN_DONE) {
          // Not pacing: the app saves the final session fields in the background, so give those
          // writes a moment to reach the database before the browser is closed.
          await new Promise(resolve => setTimeout(resolve, 3000));
          console.log('✅ All sessions complete. Closing browser and exiting.');
          await browser.close();
          process.exit(0);
        }

        console.log('✅ All sessions complete. Browser left open for console inspection.');
        console.log('📊 Check browser console for QRNG consumption logs.');
        console.log('🛑 Press Ctrl+C to close browser and exit.');

        // Keep Node.js process alive without making more AI calls
        // The SIGINT handler (Ctrl+C) will close the browser and exit
        await new Promise(() => {}); // Never resolves - keeps process alive indefinitely
      }

    } catch (error) {
      consecutiveMonitorErrors += 1;
      if (consecutiveMonitorErrors === 1 || consecutiveMonitorErrors === 20) {
        console.error('❌ Error in monitor loop:', error.message);
      }
      if (/detached Frame|Target closed|Session closed|Execution context was destroyed/i.test(error.message) &&
          (consecutiveMonitorErrors === 1 || consecutiveMonitorErrors === 20)) {
        // Diagnostics: what does the browser look like right now?
        try {
          const pages = await browser.pages();
          console.error(`🔎 Diagnostics: page.isClosed()=${page.isClosed()}, open tabs=${pages.length}`);
          for (const [i, pg] of pages.entries()) {
            console.error(`🔎   tab ${i}: ${pg === page ? '(agent page) ' : ''}${pg.url()}`);
          }
        } catch (diagErr) {
          console.error('🔎 Diagnostics failed:', diagErr.message);
        }
      }
      if (consecutiveMonitorErrors >= 40) {
        // ~20 s of errors in a row: the page handle is stale and will not recover.
        console.error('❌ 40 monitor errors in a row (about 20 s): the browser page is lost. Closing so this does not loop forever.');
        clearInterval(monitorInterval);
        try { await browser.close(); } catch (e) { /* already gone */ }
        process.exit(1);
      }
    } finally {
      monitorTickRunning = false;
    }
  }, 500); // Check every 500ms to catch pulsing screen quickly

  // Handle cleanup on exit
  process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down...');
    clearInterval(monitorInterval);
    await browser.close();
    process.exit(0);
  });
}

// Run the session
runAISession().catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});
