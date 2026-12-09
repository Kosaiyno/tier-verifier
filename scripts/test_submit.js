/**
 * Minimal test for submit_report on BugReport contract.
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
const PINNED_SHA = '4d08e7b0aec46443bf26547b17d10cb302672835';
const PINNED_ARCHIVE_URL = 'https://web.archive.org/web/20170905221619id_/https://github.com/paritytech/parity/blob/4d08e7b0aec46443bf26547b17d10cb302672835/js/src/contracts/snippets/enhanced-wallet.sol';

console.log(`BugReport: ${BUG_REPORT_ADDR}`);
console.log(`Deployer: ${account.address}\n`);

async function main() {
  // Test 1: Minimal valid parameters
  try {
    console.log('Test 1: Minimal submit_report...');
    const estimate = await client.estimateTransactionFeesForWrite({
      account: account.address,
      address: BUG_REPORT_ADDR,
      functionName: 'submit_report',
      args: [
        PINNED_SHA,
        PINNED_ARCHIVE_URL,
        1,
        "test report text for validation"
      ],
      value: 0n,
      leaderOnly: false
    });
    console.log('  Estimate succeeded');
    
    const txHash = await client.writeContract({
      address: BUG_REPORT_ADDR,
      functionName: 'submit_report',
      args: [
        PINNED_SHA,
        PINNED_ARCHIVE_URL,
        1,
        "test report text for validation"
      ],
      value: 0n,
      leaderOnly: false,
      fees: {
        distribution: estimate.distribution,
        feeValue: estimate.feeValue,
        messageAllocations: estimate.messageAllocations
      }
    });
    console.log('  Tx submitted:', txHash);
    
    const receipt = await client.waitForTransactionReceipt({
      hash: txHash,
      status: 'ACCEPTED',
      retries: 45,
      interval: 3500
    });
    console.log('  Receipt:', receipt.status_name, receipt.result_name);
  } catch (err) {
    console.error('  Test 1 failed:', err.message);
  }
  
  await new Promise(r => setTimeout(r, 3000));
  
  // Test 2: Try with string tier instead of number
  try {
    console.log('\nTest 2: submit_report with string tier...');
    const estimate = await client.estimateTransactionFeesForWrite({
      account: account.address,
      address: BUG_REPORT_ADDR,
      functionName: 'submit_report',
      args: [
        PINNED_SHA,
        PINNED_ARCHIVE_URL,
        "1",
        "test report text for validation"
      ],
      value: 0n,
      leaderOnly: false
    });
    console.log('  Estimate succeeded');
  } catch (err) {
    console.error('  Test 2 failed:', err.message);
  }
}

main().catch(console.error);
