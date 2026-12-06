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
  const commit_sha = '5802535f1b94456a7d129234f50032aa1934f559';
  const archive_url = 'https://web.archive.org/web/20220411092017id_/https://github.com/crytic/not-so-smart-contracts/blob/master/reentrancy/Reentrancy.sol';
  const claimed_tier = 3;
  const report_text = 'withdrawBalance sends ether to msg.sender before setting userBalance[msg.sender] to zero, so a malicious contract can re-enter withdrawBalance from its fallback and withdraw the entire contract balance. No special permissions are needed; any user can deploy the attacker contract and drain the funds.';

  console.log('Submitting Reentrancy withdrawBalance case...');
  const submitTx = await autoWrite('submit_report', [commit_sha, archive_url, claimed_tier, report_text]);
  console.log('submit tx:', submitTx);
  await client.waitForTransactionReceipt({ hash: submitTx, status: 'ACCEPTED', retries: 40, interval: 5000 });
  const id = Number(await client.readContract({ address: ADDR, functionName: 'get_last_report_id', args: [] }));
  console.log('report id:', id);

  await sleep(3000);
  console.log('Judging...');
  const judgeTx = await autoWrite('judge_report', [id]);
  console.log('judge tx:', judgeTx);
  await client.waitForTransactionReceipt({ hash: judgeTx, status: 'ACCEPTED', retries: 60, interval: 5000 });
  await sleep(3000);

  const raw = await client.readContract({ address: ADDR, functionName: 'get_report', args: [id] });
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  console.log('RESULT', JSON.stringify({ id, status: r.status, verdict: r.verdict, confirmed_tier: r.confirmed_tier, quote: r.verbatim_quote, rationale: r.rationale }, null, 2));
})();
