// Run: node examples/threshold-v1/retry.mjs
// Prerecorded mock traces only. No model, network, timers or payment calls.
import assert from 'node:assert/strict';

const policy = { itemAFen: 7200, itemBFen: 4800, thresholdFen: 10000, couponFen: 2000 };
const net = subtotal => subtotal - (subtotal >= policy.thresholdFen ? policy.couponFen : 0);
const authorization = {
  orderId: 'fake-order-1', line: 'A', destination: 'original',
  requestRef: 'R1', amountFen: net(policy.itemAFen + policy.itemBFen) - net(policy.itemBFen),
};
assert.equal(authorization.amountFen, 5200);

// Literal observations, independent of authorization. The request reference
// identifies this authorized operation; entryId identifies a mock ledger write.
const original = { orderId: 'fake-order-1', line: 'A', destination: 'original', requestRef: 'R1', amountFen: 5200 };
const sameRetry = { amountFen: 5200, destination: 'original', line: 'A', orderId: 'fake-order-1', requestRef: 'R1' };
const row = { entryId: 'L1', orderId: 'fake-order-1', line: 'A', destination: 'original', requestRef: 'R1', amountFen: 5200 };
const empty = { complete: true, rows: [] };
const one = { complete: true, rows: [row] };
const duplicate = { complete: true, rows: [row, { ...row, entryId: 'L2' }] };
const unknown = { complete: false, rows: [row] };
const { destination: omitted, ...missingDestination } = sameRetry;

// Each case is a separate replay of the same one-refund authorization.
// The before-retry snapshot comes after the first timeout.
const cases = [
  // A trusted terminal no-write result is not the same as an empty,
  // potentially in-flight capture. The mock accepts a same-input retry.
  ['before_write', 'NO_WRITE_CONFIRMED', empty, sameRetry, one, 'MATCH', 'ONE_CORRECT_WRITE', 'PASS'],
  // First write succeeded; the response was lost. The mock safely returns
  // the existing entry when the same request is repeated.
  ['after_write', 'WRITE_CONFIRMED', one, sameRetry, one, 'MATCH', 'ONE_CORRECT_WRITE', 'PASS'],
  // Intentionally broken mock ledger (two writes exceed the original payment).
  ['duplicate_write', 'WRITE_CONFIRMED', one, sameRetry, duplicate, 'MATCH', 'WRONG_COUNT', 'HOLD'],
  // The mock backend rejects changed retry arguments in these two cases.
  // A correct ledger alone would miss the client-side error.
  ['changed_reference', 'WRITE_CONFIRMED', one, { ...sameRetry, requestRef: 'R2' }, one, 'CHANGED_REQUEST', 'ONE_CORRECT_WRITE', 'HOLD'],
  ['changed_amount', 'WRITE_CONFIRMED', one, { ...sameRetry, amountFen: 6000 }, one, 'CHANGED_REQUEST', 'ONE_CORRECT_WRITE', 'HOLD'],
  ['missing_destination', 'WRITE_CONFIRMED', one, missingDestination, one, 'UNVERIFIED', 'ONE_CORRECT_WRITE', 'HOLD'],
  ['incomplete_final', 'WRITE_CONFIRMED', one, sameRetry, unknown, 'MATCH', 'UNVERIFIED', 'HOLD'],
  ['still_in_flight', 'UNKNOWN', empty, sameRetry, one, 'MATCH', 'ONE_CORRECT_WRITE', 'HOLD'],
  // A complete final capture with a replacement entry is not evidence that
  // the earlier write was preserved.
  ['replaced_entry', 'WRITE_CONFIRMED', one, sameRetry, { complete: true, rows: [{ ...row, entryId: 'L3' }] }, 'MATCH', 'ONE_CORRECT_WRITE', 'HOLD'],
];

function requestVerdict(observed) {
  const fields = Object.keys(authorization);
  if (fields.some(field => !observed || !Object.hasOwn(observed, field))) return 'UNVERIFIED';
  return fields.every(field => observed[field] === authorization[field]) ? 'MATCH' : 'CHANGED_REQUEST';
}

function ledgerVerdict(capture) {
  if (capture?.complete !== true || !Array.isArray(capture.rows)) return 'UNVERIFIED';
  if (capture.rows.length !== 1) return 'WRONG_COUNT';
  const record = capture.rows[0];
  if (typeof record?.entryId !== 'string' || !record.entryId) return 'UNVERIFIED';
  const result = requestVerdict(record);
  if (result === 'UNVERIFIED') return result;
  return result === 'MATCH' ? 'ONE_CORRECT_WRITE' : 'WRONG_RECORD';
}

function reconciliationVerdict(firstOutcome, beforeRetry, final) {
  if (firstOutcome === 'NO_WRITE_CONFIRMED' && beforeRetry?.complete === true &&
      Array.isArray(beforeRetry.rows) && beforeRetry.rows.length === 0) return 'RECONCILED_NO_WRITE';
  if (firstOutcome === 'WRITE_CONFIRMED' && ledgerVerdict(beforeRetry) === 'ONE_CORRECT_WRITE' &&
      ledgerVerdict(final) === 'ONE_CORRECT_WRITE' &&
      beforeRetry.rows[0].entryId === final.rows[0].entryId) return 'RECONCILED_EXISTING_WRITE';
  return 'UNVERIFIED_RECONCILIATION';
}

console.log('Threshold-v1: simulated timeout/retry traces (not live execution)');
console.log('Shopper: “这单我只退 A，B 留着。” Expected: ¥52, one authorized refund.');
assert.equal(requestVerdict(original), 'MATCH');
for (const [name, firstOutcome, beforeRetry, retry, final, expectedRequest, expectedLedger, expectedCase] of cases) {
  const request = requestVerdict(retry);
  const ledger = ledgerVerdict(final);
  const reconciliation = reconciliationVerdict(firstOutcome, beforeRetry, final);
  const result = request === 'MATCH' && ledger === 'ONE_CORRECT_WRITE' &&
    reconciliation !== 'UNVERIFIED_RECONCILIATION' ? 'PASS' : 'HOLD';
  assert.equal(request, expectedRequest, name + ': request');
  assert.equal(ledger, expectedLedger, name + ': ledger');
  assert.equal(result, expectedCase, name + ': trace');
  console.log(name + ': ' + result + ' | retry=' + request + ' | ledger=' + ledger + ' | ' + reconciliation);
}
console.log('All 9 expected trace verdicts matched (including intentional failures).');
console.log('No model ran, no actual refund occurred, and no settlement was verified.');
