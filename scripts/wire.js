/**
 * Wire BugReport -> TierDefinitions address.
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

const TIER_DEF_ADDR = manifest.TierDefinitions.address;
const BUG_REPORT_ADDR = manifest.BugReport.address;

console.log(`Wiring BugReport ${BUG_REPORT_ADDR} -> TierDefinitions ${TIER_DEF_ADDR}`);

async function main() {
  // Get fee template from a working call
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address,
    address: BUG_REPORT_ADDR,
    functionName: 'set_tier_definitions_address',
    args: [TIER_DEF_ADDR],
    value: 0n,
    leaderOnly: false
  });
  const fees = {
    distribution: estimate.distribution,
    feeValue: estimate.feeValue,
    messageAllocations: estimate.messageAllocations
  };

  const txHash = await client.writeContract({
    address: BUG_REPORT_ADDR,
    functionName: 'set_tier_definitions_address',
    args: [TIER_DEF_ADDR],
    value: 0n,
    leaderOnly: false,
    fees
  });
  console.log(`Tx: ${txHash}`);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: 'ACCEPTED',
    retries: 45,
    interval: 3500
  });
  console.log(`Receipt: ${receipt.status_name} | ${receipt.result_name}`);
  console.log(`\x1b[32m✔ Wired\x1b[0m`);
}

main().catch(console.error);
