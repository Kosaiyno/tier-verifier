/**
 * Deploy only BugReport contract to StudioNet.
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

const filePath = path.join(__dirname, '..', 'contracts', 'bug_report.py');
const code = fs.readFileSync(filePath, 'utf8');

async function main() {
  console.log('Deploying BugReport...');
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
  console.log(`Tx submitted: ${txHash}`);

  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: 'ACCEPTED',
    retries: 60,
    interval: 5000
  });

  const deployedAddress = receipt.recipient;
  console.log(`\x1b[32m✔ BugReport DEPLOYED AT: ${deployedAddress}\x1b[0m`);
  console.log(`Status: ${receipt.status_name} | Consensus: ${receipt.result_name}`);
  console.log(`Explorer: https://explorer-studio.genlayer.com/address/${deployedAddress}`);
  console.log(`Tx: https://explorer-studio.genlayer.com/tx/${txHash}`);

  const result = {
    name: 'BugReport',
    file: 'bug_report.py',
    address: deployedAddress,
    txHash,
    status: receipt.status_name || 'ACCEPTED',
    consensus: receipt.result_name || 'MAJORITY_AGREE',
    explorerUrl: `https://explorer-studio.genlayer.com/address/${deployedAddress}`,
    txExplorerUrl: `https://explorer-studio.genlayer.com/tx/${txHash}`
  };

  // Merge with existing deployed_contracts.json
  const deployPath = path.join(__dirname, '..', 'deploy', 'deployed_contracts.json');
  let existing = {};
  if (fs.existsSync(deployPath)) {
    existing = JSON.parse(fs.readFileSync(deployPath, 'utf8'));
  }
  existing.BugReport = result;
  fs.writeFileSync(deployPath, JSON.stringify(existing, null, 2));
  console.log(`\nResult saved to ${deployPath}`);
}

main().catch(console.error);
