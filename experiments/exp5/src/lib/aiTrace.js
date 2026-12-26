// src/lib/aiTrace.js
//
// #ai sessions only. ai-agent.js records every call it makes to the model (what it was asked,
// what it replied, reply time, token counts including hidden-reasoning tokens, the delay it
// chose before a button press, and the call id) in window.__QART_AI_TRACE__. This saves the
// entries that are new since the last save as one document under the session:
// sessions/{id}/ai_trace/{docId}. Called after each block is saved (docId = that block's
// index) and when the session ends (docId = 'end', for the calls after the last block).

import { saveAiTrace } from './database.js';

const savedCountByRun = new Map(); // session id -> how many trace entries are already saved

export async function flushAiTrace(runRef, docId) {
  const trace = typeof window !== 'undefined' ? window.__QART_AI_TRACE__ : null;
  if (!runRef || !Array.isArray(trace)) return;
  const already = savedCountByRun.get(runRef.id) || 0;
  if (trace.length <= already) return;
  const fresh = trace.slice(already);
  await saveAiTrace(runRef, docId, fresh);
  savedCountByRun.set(runRef.id, trace.length);
}
