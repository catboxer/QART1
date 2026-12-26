import { useState, useRef } from 'react';

/**
 * Owns the per-session trial data: block index, running totals, the per-block history
 * arrays, and the refs that collect QRNG provider and raw bits.
 *
 * It exists so `useTrialRunner` (which writes this data) and `useSessionPersistence` (which
 * saves it) can each take ONE `trial` object instead of a dozen values and setters. MainApp
 * destructures the same names it always used, so nothing else changes.
 */
export function useTrialData() {
  const [blockIdx, setblockIdx] = useState(-1);
  const [lastBlock, setLastBlock] = useState(null);
  const [totals, setTotals] = useState({ k: 0, n: 0 });
  const [totalGhostHits, setTotalGhostHits] = useState(0);

  // Hurst delta tracking across blocks
  const [deltaHurstHistory, setDeltaHurstHistory] = useState([]);
  const [hurstSubjectHistory, setHurstSubjectHistory] = useState([]);
  const [hurstDemonHistory, setHurstDemonHistory] = useState([]);
  const [subjectBitsHistory, setSubjectBitsHistory] = useState([]);
  const [demonBitsHistory, setDemonBitsHistory] = useState([]);

  const fetchTriggeredAtRef = useRef(null); // when fetching was triggered (button press or auto-timer)
  const qrngProviderRef = useRef(null); // QRNG provider across blocks ('mixed' if it changes)
  const qrngProviderSeqRef = useRef([]); // per-block provider labels, for RLE encoding at session end
  const allRawBitsRef = useRef([]); // full 301-bit calls per block (assignment + both halves)

  return {
    blockIdx, setblockIdx,
    lastBlock, setLastBlock,
    totals, setTotals,
    totalGhostHits, setTotalGhostHits,
    deltaHurstHistory, setDeltaHurstHistory,
    hurstSubjectHistory, setHurstSubjectHistory,
    hurstDemonHistory, setHurstDemonHistory,
    subjectBitsHistory, setSubjectBitsHistory,
    demonBitsHistory, setDemonBitsHistory,
    fetchTriggeredAtRef, qrngProviderRef, qrngProviderSeqRef, allRawBitsRef,
  };
}
