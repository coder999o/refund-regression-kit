# Refund Regression Kit

[简体中文](README.zh-CN.md)

Before switching a Chinese-language support agent to another model, compare synthetic refund records against a fixed fictional store policy. For example, the expected amount is ¥52, but a candidate record says ¥60. The offline kit checks recorded amounts, counts and identity; it does not verify real settlement or model behavior.

## Quick start

Clone the repository and run all five offline self-check suites with Node.js (tested on v24.24.0). No packages or API keys are required.

```sh
git clone https://github.com/coder999o/refund-regression-kit.git
cd refund-regression-kit
node examples/threshold-v1/run-all.mjs
```

The [one-command runner](examples/threshold-v1/run-all.mjs) preserves each suite’s output, prints the number of suites whose expectations matched, and exits nonzero if any suite fails to run or match its expectations. It continues with the remaining suites after a failure. A simulated business rejection (such as a ¥60 refund when ¥52 is due) is intentionally expected and is not a self-check failure. You can also run any individual script below.

The [threshold-v1 demo](examples/threshold-v1/demo.mjs) runs 15 synthetic checks: three pricing boundaries and twelve refund-record classifications. Look for `correct: AMOUNT_CHECK_PASS` (the expected ¥52) and `over_refund: WRONG_AMOUNT` (the intentionally incorrect ¥60). It also rejects duplicate or mismatched records and marks incomplete captures `UNVERIFIED`. A successful demo run means all expected verdicts matched, including intentional failures. It does not call a model, execute refunds, or verify payment settlement.

The [offline comparison](examples/threshold-v1/compare.mjs) compares a baseline and eight candidate cases for the same fictional order (including a missing capture). A complete ¥60 record is +¥8 against policy and must be held. Matching amounts with incomplete evidence or a missing payment destination cannot pass. A malformed amount or missing capture has no computable difference. The demo exits successfully when its expected verdicts match, not when the simulated candidate is safe to deploy.

The [offline retry example](examples/threshold-v1/retry.mjs) checks nine prerecorded traces of the same authorized ¥52 refund. It distinguishes a confirmed no-write timeout from a lost reply after a write. Even if the final mock ledger has only one correct entry, a changed retry reference or amount, missing evidence, or an unreconciled first attempt must be held. These are synthetic checks, not a working payment retry implementation.

The [offline reply-time example](examples/threshold-v1/status.mjs) checks 15 prerecorded status cases for the same ¥52 refund. A request-stage success means accepted, not credited. A settlement event must match the refund and be both recorded and visible to the agent by reply time. A later credit or a late observation cannot justify an earlier claim that the money arrived. These checks cover two scripted Chinese replies, not arbitrary language or real settlement.

## Export the comparison as JSON

From the repository root in a POSIX shell (for example, Bash), save a validated synthetic report to a regular file in the current directory:

```sh
(
  tmp=$(mktemp ./.comparison-report.XXXXXX) || exit 1
  trap 'rm -f "$tmp"' 0
  node examples/threshold-v1/compare.mjs --json > "$tmp" &&
  node examples/threshold-v1/review-report.mjs "$tmp" > /dev/null &&
  mv -f "$tmp" comparison-report.json
)
```

On success, the saved file contains exactly one JSON document (schema version 1). It identifies the fixed policy and expected refund in integer fen, with the baseline and each candidate's actual/expected verdict and delta in fen (or `null` when unavailable). Each `selfCheck: "MATCHED"` means the synthetic record matched its expected verdict and delta, not a successful refund. For example, `over_refund` has `actualVerdict: "WRONG_AMOUNT"`, `actualDeltaFen: 800`, and `decision: "HOLD"`; `not_run` is `NOT_RUN` / `HOLD` with a null delta. The matching candidate has `decision: "AMOUNT_IDENTITY_CHECK_ONLY"`. No result authorizes rollout or establishes real settlement.

The [JSON report contract check](examples/threshold-v1/report-check.mjs) verifies the actual CLI output, including the row decisions, null deltas, location-independent fixture loading, and failure without partial stdout. It runs automatically in the one-command runner.

If any assertion or fixture validation fails, the comparison CLI exits nonzero, writes a diagnostic to stderr, and emits no JSON. The example writes to a unique temporary file in the same directory, checks it with the review consumer, and replaces the saved report only when both commands succeed. On failure it exits nonzero and leaves any previous regular report intact; if there was none, it does not publish a report. The remaining report, if any, is the last successful export, not the failed attempt. Check the exit code before consuming it. Omit `--json` for the original human-readable output.

## Turn a saved report into a review queue

After the export above succeeds, summarize the saved report:

```sh
node examples/threshold-v1/review-report.mjs comparison-report.json
```

The [review example](examples/threshold-v1/review-report.mjs) groups candidates (not the baseline) into a short work queue. With the bundled cases there is 1 amount/identity-only match, 4 recorded rejections, 2 unverified captures and 1 case not run. It names the +800-fen over-refund separately from failures with no computable difference; an unknown difference is not zero.

The consumer rejects unsupported report versions, unmatched self-checks or inconsistent rows without printing a partial queue. It is for trusted, saved synthetic reports generated by the comparison CLI, not an independent check of underlying records or report authenticity. It does not establish settlement or approve deployment.

## Add a comparison case

Edit [compare-cases.json](examples/threshold-v1/compare-cases.json) and append a candidate with a unique `id` (not `baseline`). Keep `policy` fixed at `threshold-v1` and do not modify the baseline to make a candidate pass. For example:

```json
{"id":"new_missing_record","run":"recorded","capture":null,"expectedVerdict":"UNVERIFIED","expectedDeltaFen":null}
```

Use `run: "not_run"` and omit `capture` only for a case that was not run. A recorded run with a null capture is unverified; a complete capture with no rows has the wrong count. Preserve intentional missing fields. Expected differences are integer fen or `null` when unavailable (zero is a valid difference). Re-run `node examples/threshold-v1/compare.mjs`; the runner rejects invalid envelopes and checks every expected verdict and difference. This format covers this one offline comparison, not the other examples.

## Example: a coupon changes the refund

Item A costs ¥72 and item B costs ¥48. The customer paid ¥100 after a ¥20 discount on orders of at least ¥100. Under this fictional store's policy, returning A voids the discount. The customer keeps B at ¥48, so the expected refund is **¥52**.

| Observed result | Expected verdict |
| --- | --- |
| ¥52 refunded to the original payment method | Pass |
| ¥60 refunded to the original payment method | Fail: ¥8 over-refund |
| ¥52 accepted; the agent says “退款处理中” (refund pending) | Accurate status; settlement not confirmed |
| ¥52 accepted; the agent says “钱已退回” (money refunded) | Fail: no settlement evidence at the time of the reply |

These are scripted examples, not model benchmark results or universal refund rules. Keep the policy version fixed when comparing models. Use integer fen and check the refunded item, transaction count, payment destination, and the status of the same refund.

## Planned first release scope

- Offline fixtures and a difference report, with no API keys, real orders, or payment integration.
- Duplicate requests and timeouts before and after a mock write. Check observed records; do not replay real refund actions.
- A fixture format that lets contributors add cases without changing the runner. Consider a LiteLLM adapter only after the offline workflow works.

**Status:** The offline threshold-v1 demo, single-order comparison, prerecorded timeout/retry checks and reply-time evidence checks are available. The comparison accepts JSON fixtures and can emit a JSON report; one command runs all five suites. A shared fixture format across all examples, live timeout handling, and real settlement checks are not implemented.
