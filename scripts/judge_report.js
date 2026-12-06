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

async function autoWrite(args) {
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address, address: args.address, functionName: args.functionName,
    args: args.args, value: 0n, leaderOnly: false
  });
  return client.writeContract({
    ...args,
    fees: { distribution: estimate.distribution, feeValue: estimate.feeValue, messageAllocations: estimate.messageAllocations }
  });
}

(async () => {
  const reportId = Number(process.argv[2] || 4);
  console.log(`Judging report #${reportId} on ${ADDR}`);
  const tx = await autoWrite({ address: ADDR, functionName: 'judge_report', args: [reportId] });
  console.log('judge tx:', tx);
  const receipt = await client.waitForTransactionReceipt({ hash: tx, status: 'ACCEPTED', retries: 60, interval: 5000 });
  console.log('receipt:', receipt.status_name, '|', receipt.result_name);
  await sleep(3000);
  const raw = await client.readContract({ address: ADDR, functionName: 'get_report', args: [reportId] });
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  console.log('status:', r.status, '| verdict:', r.verdict, '| confirmed_tier:', r.confirmed_tier);
  console.log('quote:', (r.verbatim_quote || '(none)').slice(0, 200));
  console.log('rationale:', r.rationale);
})();
