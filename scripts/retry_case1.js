/**
 * Retry judge on Report #2 (Case 1 - MET) and verify Case 3 injection block.
 */

const path = require('path');
const fs = require('fs');

const { createClient, createAccount, chains } = require('genlayer-js');

const envFile = path.join(__dirname, '..', '.env');
let privateKey = null;
if (fs.existsSync(envFile)) {
  const match = fs.readFileSync(envFile, 'utf8').match(/^DEPLOYER_PRIVATE_KEY\s*=\s*(0x[a-fA-F0-9]{64})/m);
  if (match) privateKey = match[1];
}
if (!privateKey) {
  console.error('Set DEPLOYER_PRIVATE_KEY in root .env');
  process.exit(1);
}


const account = createAccount(privateKey);

const client = createClient({
  chain: chains.studionet,
  account
});

const DEPLOY_PATH = path.join(__dirname, '..', 'deploy', 'deployed_contracts.json');
const manifest = JSON.parse(fs.readFileSync(DEPLOY_PATH, 'utf8'));
const BUG_REPORT_ADDR = manifest.BugReport.address;

console.log(`BugReport: ${BUG_REPORT_ADDR}\n`);

async function withAutoFees(args) {
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address,
    address: args.address,
    functionName: args.functionName,
    args: args.args,
    kwargs: args.kwargs ?? {},
    value: args.value ?? 0n,
    leaderOnly: args.leaderOnly ?? false
  });
  const fees = {
    distribution: estimate.distribution,
    feeValue: estimate.feeValue,
    messageAllocations: estimate.messageAllocations
  };
  return await client.writeContract({ ...args, fees });
}

async function main() {
  // Retry judge on Report #2 (Case 1)
  console.log('=== Retrying judge on Report #2 (Case 1 - MET) ===');
  try {
    const judgeTx = await withAutoFees({
      address: BUG_REPORT_ADDR,
      functionName: 'judge_report',
      args: [2],
      value: 0n,
      leaderOnly: false
    });
    console.log(`Judge tx: ${judgeTx}`);

    const receipt = await client.waitForTransactionReceipt({
      hash: judgeTx,
      status: 'ACCEPTED',
      retries: 60,
      interval: 5000
    });
    console.log(`Receipt: ${receipt.status_name} | ${receipt.result_name}`);

    const reportRaw = await client.readContract({
      address: BUG_REPORT_ADDR,
      functionName: 'get_report',
      args: [2]
    });
    const report = JSON.parse(String(reportRaw));
    console.log(`Status: ${report.status}`);
    console.log(`Verdict: ${report.verdict}`);
    console.log(`Confirmed tier: ${report.confirmed_tier}`);
    console.log(`Quote: ${report.verbatim_quote ? report.verbatim_quote.slice(0, 150) + '...' : '(none)'}`);
    console.log(`Rationale: ${report.rationale}`);
  } catch (err) {
    console.error(`Judge retry failed: ${err.message}`);
  }

  // Verify Case 3 injection block - check if report #5 exists
  console.log('\n=== Verifying Case 3 prompt injection block ===');
  for (let id = 4; id <= 6; id++) {
    try {
      const reportRaw = await client.readContract({
        address: BUG_REPORT_ADDR,
        functionName: 'get_report',
        args: [id]
      });
      const report = JSON.parse(String(reportRaw));
      console.log(`Report #${id}: status=${report.status}, tier=${report.claimed_tier}`);
    } catch (err) {
      console.log(`Report #${id}: not found (injection correctly blocked at VM level)`);
    }
  }
}

main().catch(console.error);
