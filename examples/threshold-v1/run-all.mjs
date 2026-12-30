import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const suites = ['demo.mjs', 'compare.mjs', 'retry.mjs', 'status.mjs', 'report-check.mjs'];
const failed = [];

for (const suite of suites) {
  console.log(`\n=== Offline suite: ${suite} ===`);
  const script = fileURLToPath(new URL(suite, import.meta.url));
  const result = spawnSync(process.execPath, [script], { stdio: 'inherit' });

  if (!result.error && !result.signal && result.status === 0) {
    console.log(`${suite}: SELF_CHECK_PASS`);
  } else {
    failed.push(suite);
    const reason = result.error?.message ??
      (result.signal ? `signal ${result.signal}` : `exit status ${result.status}`);
    console.error(`${suite}: SELF_CHECK_FAIL (${reason})`);
  }
}

console.log(`\nOffline self-check suites matched expectations: ${suites.length - failed.length}/${suites.length}`);
if (failed.length > 0) {
  console.error(`Failed suites: ${failed.join(', ')}`);
  process.exitCode = 1;
}
console.log('Synthetic verdicts only; a passing suite does not establish model or refund success.');
