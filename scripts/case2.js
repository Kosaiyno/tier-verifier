/**
 * Run Case 2: NOT_MET — Parity wallet over-claimed tier.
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
  const commit_sha = "4d08e7b0aec46443bf26547b17d10cb302672835";
  const archive_url = "https://web.archive.org/web/20170905221619id_/https://github.com/paritytech/parity/blob/4d08e7b0aec46443bf26547b17d10cb302672835/js/src/contracts/snippets/enhanced-wallet.sol";
  const claimed_tier = 3;
  const report_text = "The Parity enhanced-wallet.sol contains a function that allows fund drainage without special permissions. The attacker can call the wallet functions directly and drain funds, matching Tier 3 severity.";

  console.log('Submitting Case 2 report...');
  const txHash = await withAutoFees({
    address: BUG_REPORT_ADDR,
    functionName: 'submit_report',
    args: [commit_sha, archive_url, claimed_tier, report_text]
  });
  console.log(`Submit tx: ${txHash}`);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: 'ACCEPTED',
    retries: 45,
    interval: 3500
  });
  console.log(`Receipt: ${receipt.status_name} | ${receipt.result_name}`);

  const lastIdRaw = await client.readContract({
    address: BUG_REPORT_ADDR,
    functionName: 'get_last_report_id',
    args: []
  });
  const reportId = Number(lastIdRaw);
  console.log(`Report ID: #${reportId}`);

  await new Promise(r => setTimeout(r, 3000));

  console.log('\nJudging...');
  const judgeTx = await withAutoFees({
    address: BUG_REPORT_ADDR,
    functionName: 'judge_report',
    args: [reportId]
  });
  console.log(`Judge tx: ${judgeTx}`);

  const judgeReceipt = await client.waitForTransactionReceipt({
    hash: judgeTx,
    status: 'ACCEPTED',
    retries: 60,
    interval: 5000
  });
  console.log(`Judge receipt: ${judgeReceipt.status_name} | ${judgeReceipt.result_name}`);

  const reportRaw = await client.readContract({
    address: BUG_REPORT_ADDR,
    functionName: 'get_report',
    args: [reportId]
  });
  const report = JSON.parse(String(reportRaw));
  console.log(`\nResult:`);
  console.log(`  Status: ${report.status}`);
  console.log(`  Verdict: ${report.verdict}`);
  console.log(`  Confirmed tier: ${report.confirmed_tier}`);
  console.log(`  Quote: ${report.verbatim_quote ? report.verbatim_quote.slice(0, 100) + '...' : '(none)'}`);
  console.log(`  Rationale: ${report.rationale}`);
}

main().catch(console.error);
