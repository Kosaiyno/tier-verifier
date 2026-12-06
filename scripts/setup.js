/**
 * Setup Tier Verifier contracts:
 * 1. Set tier definitions on TierDefinitions (tiers 1-4)
 * 2. Freeze tier definitions (immutable)
 * 3. Wire BugReport -> TierDefinitions address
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

console.log(`=== TIER VERIFIER SETUP ===`);
console.log(`TierDefinitions: ${TIER_DEF_ADDR}`);
console.log(`BugReport: ${BUG_REPORT_ADDR}`);
console.log(`Deployer: ${account.address}\n`);

const tierDefinitions = {
  1: "Logic bug with no fund or asset impact — a coding error that does not allow any theft, drain, or locking of user funds.",
  2: "Exploit requires special permissions or rare preconditions — attacker needs privileged access (owner, admin, whitelist) or extremely rare conditions to exploit.",
  3: "Attacker can drain or lock funds without special permissions — any user can trigger the vulnerability to steal or lock funds.",
  4: "Attacker can take over contract ownership or admin control — vulnerability grants full ownership or administrative control of the contract."
};

async function withAutoFees(args) {
  const estimate = await client.estimateTransactionFeesForWrite({
    account: account.address,
    address: args.address,
    functionName: args.functionName,
    args: args.args,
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
  // Step 1: Set tier definitions
  console.log('--- Step 1: Setting tier definitions ---');
  for (const [tier, def] of Object.entries(tierDefinitions)) {
    try {
      const txHash = await withAutoFees({
        address: TIER_DEF_ADDR,
        functionName: 'set_tier_definition',
        args: [parseInt(tier), def],
        value: 0n,
        leaderOnly: false
      });
      console.log(`  Tier ${tier}: tx ${txHash}`);
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: 'ACCEPTED',
        retries: 45,
        interval: 3500
      });
      console.log(`    ✔ Tier ${tier} set`);
    } catch (err) {
      console.error(`    ✖ Tier ${tier} failed: ${err.message}`);
    }
    await new Promise(r => setTimeout(r, 2500));
  }

  // Step 2: Freeze definitions
  console.log('\n--- Step 2: Freezing tier definitions ---');
  try {
    const txHash = await withAutoFees({
      address: TIER_DEF_ADDR,
      functionName: 'freeze_definitions',
      args: [],
      value: 0n,
      leaderOnly: false
    });
    console.log(`  Freeze tx: ${txHash}`);
    await client.waitForTransactionReceipt({
      hash: txHash,
      status: 'ACCEPTED',
      retries: 45,
      interval: 3500
    });
    console.log(`  ✔ Definitions frozen`);

    // Verify
    for (const tier of [1, 2, 3, 4]) {
      const def = await client.readContract({
        address: TIER_DEF_ADDR,
        functionName: 'get_tier_definition',
        args: [tier]
      });
      const hash = await client.readContract({
        address: TIER_DEF_ADDR,
        functionName: 'get_tier_hash',
        args: [tier]
      });
      console.log(`    Tier ${tier}: ${String(def).slice(0, 80)}... | hash: ${hash}`);
    }
  } catch (err) {
    console.error(`  ✖ Freeze failed: ${err.message}`);
  }

  // Step 3: Wire BugReport -> TierDefinitions
  console.log('\n--- Step 3: Wiring BugReport -> TierDefinitions ---');
  try {
    const txHash = await withAutoFees({
      address: BUG_REPORT_ADDR,
      functionName: 'set_tier_definitions_address',
      args: [TIER_DEF_ADDR],
      value: 0n,
      leaderOnly: false
    });
    console.log(`  Wiring tx: ${txHash}`);
    await client.waitForTransactionReceipt({
      hash: txHash,
      status: 'ACCEPTED',
      retries: 45,
      interval: 3500
    });
    console.log(`  ✔ BugReport wired to TierDefinitions`);
  } catch (err) {
    console.error(`  ✖ Wiring failed: ${err.message}`);
  }

  console.log('\n=== SETUP COMPLETE ===');
}

main().catch(console.error);
