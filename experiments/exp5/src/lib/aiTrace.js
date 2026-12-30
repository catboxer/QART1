// src/lib/aiTrace.js
//
// #ai sessions only. ai-agent.js records every call it makes to the model (what it was asked,
// what it replied, reply time, token counts including hidden-reasoning tokens, the delay it
// chose before a button press, and the call id) in window.__QART_AI_TRACE__. This saves the
// entries that are new since the last save as one document under the session:
// sessions/{id}/ai_trace/{docId}. Called after each block is saved (docId = that block's
// index) and when the session ends (docId = 'end', for the calls after the last block).
//
// ai-agent.js writes entries by absolute index, so the array is never emptied. Instead this
// module keeps one running offset (`consumed`): everything before it is already saved, either
// to this session or to an earlier one in the same page. A new session therefore starts where
// the previous one stopped and never re-saves its entries.

import { saveAiTrace } from './database.js';

let consumed = 0;            // trace entries already saved (to any session in this page)
let queue = Promise.resolve(); // flushes run one at a time, in call order

async function doFlush(runRef, docId) {
  const trace = typeof window !== 'undefined' ? window.__QART_AI_TRACE__ : null;
  if (!runRef || !Array.isArray(trace)) return;
  if (trace.length < consumed) consumed = 0; // trace was replaced (page reload): start over
  const end = trace.length; // snapshot: entries added while the write is in flight wait for the next flush
  if (end <= consumed) return;
  // A failed mirror in ai-agent.js can leave an undefined hole; Firestore rejects those, and
  // one hole would make every later flush fail. Drop holes, but still move past them.
  const entries = trace.slice(consumed, end).filter((e) => e !== undefined && e !== null);
  if (entries.length > 0) await saveAiTrace(runRef, docId, entries);
  consumed = end; // only after a successful write, so a failed save is retried next time
}

export function flushAiTrace(runRef, docId) {
  const run = queue.then(() => doFlush(runRef, docId));
  queue = run.catch(() => {}); // one failed flush must not block the ones after it
  return run; // the caller still sees its own error
}
