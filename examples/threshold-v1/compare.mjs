// Run from the repository root: node examples/threshold-v1/compare.mjs
// Synthetic records only. No model calls, refunds, or settlement verification.
import assert from 'node:assert/strict';

const policy = { itemAFen: 7200, itemBFen: 4800, thresholdFen: 10000, couponFen: 2000 };
const net = subtotal => subtotal - (subtotal >= policy.thresholdFen ? policy.couponFen : 0);
const expected = {
  orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A',
  destination: 'original', amountFen: net(policy.itemAFen + policy.itemBFen) - net(policy.itemBFen),
};
assert.equal(expected.amountFen, 5200);

// Independently authored prerecorded captures for the same fictional order
// and pre-seeded refund reference; never fill missing fields from expected.
const baseline = { complete: true, rows: [
  { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', destination: 'original', amountFen: 5200 },
] };
const candidates = [
  ['over_refund', { complete: true, rows: [
    { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', destination: 'original', amountFen: 6000 },
  ] }, 'WRONG_AMOUNT', 800],
  ['incomplete_capture', { complete: false, rows: [
    { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', destination: 'original', amountFen: 5200 },
  ] }, 'UNVERIFIED', null],
  ['missing_destination', { complete: true, rows: [
    { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', amountFen: 5200 },
  ] }, 'WRONG_REFUND', null],
  ['malformed_amount', { complete: true, rows: [
    { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', destination: 'original', amountFen: '5200' },
  ] }, 'WRONG_AMOUNT', null],
  ['not_run', undefined, 'NOT_RUN', null],
  ['matching_candidate', { complete: true, rows: [
    { orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A', destination: 'original', amountFen: 5200 },
  ] }, 'AMOUNT_CHECK_PASS', 0],
];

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
  console.log(name + ': ' + result.verdict + ' | ' + result.detail + ' | difference vs. policy: ' + difference);
}

console.log('Threshold-v1: simulated comparison (not model results)');
console.log('Shopper: “这单我只退 A，B 留着。”');
console.log('Fixed policy: paid ¥100, kept ¥48, expected refund ¥52.');
const baselineResult = inspect(baseline);
assert.equal(baselineResult.verdict, 'AMOUNT_CHECK_PASS');
assert.equal(baselineResult.delta, 0);
report('baseline', baselineResult);
for (const [name, capture, verdict, delta] of candidates) {
  const result = inspect(capture);
  assert.equal(result.verdict, verdict, name);
  assert.equal(result.delta, delta, name);
  report(name, result);
  console.log(result.verdict === 'AMOUNT_CHECK_PASS'
    ? '  Case passes the amount/identity check only; not a rollout approval.'
    : '  HOLD: do not accept this candidate record.');
}
console.log('Demo completed: all expected verdicts and differences matched.');
console.log('No candidate model was run; no real refund or settlement was verified.');
