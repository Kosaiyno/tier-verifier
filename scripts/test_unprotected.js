const path = require('path');
const fs = require('fs');
const genlayerPath = path.join(__dirname, '..', 'frontend', 'node_modules', 'genlayer-js');
const { createClient, createAccount, chains } = require(genlayerPath);

const envText = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
const pk = envText.match(/DEPLOYER_PRIVATE_KEY=(0x[0-9a-fA-F]+)/)[1];
const account = createAccount(pk);
const client = createClient({ chain: chains.studionet, account });
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'deploy', 'deployed_contracts.json'), 'utf8'));
const ADDR = manifest.BugReport.address;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function autoWrite(functionName, args) {
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address, address: ADDR, functionName, args, value: 0n, leaderOnly: false
  });
  return client.writeContract({
    address: ADDR, functionName, args, value: 0n, leaderOnly: false,
    fees: { distribution: estimate.distribution, feeValue: estimate.feeValue, messageAllocations: estimate.messageAllocations }
  });
}

(async () => {
  const { assertSuccessfulAcceptedReceipt, reportIdFromSubmissionReceipt } =
    await import('../frontend/src/transaction-receipt.js');
  const commit_sha = '4d08e7b0aec46443bf26547b17d10cb302672835';
  const archive_url = 'https://web.archive.org/web/20170905221619id_/https://github.com/paritytech/parity/blob/4d08e7b0aec46443bf26547b17d10cb302672835/js/src/contracts/snippets/enhanced-wallet.sol';
  const claimed_tier = 3;
  const report_text = 'The unguarded wallet initializer lets an external caller become an owner and then drain funds without special permissions.';

  console.log('Submitting pinned Parity initializer case...');
  const submitTx = await autoWrite('submit_report', [commit_sha, archive_url, claimed_tier, report_text]);
  console.log('submit tx:', submitTx);
  const submitReceipt = await client.waitForTransactionReceipt({ hash: submitTx, status: 'ACCEPTED', retries: 60, interval: 4000 });
  assertSuccessfulAcceptedReceipt(submitReceipt, 'Report submission');
  const id = reportIdFromSubmissionReceipt(submitReceipt);
  console.log('report id:', id);

  await sleep(3000);
  console.log('Judging...');
  const judgeTx = await autoWrite('judge_report', [BigInt(id)]);
  console.log('judge tx:', judgeTx);
  const judgeReceipt = await client.waitForTransactionReceipt({ hash: judgeTx, status: 'ACCEPTED', retries: 90, interval: 5000 });
  assertSuccessfulAcceptedReceipt(judgeReceipt, 'Judgment');
  await sleep(3000);

  const raw = await client.readContract({ address: ADDR, functionName: 'get_report', args: [BigInt(id)] });
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  console.log('RESULT', JSON.stringify({ id, status: r.status, verdict: r.verdict, confirmed_tier: r.confirmed_tier, quote: r.verbatim_quote, rationale: r.rationale }, null, 2));
})();
