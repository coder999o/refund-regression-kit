// Verify the public JSON CLI contract using synthetic fixtures only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./compare.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./compare-cases.json', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const cases = JSON.parse(readFileSync(fixture, 'utf8'));
const run = (path, cwd) => spawnSync(process.execPath, [path, '--json'], {
  cwd, encoding: 'utf8',
});

function readReport(result, label) {
  assert.ifError(result.error);
  assert.equal(result.signal, null, label + ': unexpected signal');
  assert.equal(result.status, 0, label + ': ' + result.stderr);
  assert.equal(result.stderr, '', label + ': unexpected stderr');
  return JSON.parse(result.stdout);
}

function checkRow(row, id, runMode, verdict, delta, decision) {
  assert.deepEqual(row, {
    id, run: runMode, actualVerdict: verdict, expectedVerdict: verdict,
    actualDeltaFen: delta, expectedDeltaFen: delta, decision, selfCheck: 'MATCHED',
  }, id + ': JSON row contract');
}

function checkReport(report) {
  const { baseline, candidates, ...metadata } = report;
  assert.deepEqual(metadata, {
    schemaVersion: 1, mode: 'synthetic_offline_comparison',
    policy: 'threshold-v1', expectedRefundFen: 5200,
    modelExecuted: false, settlementVerified: false, selfCheck: 'MATCHED',
    fixtureFormatChecksMatched: 7, candidateCount: cases.candidates.length,
  }, 'JSON report metadata');
  assert.ok(Array.isArray(candidates), 'Expected candidate array');
  assert.equal(candidates.length, metadata.candidateCount);
  assert.equal(new Set(candidates.map(row => row.id)).size, candidates.length);
  checkRow(baseline, 'baseline', 'recorded', 'AMOUNT_CHECK_PASS', 0,
    'AMOUNT_IDENTITY_CHECK_ONLY');

  // Verify fixed business examples independently of the fixture expectations.
  const find = id => candidates.find(row => row.id === id);
  checkRow(find('over_refund'), 'over_refund', 'recorded', 'WRONG_AMOUNT', 800, 'HOLD');
  checkRow(find('matching_candidate'), 'matching_candidate', 'recorded',
    'AMOUNT_CHECK_PASS', 0, 'AMOUNT_IDENTITY_CHECK_ONLY');
  checkRow(find('not_run'), 'not_run', 'not_run', 'NOT_RUN', null, 'HOLD');
  checkRow(find('complete_empty'), 'complete_empty', 'recorded', 'WRONG_COUNT', null, 'HOLD');

  for (const [index, entry] of cases.candidates.entries()) {
    checkRow(candidates[index], entry.id, entry.run, entry.expectedVerdict,
      entry.expectedDeltaFen, entry.expectedVerdict === 'AMOUNT_CHECK_PASS'
        ? 'AMOUNT_IDENTITY_CHECK_ONLY' : 'HOLD');
  }
}

function checkFailure(result, id, label) {
  assert.ifError(result.error);
  assert.equal(result.signal, null, label + ': unexpected signal');
  assert.ok(Number.isInteger(result.status) && result.status !== 0,
    label + ': expected nonzero exit');
  assert.ok(result.stderr.includes(id), label + ': expected case-named stderr');
  assert.equal(result.stdout, '', label + ': unexpected partial JSON on stdout');
}

const report = readReport(run(script, root), 'repository root');
checkReport(report);

const scratch = mkdtempSync(join(tmpdir(), 'refund-report-'));
try {
  // An unrelated cwd contains an invalid decoy fixture with the same filename.
  const scratchFixture = join(scratch, 'compare-cases.json');
  writeFileSync(scratchFixture, 'not valid JSON');
  const elsewhere = readReport(run(script, scratch), 'unrelated cwd');
  assert.deepEqual(elsewhere, report, 'Report depends on cwd');

  // Copy the CLI and mutate only its isolated fixtures, never the checkout.
  const scratchScript = join(scratch, 'compare.mjs');
  copyFileSync(script, scratchScript);
  const mismatch = structuredClone(cases);
  const last = mismatch.candidates.at(-1);
  last.expectedVerdict = last.expectedVerdict === 'UNVERIFIED' ? 'WRONG_COUNT' : 'UNVERIFIED';
  writeFileSync(scratchFixture, JSON.stringify(mismatch));
  checkFailure(run(scratchScript, scratch), last.id, 'late verdict mismatch');

  const malformed = structuredClone(cases);
  const invalid = malformed.candidates.at(-1);
  invalid.expectedDeltaFen = '0';
  writeFileSync(scratchFixture, JSON.stringify(malformed));
  checkFailure(run(scratchScript, scratch), invalid.id, 'invalid delta format');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

console.log('JSON report contract matched: metadata, rows, cwd independence and both failure cases.');
console.log('Synthetic report checks only; no model or real refund was verified.');
