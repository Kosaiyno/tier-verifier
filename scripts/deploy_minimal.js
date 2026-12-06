/**
 * Deploy minimal test contract.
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

const filePath = path.join(__dirname, '..', 'contracts', 'minimal_test.py');
const code = fs.readFileSync(filePath, 'utf8');

async function main() {
  console.log('Deploying MinimalTest...');
  console.log(`Deployer: ${account.address}`);

  const estimate = await client.estimateTransactionFees({
    account: account.address,
    code,
    args: [],
    leaderOnly: false
  });
  const fees = {
    distribution: estimate.distribution,
    feeValue: estimate.feeValue,
    messageAllocations: estimate.messageAllocations
  };

  const txHash = await client.deployContract({
    code,
    args: [],
    leaderOnly: false,
    fees
  });
  console.log(`Tx: ${txHash}`);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: 'ACCEPTED',
    retries: 60,
    interval: 5000
  });

  const addr = receipt.recipient;
  console.log(`\x1b[32m✔ MinimalTest DEPLOYED AT: ${addr}\x1b[0m`);

  // Save address
  const deployPath = path.join(__dirname, '..', 'deploy', 'deployed_contracts.json');
  let existing = {};
  if (fs.existsSync(deployPath)) {
    existing = JSON.parse(fs.readFileSync(deployPath, 'utf8'));
  }
  existing.MinimalTest = { address: addr, txHash };
  fs.writeFileSync(deployPath, JSON.stringify(existing, null, 2));

  // Read initial state
  for (let i = 0; i < 4; i++) {
    try {
      const val = await client.readContract({
        address: addr,
        functionName: 'get_value',
        args: []
      });
      console.log(`Initial value: ${val}`);
      break;
    } catch (e) {
      console.log(`Attempt ${i+1} not ready yet`);
      await new Promise(r => setTimeout(r, 15000));
    }
  }
}

main().catch(console.error);
