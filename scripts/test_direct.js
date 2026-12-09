/**
 * Test calling submit_report directly via writeContract,
 * using fees estimated from set_tier_definitions_address (which works).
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

console.log(`BugReport: ${BUG_REPORT_ADDR}`);
console.log(`Deployer: ${account.address}\n`);

async function main() {
  // First, estimate fees for a working call to get a fee template
  const testEstimate = await client.estimateTransactionFeesForWrite({
    account: account.address,
    address: BUG_REPORT_ADDR,
    functionName: 'set_tier_definitions_address',
    args: ["0x204EA9E49E9e42e6Cd8357Eb6106F3E5Af9D389F"],
    value: 0n,
    leaderOnly: false
  });
  console.log('Got fee estimate from set_tier_definitions_address');

  // Now try submit_report with those fees
  try {
    const txHash = await client.writeContract({
      address: BUG_REPORT_ADDR,
      functionName: 'submit_report',
      args: [
        "4d08e7b0aec46443bf26547b17d10cb302672835",
        "https://web.archive.org/web/20170905221619id_/https://github.com/paritytech/parity/blob/4d08e7b0aec46443bf26547b17d10cb302672835/js/src/contracts/snippets/enhanced-wallet.sol",
        1,
        "test report text for validation"
      ],
      value: 0n,
      leaderOnly: false,
      fees: {
        distribution: testEstimate.distribution,
        feeValue: testEstimate.feeValue,
        messageAllocations: testEstimate.messageAllocations
      }
    });
    console.log('Tx submitted:', txHash);
    
    const receipt = await client.waitForTransactionReceipt({
      hash: txHash,
      status: 'ACCEPTED',
      retries: 45,
      interval: 3500
    });
    console.log('Receipt:', receipt.status_name, receipt.result_name);
  } catch (err) {
    console.error('Direct writeContract failed:', err.message);
  }
}

main().catch(console.error);
