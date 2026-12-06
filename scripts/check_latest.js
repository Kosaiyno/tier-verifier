const path = require('path');
const fs = require('fs');
const genlayerPath = path.join(__dirname, '..', 'frontend', 'node_modules', 'genlayer-js');
const { createClient, chains } = require(genlayerPath);
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'deploy', 'deployed_contracts.json'), 'utf8'));
const ADDR = manifest.BugReport.address;
const client = createClient({ chain: chains.studionet });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function read(fn) {
  for (let i = 0; i < 6; i++) {
    try { return await fn(); }
    catch (e) {
      if (/rate limit/i.test(String(e?.message || e))) { await sleep(4000 * (i + 1)); continue; }
      throw e;
    }
  }
}
(async () => {
  const count = Number(await read(() => client.readContract({ address: ADDR, functionName: 'get_report_count', args: [] })));
  console.log('REPORT_COUNT', count);
  for (let id = Math.max(1, count - 4); id <= count; id++) {
    await sleep(2200);
    try {
      const raw = await read(() => client.readContract({ address: ADDR, functionName: 'get_report', args: [id] }));
      const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
      console.log(`#${id}: status=${r.status} verdict=${r.verdict} claimed=${r.claimed_tier} confirmed=${r.confirmed_tier} submitter=${r.submitter} sha=${r.commit_sha}`);
      console.log(`   url=${r.archive_url}`);
      console.log(`   text=${(r.report_text||'').slice(0,140)}`);
      console.log(`   rationale=${(r.rationale||'(none)').slice(0,160)}`);
    } catch (e) { console.log(`#${id}: ERROR ${e.message}`); }
  }
})();
