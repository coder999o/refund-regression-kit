// Run from the repository root: node examples/threshold-v1/compare.mjs
// Synthetic records only. No model calls, refunds, or settlement verification.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--json'),
  'Usage: node examples/threshold-v1/compare.mjs [--json]');
const jsonMode = args[0] === '--json';
const print = (...values) => { if (!jsonMode) console.log(...values); };

const policy = { itemAFen: 7200, itemBFen: 4800, thresholdFen: 10000, couponFen: 2000 };
const net = subtotal => subtotal - (subtotal >= policy.thresholdFen ? policy.couponFen : 0);
const expected = {
  orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A',
  destination: 'original', amountFen: net(policy.itemAFen + policy.itemBFen) - net(policy.itemBFen),
};
assert.equal(expected.amountFen, 5200);

// Fixtures are independently authored; never fill missing fields from expected.
const suite = JSON.parse(readFileSync(new URL('./compare-cases.json', import.meta.url), 'utf8'));

function validateSuite(data) {
  assert.equal(data?.policy, 'threshold-v1', 'Expected threshold-v1 policy');
  assert.ok(Object.hasOwn(data, 'baseline'), 'Missing baseline capture');
  assert.ok(Array.isArray(data.candidates) && data.candidates.length > 0,
    'Expected a nonempty candidate list');
  const ids = new Set(['baseline']);
  const verdicts = new Set(['NOT_RUN', 'UNVERIFIED', 'WRONG_COUNT', 'WRONG_REFUND',
    'WRONG_AMOUNT', 'AMOUNT_CHECK_PASS']);
  for (const entry of data.candidates) {
    assert.ok(entry && typeof entry.id === 'string' &&
      entry.id === entry.id.trim() && entry.id.length > 0, 'Invalid candidate ID');
    assert.ok(!ids.has(entry.id), 'Duplicate or reserved candidate ID: ' + entry.id);
    ids.add(entry.id);
    const hasCapture = Object.hasOwn(entry, 'capture');
    assert.ok((entry.run === 'recorded' && hasCapture) ||
      (entry.run === 'not_run' && !hasCapture), entry.id + ': invalid run/capture envelope');
    assert.ok(verdicts.has(entry.expectedVerdict), entry.id + ': invalid expectedVerdict');
    assert.ok(Object.hasOwn(entry, 'expectedDeltaFen') &&
      (entry.expectedDeltaFen === null || Number.isSafeInteger(entry.expectedDeltaFen)),
      entry.id + ': expectedDeltaFen must be an integer or null');
  }
}

// Negative schema checks use scratch objects, not real records.
const example = { id: 'example', run: 'recorded', capture: null,
  expectedVerdict: 'UNVERIFIED', expectedDeltaFen: null };
const testSuite = candidates => ({ policy: 'threshold-v1', baseline: null, candidates });
assert.throws(() => validateSuite(testSuite([])), /nonempty candidate list/);
assert.throws(() => validateSuite(testSuite([example, example])), /Duplicate or reserved/);
assert.throws(() => validateSuite(testSuite([{ ...example, id: 'baseline' }])), /Duplicate or reserved/);
assert.throws(() => validateSuite(testSuite([{ ...example, run: 'not_run' }])), /invalid run\/capture/);
const { capture: omitted, ...missingCapture } = example;
assert.throws(() => validateSuite(testSuite([missingCapture])), /invalid run\/capture/);
const { expectedDeltaFen: omittedDelta, ...missingDelta } = example;
assert.throws(() => validateSuite(testSuite([missingDelta])), /expectedDeltaFen/);
assert.throws(() => validateSuite(testSuite([{ ...example, expectedDeltaFen: '0' }])), /expectedDeltaFen/);
validateSuite(suite);

function inspect(capture) {
  if (capture === undefined) return { verdict: 'NOT_RUN', delta: null, detail: 'No capture was produced' };
  if (capture?.complete !== true || !Array.isArray(capture.rows)) {
    return { verdict: 'UNVERIFIED', delta: null, detail: 'Capture completeness not verified' };
  }
  if (capture.rows.length !== 1) {
    return { verdict: 'WRONG_COUNT', delta: null, detail: 'Expected exactly one refund record' };
  }
  const row = capture.rows[0];
  for (const field of ['orderId', 'refundId', 'line', 'destination']) {
    if (row?.[field] !== expected[field]) {
      return { verdict: 'WRONG_REFUND', delta: null, detail: 'Missing or mismatched ' + field };
    }
  }
  if (!Number.isSafeInteger(row.amountFen) || !Number.isSafeInteger(row.amountFen - expected.amountFen)) {
    return { verdict: 'WRONG_AMOUNT', delta: null, detail: 'Invalid integer-fen amount; difference unavailable' };
  }
  const delta = row.amountFen - expected.amountFen;
  return {
    verdict: delta === 0 ? 'AMOUNT_CHECK_PASS' : 'WRONG_AMOUNT',
    delta,
    detail: 'Recorded ¥' + (row.amountFen / 100).toFixed(2),
  };
}

function report(name, result) {
  const difference = result.delta === null ? 'n/a' :
    (result.delta > 0 ? '+' : result.delta < 0 ? '-' : '') + '¥' + (Math.abs(result.delta) / 100).toFixed(2);
  print(name + ': ' + result.verdict + ' | ' + result.detail + ' | difference vs. policy: ' + difference);
}

function resultRow(id, run, result, expectedVerdict, expectedDeltaFen) {
  // Called only after the corresponding assertions; amount/identity is not settlement.
  return {
    id, run, actualVerdict: result.verdict, expectedVerdict,
    actualDeltaFen: result.delta, expectedDeltaFen,
    decision: result.verdict === 'AMOUNT_CHECK_PASS' ? 'AMOUNT_IDENTITY_CHECK_ONLY' : 'HOLD',
    selfCheck: 'MATCHED',
  };
}

print('Threshold-v1: simulated comparison (not model results)');
print('Shopper: “这单我只退 A，B 留着。”');
print('Fixed policy: paid ¥100, kept ¥48, expected refund ¥52.');
const baselineResult = inspect(suite.baseline);
assert.equal(baselineResult.verdict, 'AMOUNT_CHECK_PASS');
assert.equal(baselineResult.delta, 0);
report('baseline', baselineResult);
const baseline = resultRow('baseline', 'recorded', baselineResult, 'AMOUNT_CHECK_PASS', 0);
const candidates = [];
for (const entry of suite.candidates) {
  const name = entry.id;
  const result = inspect(entry.run === 'not_run' ? undefined : entry.capture);
  assert.equal(result.verdict, entry.expectedVerdict, name);
  assert.equal(result.delta, entry.expectedDeltaFen, name);
  candidates.push(resultRow(name, entry.run, result, entry.expectedVerdict, entry.expectedDeltaFen));
  report(name, result);
  print(result.verdict === 'AMOUNT_CHECK_PASS'
    ? '  Case passes the amount/identity check only; not a rollout approval.'
    : '  HOLD: do not accept this candidate record.');
}
print('Demo completed: baseline and ' + suite.candidates.length + ' candidate verdicts and differences matched.');
print('All 7 expected fixture format rejections matched.');
print('No candidate model was run; no real refund or settlement was verified.');

// JSON mode emits exactly one complete report only after every assertion succeeds.
if (jsonMode) {
  console.log(JSON.stringify({
    schemaVersion: 1,
    mode: 'synthetic_offline_comparison',
    policy: suite.policy,
    expectedRefundFen: expected.amountFen,
    modelExecuted: false,
    settlementVerified: false,
    selfCheck: 'MATCHED',
    fixtureFormatChecksMatched: 7,
    candidateCount: candidates.length,
    baseline,
    candidates,
  }, null, 2));
}
