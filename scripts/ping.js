const path = require('path');
const { createClient, chains } = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'genlayer-js'));
const client = createClient({ chain: chains.studionet });
client.readContract({ address: '0xef0fDda7FA2831C2043F8c2B3E613F123fC52799', functionName: 'get_report_count', args: [] })
  .then(v => console.log('OK report_count=', Number(v)))
  .catch(e => console.log('ERR', String(e.message || e).slice(0, 200)));
