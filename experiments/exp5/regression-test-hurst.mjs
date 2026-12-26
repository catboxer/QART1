#!/usr/bin/env node
// Regression test: verify exp5 hurstApprox + splitBlockBits match frozen Exp4 data.
// Usage: node regression-test-hurst.mjs [path/to/Frozen_Blocks.csv]

import { readFileSync, cpSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

// Imports the REAL src/stats and src/lib code, so this test can't drift from the app.
// src/ is plain browser-style ES modules (no "type": "module"), which Node would treat as
// CommonJS, so copy the two folders to a temp dir marked as ESM and import from there.
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'exp5-regression-'));
cpSync(join(here, 'src', 'stats.js'), join(tmp, 'stats.js'));
cpSync(join(here, 'src', 'lib'), join(tmp, 'lib'), { recursive: true });
writeFileSync(join(tmp, 'package.json'), '{"type":"module"}');
const { hurstApprox, cumulativeRange } = await import(pathToFileURL(join(tmp, 'stats.js')));
const { splitBlockBits } = await import(pathToFileURL(join(tmp, 'lib', 'trialBlock.js')));

// ---- CSV parsing ----
const CSV_PATH = process.argv[2] || join(here, '../exp4/notebooks/Frozen_Blocks_2026-02-10_195735.csv');
const TOLERANCE = 1e-12;
const MAX_ROWS = 99999;

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i+1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      result.push(current); current = '';
    } else {
      current += c;
    }
  }
  result.push(current);
  return result;
}

function parseCSV(text) {
  const lines = text.split('\n').filter(l => l.trim());
  const headers = parseCSVLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length && rows.length < MAX_ROWS; i++) {
    const vals = parseCSVLine(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => obj[h] = vals[idx] || '');
    rows.push(obj);
  }
  return rows;
}

function parsePyDict(s) {
  if (!s || s === '') return null;
  let j = s
    .replace(/'/g, '"')
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null');
  try { return JSON.parse(j); } catch { return null; }
}

// ---- Main ----
const csv = readFileSync(CSV_PATH, 'utf8');
const rows = parseCSV(csv);
console.log(`Loaded ${rows.length} blocks from frozen data.\n`);

let hurstPass = 0, hurstFail = 0, hurstSkip = 0;
let cumRangePass = 0, cumRangeFail = 0;
let pcsHurstPass = 0, pcsHurstFail = 0, pcsHurstSkip = 0;
let splitPass = 0, splitFail = 0, splitSkip = 0;
const failures = [];

for (let i = 0; i < rows.length; i++) {
  const row = rows[i];
  const trialData = parsePyDict(row.trial_data);
  const coherence = parsePyDict(row.coherence);
  const demonMetrics = parsePyDict(row.demon_metrics);

  if (!trialData || !trialData.subject_bits || !trialData.demon_bits) { hurstSkip++; pcsHurstSkip++; splitSkip++; continue; }

  const subjBits = trialData.subject_bits;
  const demonBits = trialData.demon_bits;

  // --- Test 1: Subject Hurst ---
  if (coherence && typeof coherence.hurst === 'number') {
    const computed = hurstApprox(subjBits);
    const stored = coherence.hurst;
    if (Math.abs(computed - stored) <= TOLERANCE) {
      hurstPass++;
    } else {
      hurstFail++;
      failures.push(`Row ${i} subj hurst: computed=${computed}, stored=${stored}, diff=${Math.abs(computed-stored)}`);
    }
  } else { hurstSkip++; }

  // --- Test 1b: Subject cumRange ---
  if (coherence && typeof coherence.cumRange === 'number') {
    const computed = cumulativeRange(subjBits);
    const stored = coherence.cumRange;
    if (computed === stored) { cumRangePass++; }
    else {
      cumRangeFail++;
      failures.push(`Row ${i} subj cumRange: computed=${computed}, stored=${stored}`);
    }
  }

  // --- Test 2: PCS (demon) Hurst ---
  if (demonMetrics && demonMetrics.coherence && typeof demonMetrics.coherence.hurst === 'number') {
    const computed = hurstApprox(demonBits);
    const stored = demonMetrics.coherence.hurst;
    if (Math.abs(computed - stored) <= TOLERANCE) {
      pcsHurstPass++;
    } else {
      pcsHurstFail++;
      failures.push(`Row ${i} PCS hurst: computed=${computed}, stored=${stored}, diff=${Math.abs(computed-stored)}`);
    }
  } else { pcsHurstSkip++; }

  // --- Test 3: Bit-splitting round-trip ---
  if (subjBits.length === 150 && demonBits.length === 150) {
    let matched = false;
    for (const assignBit of [0, 1]) {
      const subjectGetsFirst = assignBit === 1;
      const halfA = subjectGetsFirst ? subjBits : demonBits;
      const halfB = subjectGetsFirst ? demonBits : subjBits;
      const raw = String(assignBit) + halfA.join('') + halfB.join('');

      const result = splitBlockBits(raw, 150);
      const subjMatch = result.parsedSubjectBits.every((b, idx) => b === subjBits[idx]);
      const demonMatch = result.parsedDemonBits.every((b, idx) => b === demonBits[idx]);

      if (subjMatch && demonMatch) {
        matched = true;
        splitPass++;
        break;
      }
    }
    if (!matched) {
      splitFail++;
      failures.push(`Row ${i} split: neither assignmentBit=0 nor =1 reproduces stored bits`);
    }
  } else { splitSkip++; }
}

// ---- Report ----
console.log('=== Subject Hurst (hurstApprox) ===');
console.log(`  PASS: ${hurstPass}  FAIL: ${hurstFail}  SKIP: ${hurstSkip}`);

console.log('\n=== Subject cumRange ===');
console.log(`  PASS: ${cumRangePass}  FAIL: ${cumRangeFail}`);

console.log('\n=== PCS/Demon Hurst ===');
console.log(`  PASS: ${pcsHurstPass}  FAIL: ${pcsHurstFail}  SKIP: ${pcsHurstSkip}`);

console.log('\n=== Bit-splitting round-trip ===');
console.log(`  PASS: ${splitPass}  FAIL: ${splitFail}  SKIP: ${splitSkip}`);

if (failures.length > 0) {
  console.log(`\n=== FAILURES (first 20) ===`);
  failures.slice(0, 20).forEach(f => console.log(`  ${f}`));
}

const totalFail = hurstFail + pcsHurstFail + splitFail + cumRangeFail;
console.log(`\n${totalFail === 0 ? 'ALL TESTS PASSED' : `${totalFail} FAILURES`}`);
process.exit(totalFail === 0 ? 0 : 1);
