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
  const out = [];
  for (let id = 1; id <= count; id++) {
    await sleep(2200);
    try {
      const raw = await read(() => client.readContract({ address: ADDR, functionName: 'get_report', args: [id] }));
      const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
      out.push({ id, ...r });
      console.log(`#${id}: status=${r.status} verdict=${r.verdict} tier=${r.confirmed_tier} submit_tx=${r.submit_tx || ''} quote=${(r.verbatim_quote || '').slice(0, 40)}`);
    } catch (e) {
      console.log(`#${id}: ERROR ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(__dirname, '..', 'deploy', 'report_snapshot.json'), JSON.stringify(out, null, 2));
  console.log('saved deploy/report_snapshot.json');
})();
