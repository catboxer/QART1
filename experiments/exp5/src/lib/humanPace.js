// src/lib/humanPace.js
//
// Draws a pause length from the distribution of real human gaps between blocks (Exp4
// human sessions, see humanPaceGaps.json for the source and file fingerprints). Used by
// the #auto baseline so its blocks are spaced like a human's, not on a fixed timer.
//
// A "gap" is the time between two consecutive blocks' QRNG timestamps, so it includes
// the fetch time itself as well as the time spent on the score and target screens.

import gapTable from './humanPaceGaps.json';

/**
 * One random human-like gap, in milliseconds.
 * afterAudit: true for the gap that spans an audit break (humans take longer there).
 */
export function sampleHumanGapMs({ afterAudit = false } = {}) {
  const q = afterAudit ? gapTable.audit_quantiles_s : gapTable.quantiles_s; // 101 values: 0%..100%
  const u = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; // [0, 1)
  const pos = u * (q.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, q.length - 1);
  const seconds = q[lo] + (q[hi] - q[lo]) * (pos - lo);
  return Math.round(seconds * 1000);
}
