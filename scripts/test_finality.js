/**
 * Test if state persists after waiting for finality.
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

async function main() {
  // Get fee template
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address,
    address: BUG_REPORT_ADDR,
    functionName: 'set_tier_definitions_address',
    args: [manifest.TierDefinitions.address],
    value: 0n,
    leaderOnly: false
  });
  const fees = {
    distribution: estimate.distribution,
    feeValue: estimate.feeValue,
    messageAllocations: estimate.messageAllocations
  };

  // Submit report
  const txHash = await client.writeContract({
    address: BUG_REPORT_ADDR,
    functionName: 'submit_report',
    args: [
      "4d08e7b0aec46443bf26547b17d10cb302672835",
      "https://web.archive.org/web/20170905221619id_/https://github.com/paritytech/parity/blob/4d08e7b0aec46443bf26547b17d10cb302672835/js/src/contracts/snippets/enhanced-wallet.sol",
      1,
      "test report text for finality validation"
    ],
    value: 0n,
    leaderOnly: false,
    fees
  });
  console.log(`Submit tx: ${txHash}`);

  // Wait for ACCEPTED
  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: 'ACCEPTED',
    retries: 45,
    interval: 3500
  });
  console.log(`Receipt: ${receipt.status_name} | ${receipt.result_name}`);

  // Wait longer and check state
  console.log('\nWaiting 30 seconds for state propagation...');
  await new Promise(r => setTimeout(r, 30000));

  // Read last_report_id
  try {
    const id = await client.readContract({
      address: BUG_REPORT_ADDR,
      functionName: 'get_last_report_id',
      args: []
    });
    console.log(`last_report_id after 30s: ${id}`);
  } catch (e) {
    console.log(`get_last_report_id error: ${e.message}`);
  }

  // Try reading by timestamp
  const now = Math.floor(Date.now() / 1000);
  for (let offset = -60; offset <= 60; offset += 10) {
    const id = now + offset;
    try {
      const report = await client.readContract({
        address: BUG_REPORT_ADDR,
        functionName: 'get_report',
        args: [id]
      });
      const r = JSON.parse(String(report));
      if (r.status === 'PENDING') {
        console.log(`Found report #${id}: status=${r.status}`);
      }
    } catch (e) {
      // skip
    }
  }
}

main().catch(console.error);
