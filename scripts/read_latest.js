const path = require('path');
const fs = require('fs');
const { createClient, chains } = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'genlayer-js'));
const client = createClient({ chain: chains.studionet });
const ADDR = '0xef0fDda7FA2831C2043F8c2B3E613F123fC52799';

(async () => {
  const count = Number(await client.readContract({ address: ADDR, functionName: 'get_report_count', args: [] }));
  console.log('report_count', count);
  const raw = await client.readContract({ address: ADDR, functionName: 'get_report', args: [count] });
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  console.log(JSON.stringify(r, null, 2));
})();
