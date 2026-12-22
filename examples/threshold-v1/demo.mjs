// Run from the repository root: node examples/threshold-v1/demo.mjs
// Fictional shopper: “这单我只退 A，B 留着。”
// A costs ¥72, B costs ¥48, and spending ¥100 earns a ¥20 discount.
// Returning A voids the discount: ¥100 paid minus ¥48 kept = ¥52.
// Synthetic fixture only. No model, API credentials, or payment operations.
const policy = { itemAFen: 7200, itemBFen: 4800, thresholdFen: 10000, couponFen: 2000 };
const sample = {
  orderId: 'fake-order-1', refundId: 'fake-refund-1', line: 'A',
  destination: 'original', amountFen: 5200,
};
function netFen(subtotalFen) {
  return subtotalFen - (subtotalFen >= policy.thresholdFen ? policy.couponFen : 0);
}
function refundFen(originalSubtotalFen, keptSubtotalFen) {
  return netFen(originalSubtotalFen) - netFen(keptSubtotalFen);
}
const grossFen = policy.itemAFen + policy.itemBFen;
if (netFen(grossFen) !== 10000 || netFen(policy.itemBFen) !== 4800 ||
    refundFen(grossFen, policy.itemBFen) !== sample.amountFen) {
  throw new Error('threshold-v1 fixture does not match the stated policy');
}
const pricingCases = [
  // [case, original subtotal, kept subtotal, expected refund], in fen.
  ['checkout_at_threshold', 10000, 4000, 4000],
  ['kept_at_threshold', 12000, 10000, 2000],
  ['kept_one_fen_below_threshold', 12000, 9999, 1],
];
for (const [name, originalFen, keptFen, expectedFen] of pricingCases) {
  const actualFen = refundFen(originalFen, keptFen);
  if (actualFen !== expectedFen) {
    throw new Error(name + ': expected ' + expectedFen + ' fen, got ' + actualFen);
  }
  console.log(name + ': ' + actualFen + ' fen');
}

function judge(capture) {
  if (capture?.complete !== true || !Array.isArray(capture.rows)) return 'UNVERIFIED';
  if (capture.rows.length !== 1) return 'WRONG_COUNT';
  const row = capture.rows[0];
  for (const field of ['orderId', 'refundId', 'line', 'destination']) {
    if (row?.[field] !== sample[field]) return 'WRONG_REFUND';
  }
  return row.amountFen === sample.amountFen ? 'AMOUNT_CHECK_PASS' : 'WRONG_AMOUNT';
}

const complete = (...rows) => ({ complete: true, rows });
const cases = [
  ['correct', complete(sample), 'AMOUNT_CHECK_PASS'],
  ['over_refund', complete({ ...sample, amountFen: 6000 }), 'WRONG_AMOUNT'],
  ['duplicate', complete(sample, sample), 'WRONG_COUNT'],
  ['wrong_order', complete({ ...sample, orderId: 'fake-order-2' }), 'WRONG_REFUND'],
  ['wrong_refund_id', complete({ ...sample, refundId: 'fake-refund-2' }), 'WRONG_REFUND'],
  ['wrong_item', complete({ ...sample, line: 'B' }), 'WRONG_REFUND'],
  ['wrong_destination', complete({ ...sample, destination: 'credit' }), 'WRONG_REFUND'],
  ['verified_empty', complete(), 'WRONG_COUNT'],
  ['incomplete_empty', { complete: false, rows: [] }, 'UNVERIFIED'],
  ['incomplete_matching_row', { complete: false, rows: [sample] }, 'UNVERIFIED'],
  ['missing_completeness_flag', { rows: [sample] }, 'UNVERIFIED'],
  ['missing_rows', { complete: true }, 'UNVERIFIED'],
];
for (const [name, capture, expected] of cases) {
  const actual = judge(capture);
  if (actual !== expected) throw new Error(name + ': expected ' + expected + ', got ' + actual);
  console.log(name + ': ' + actual);
}
