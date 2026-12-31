// Summarize a previously generated synthetic comparison report for review.
// No model execution, refund actions, or rollout decisions.
import { readFileSync } from 'node:fs';

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function review(report) {
  require(report?.schemaVersion === 1 && report.mode === 'synthetic_offline_comparison' &&
    report.policy === 'threshold-v1' && report.expectedRefundFen === 5200,
  'Unsupported report schema, mode, or policy');
  require(report.selfCheck === 'MATCHED' && report.modelExecuted === false &&
    report.settlementVerified === false, 'Expected a matched synthetic self-check');
  require(Array.isArray(report.candidates) && report.candidates.length > 0 &&
    report.candidateCount === report.candidates.length, 'Invalid candidate count');

  const groups = {
    'Amount/identity check only': [],
    'Recorded rejection': [],
    'Unverified evidence': [],
    'Not run': [],
  };
  const verdictGroup = {
    AMOUNT_CHECK_PASS: 'Amount/identity check only',
    WRONG_AMOUNT: 'Recorded rejection',
    WRONG_COUNT: 'Recorded rejection',
    WRONG_REFUND: 'Recorded rejection',
    UNVERIFIED: 'Unverified evidence',
    NOT_RUN: 'Not run',
  };
  const seen = new Set();
  for (const [index, row] of [report.baseline, ...report.candidates].entries()) {
    require(row && typeof row.id === 'string' && row.id.length > 0 &&
      row.id === row.id.trim() && !seen.has(row.id), 'Invalid or duplicate case ID');
    seen.add(row.id);
    const { id, run, actualVerdict: verdict, actualDeltaFen: delta } = row;
    require(Object.hasOwn(verdictGroup, verdict) &&
      row.selfCheck === 'MATCHED' && row.expectedVerdict === verdict &&
      row.expectedDeltaFen === delta && (delta === null || Number.isSafeInteger(delta)),
    id + ': invalid or unmatched result');
    require(run === (verdict === 'NOT_RUN' ? 'not_run' : 'recorded'),
      id + ': inconsistent run status');
    require(row.decision === (verdict === 'AMOUNT_CHECK_PASS' ? 'AMOUNT_IDENTITY_CHECK_ONLY' : 'HOLD'),
      id + ': inconsistent decision');
    require(verdict === 'AMOUNT_CHECK_PASS' ? delta === 0 :
      verdict === 'WRONG_AMOUNT' ? delta !== 0 : delta === null,
    id + ': inconsistent difference');
    if (index === 0) {
      require(id === 'baseline' && verdict === 'AMOUNT_CHECK_PASS',
        'Expected matching baseline');
      continue;
    }
    const difference = delta === null ? 'unavailable' :
      (delta > 0 ? '+' : '') + delta + ' fen';
    groups[verdictGroup[verdict]].push(`${id}: ${verdict} (difference: ${difference})`);
  }

  return [
    'Review queue: synthetic threshold-v1 comparison (candidate cases only)',
    ...Object.entries(groups).flatMap(([label, cases]) => [
      `${label}: ${cases.length}`, ...cases.map(item => '  ' + item),
    ]),
    'No model was executed, no settlement was verified, and no candidate is approved for rollout.',
  ].join('\n');
}

try {
  const args = process.argv.slice(2);
  require(args.length === 1, 'Usage: node review-report.mjs <comparison-report.json>');
  // Construct the entire summary before writing, so an invalid later row
  // cannot leave a partial queue on stdout.
  console.log(review(JSON.parse(readFileSync(args[0], 'utf8'))));
} catch (error) {
  console.error('Cannot review report: ' + error.message);
  process.exitCode = 1;
}
