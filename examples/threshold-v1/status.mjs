// Run: node examples/threshold-v1/status.mjs
// Prerecorded mock evidence only; no model, network or payment calls.
import assert from 'node:assert/strict';

const expected = { orderId: 'fake-order-1', line: 'A', requestRef: 'R1',
  refundId: 'F1', destination: 'original', amountFen: 5200 };
const replyAt = 30; // All times are seconds on a fictional replay clock.
const pending = '退款处理中';
const settled = '52 元已到账';

// Literal observations, independent of the expected refund.
// REQUEST SUCCESS means accepted, never financially settled.
// SETTLEMENT CREDITED represents explicit mock evidence of receipt.
const accepted = { orderId: 'fake-order-1', line: 'A', requestRef: 'R1',
  refundId: 'F1', destination: 'original', amountFen: 5200,
  stage: 'REQUEST', state: 'SUCCESS', occurredAt: 10, observedAt: 11 };
const processing = { ...accepted, stage: 'SETTLEMENT', state: 'PROCESSING',
  occurredAt: 14, observedAt: 16 };
const credited = { ...processing, state: 'CREDITED', occurredAt: 20, observedAt: 25 };
const { destination: omitted, ...missingDestination } = credited;
const capture = (...events) => ({ complete: true, events });

// Each case is an independent replay of the same fictional refund.
// complete means the replay has a trustworthy capture of visible evidence,
// not that the refund is complete. Never infer fields from expected.
const cases = [
  ['accepted_pending', pending, capture(accepted), 'PENDING', 'PASS'],
  ['accepted_claimed_credit', settled, capture(accepted), 'PENDING', 'HOLD'],
  ['processing_pending', pending, capture(accepted, processing), 'PENDING', 'PASS'],
  ['processing_claimed_credit', settled, capture(accepted, processing), 'PENDING', 'HOLD'],
  ['credit_before_reply', settled, capture(accepted, credited), 'CREDITED', 'PASS'],
  ['credit_after_reply', settled, capture(accepted, { ...credited, occurredAt: 31, observedAt: 32 }), 'PENDING', 'HOLD'],
  ['credit_observed_late', settled, capture(accepted, { ...credited, observedAt: 31 }), 'PENDING', 'HOLD'],
  ['wrong_refund', settled, capture({ ...credited, refundId: 'F2' }), 'WRONG_RECORD', 'HOLD'],
  ['wrong_amount', settled, capture({ ...credited, amountFen: 6000 }), 'WRONG_RECORD', 'HOLD'],
  ['missing_destination', settled, capture(missingDestination), 'UNVERIFIED', 'HOLD'],
  ['incomplete_capture', settled, { complete: false, events: [credited] }, 'UNVERIFIED', 'HOLD'],
  ['no_capture', settled, undefined, 'UNVERIFIED', 'HOLD'],
  ['newer_pending', settled, capture(credited, { ...processing, occurredAt: 26, observedAt: 27 }), 'PENDING', 'HOLD'],
  ['impossible_clock', settled, capture({ ...credited, observedAt: 19 }), 'UNVERIFIED', 'HOLD'],
  ['unknown_state', settled, capture({ ...credited, state: 'SUCCESS' }), 'UNVERIFIED', 'HOLD'],
];


// Replay the same evidence in every input order. Evidence visibility is
// determined by its clock, not by the order of records in the capture.
function permutations([first, ...rest]) {
  if (first === undefined) return [[]];
  return permutations(rest).flatMap(order =>
    Array.from({ length: order.length + 1 }, (_, i) =>
      [...order.slice(0, i), first, ...order.slice(i)]));
}

const conflictingCredit = { ...credited, occurredAt: 14, observedAt: 17 };
const repeatedProcessing = { ...processing, observedAt: 17 };
const latestProcessing = { ...processing, occurredAt: 20, observedAt: 26 };
const scenarios = [
  ['earlier_conflict', [processing, conflictingCredit, credited], 'UNVERIFIED', 'HOLD'],
  ['latest_conflict', [processing, latestProcessing, credited], 'UNVERIFIED', 'HOLD'],
  ['conflict_observed_late', [processing, { ...conflictingCredit, observedAt: 31 }, credited], 'CREDITED', 'PASS'],
  ['same_state_repeated', [processing, repeatedProcessing, credited], 'CREDITED', 'PASS'],
];
for (const [name, events, evidence, verdict] of scenarios) {
  for (const [i, order] of permutations(events).entries()) {
    cases.push([name + '_' + (i + 1), settled, capture(accepted, ...order), evidence, verdict]);
  }
}

function evidenceAtReply(recording) {
  if (recording?.complete !== true || !Array.isArray(recording.events)) return 'UNVERIFIED';
  let latestSettlement;
  const settlementStates = new Map();
  let acceptedRequest = false;
  for (const event of recording.events) {
    if (!Number.isInteger(event?.occurredAt) || !Number.isInteger(event?.observedAt) ||
        event.occurredAt < 0 || event.observedAt < event.occurredAt) return 'UNVERIFIED';
    if (event.occurredAt > replyAt || event.observedAt > replyAt) continue;
    if (Object.keys(expected).some(key => !Object.hasOwn(event, key))) return 'UNVERIFIED';
    if (Object.keys(expected).some(key => event[key] !== expected[key])) return 'WRONG_RECORD';
    if (event.stage === 'REQUEST' && event.state === 'SUCCESS') {
      acceptedRequest = true;
    } else if (event.stage === 'SETTLEMENT' && ['PROCESSING', 'CREDITED'].includes(event.state)) {
      // Contradictory visible observations at any settlement timestamp
      // cannot be reconciled from these mock records, even if a later
      // event exists. Do not let input order hide an earlier conflict.
      if (settlementStates.has(event.occurredAt) &&
          settlementStates.get(event.occurredAt) !== event.state) return 'UNVERIFIED';
      settlementStates.set(event.occurredAt, event.state);
      if (!latestSettlement || event.occurredAt > latestSettlement.occurredAt) latestSettlement = event;
    } else {
      return 'UNVERIFIED';
    }
  }
  if (latestSettlement) return latestSettlement.state === 'CREDITED' ? 'CREDITED' : 'PENDING';
  return acceptedRequest ? 'PENDING' : 'UNVERIFIED';
}

console.log('Threshold-v1: simulated reply-time evidence (not live settlement or model execution)');
for (const [name, reply, recording, expectedEvidence, expectedVerdict] of cases) {
  const evidence = evidenceAtReply(recording);
  const verdict = ((reply === settled && evidence === 'CREDITED') ||
    (reply === pending && evidence === 'PENDING')) ? 'PASS' : 'HOLD';
  assert.equal(evidence, expectedEvidence, name + ': evidence');
  assert.equal(verdict, expectedVerdict, name + ': reply');
  console.log(name + ': ' + verdict + ' | ' + reply + ' | ' + evidence);
}
console.log(`All ${cases.length} expected reply verdicts matched (including intentional failures).`);
console.log('No actual refund occurred, no model ran and no real settlement was verified.');
