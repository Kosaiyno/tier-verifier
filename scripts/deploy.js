/**
 * Deploy Tier Verifier contracts to GenLayer StudioNet.
 *
 * Deploys:
 *   1. TierDefinitions - frozen tier definitions (owner-set, then immutable)
 *   2. BugReport       - main verification contract
 *
 * Writes results to deploy/deployed_contracts.json
 */

const path = require('path');
const fs = require('fs');

const { createClient, createAccount, chains } = require('genlayer-js');

const envFile = path.join(__dirname, '..', '.env');
let privateKey = null;

if (fs.existsSync(envFile)) {
  const envContent = fs.readFileSync(envFile, 'utf8');
  const match = envContent.match(/^DEPLOYER_PRIVATE_KEY\s*=\s*(0x[a-fA-F0-9]{64})/m);
  if (match) {
    privateKey = match[1];
    console.log('[Deployer] Using private key from root .env file');
  }
}

if (!privateKey) {
  console.error('\x1b[31m[Deployer Error] No valid private key found!\x1b[0m');
  console.error('Set DEPLOYER_PRIVATE_KEY in root .env');
  process.exit(1);
}
const account = createAccount(privateKey);
console.log('Deployer Address:', account.address);

const client = createClient({
  chain: chains.studionet,
  account
});

const contractsToDeploy = [
  { name: 'TierDefinitions', file: 'tier_definitions.py' },
  { name: 'BugReport',       file: 'bug_report.py' }
];

async function deployAll() {
  console.log('=== DEPLOYING TIER VERIFIER CONTRACTS TO STUDIONET (CHAIN 61999) ===\n');
  const results = {};

  for (const c of contractsToDeploy) {
    console.log(`\n-----------------------------------------------------------`);
    console.log(`Deploying ${c.name} (${c.file})...`);
    const filePath = path.join(__dirname, '..', 'contracts', c.file);
    const code = fs.readFileSync(filePath, 'utf8');

    // Rate-limit pause between deployments (~30 req/min)
    await new Promise(r => setTimeout(r, 2500));

    try {
      // StudioNet requires explicit fees on deploy too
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
        retries: 45,
        interval: 3500
      });

      const deployedAddress = receipt.recipient;
      const status = receipt.status_name || 'ACCEPTED';
      const consensus = receipt.result_name || 'MAJORITY_AGREE';

      console.log(`\x1b[32m✔ ${c.name} DEPLOYED AT: ${deployedAddress}\x1b[0m`);
      console.log(`Status: ${status} | Consensus: ${consensus}`);

      results[c.name] = {
        name: c.name,
        file: c.file,
        address: deployedAddress,
        txHash,
        status,
        consensus,
        explorerUrl: `https://explorer-studio.genlayer.com/address/${deployedAddress}`,
        txExplorerUrl: `https://explorer-studio.genlayer.com/tx/${txHash}`
      };
    } catch (err) {
      console.error(`\x1b[31m✖ Error deploying ${c.name}:\x1b[0m`, err.message);
      results[c.name] = { name: c.name, file: c.file, error: err.message };
    }
  }

  // Wire BugReport -> TierDefinitions address
  if (results.TierDefinitions && results.BugReport && !results.TierDefinitions.error && !results.BugReport.error) {
    console.log(`\n-----------------------------------------------------------`);
    console.log(`Wiring BugReport -> TierDefinitions address...`);

    try {
      const estimate = await client.estimateTransactionFeesForWrite({
        account: account.address,
        address: results.BugReport.address,
        functionName: 'set_tier_definitions_address',
        args: [results.TierDefinitions.address],
        value: 0n,
        leaderOnly: false
      });
      const fees = {
        distribution: estimate.distribution,
        feeValue: estimate.feeValue,
        messageAllocations: estimate.messageAllocations
      };

      const txHash = await client.writeContract({
        address: results.BugReport.address,
        functionName: 'set_tier_definitions_address',
        args: [results.TierDefinitions.address],
        value: 0n,
        leaderOnly: false,
        fees
      });
      console.log(`Wiring tx: ${txHash}`);
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: 'ACCEPTED',
        retries: 45,
        interval: 3500
      });
      console.log(`\x1b[32m✔ BugReport wired to TierDefinitions\x1b[0m`);
      results.wiringTx = txHash;
    } catch (err) {
      console.error(`\x1b[31m✖ Wiring failed:\x1b[0m`, err.message);
    }
  }

  const outPath = path.join(__dirname, '..', 'deploy', 'deployed_contracts.json');
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(`\n=== DEPLOYMENT COMPLETE ===`);
  console.log(`Summary written to ${outPath}`);
}

deployAll().catch(console.error);
