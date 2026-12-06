/**
 * Check live BugReport contract state.
 */

const path = require('path');
const fs = require('fs');

const { createClient, chains } = require('genlayer-js');

const client = createClient({
  chain: chains.studionet
});

const DEPLOY_PATH = path.join(__dirname, '..', 'deploy', 'deployed_contracts.json');
const manifest = JSON.parse(fs.readFileSync(DEPLOY_PATH, 'utf8'));
const BUG_REPORT_ADDR = manifest.BugReport.address;

console.log(`BugReport: ${BUG_REPORT_ADDR}\n`);

async function main() {
  // Check report count
  try {
    const count = await client.readContract({
      address: BUG_REPORT_ADDR,
      functionName: 'get_report_count',
      args: []
    });
    console.log(`report_count: ${count}`);
  } catch (err) {
    console.error(`get_report_count error: ${err.message}`);
  }

  // Try reading reports by ID
  for (let id = 0; id <= 5; id++) {
    try {
      const report = await client.readContract({
        address: BUG_REPORT_ADDR,
        functionName: 'get_report',
        args: [id]
      });
      console.log(`\nReport #${id}:`);
      console.log(String(report).slice(0, 500));
    } catch (err) {
      console.log(`\nReport #${id}: ERROR - ${err.message.substring(0, 100)}`);
    }
  }

  // Check TierDefinitions
  console.log('\n--- TierDefinitions ---');
  try {
    for (let tier = 1; tier <= 4; tier++) {
      const def = await client.readContract({
        address: manifest.TierDefinitions.address,
        functionName: 'get_tier_definition',
        args: [tier]
      });
      console.log(`Tier ${tier}: ${String(def).slice(0, 80)}...`);
    }
  } catch (err) {
    console.error(`TierDefinitions error: ${err.message}`);
  }
}

main().catch(console.error);
