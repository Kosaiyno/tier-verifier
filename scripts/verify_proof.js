#!/usr/bin/env node

const path = require('path');
const fs = require('fs');
const genlayerPath = path.join(__dirname, '..', 'frontend', 'node_modules', 'genlayer-js');
const { createClient, chains } = require(genlayerPath);

const PROOF_PATH = path.join(__dirname, '..', 'deploy', 'proof.json');

async function verifyProof() {
  console.log('===================================================================');
  console.log(' TIER VERIFIER — LIVE PROOF VERIFIER (Chain ID 61999)');
  console.log('===================================================================\n');

  if (!fs.existsSync(PROOF_PATH)) {
    throw new Error(`Proof manifest not found at ${PROOF_PATH}`);
  }

  const manifest = JSON.parse(fs.readFileSync(PROOF_PATH, 'utf8'));
  if (manifest.liveDemoCases) {
    throw new Error('Proof manifest unexpectedly contains demo cases');
  }

  console.log(`Project:        ${manifest.project}`);
  console.log(`Network:        ${manifest.network.name} (Chain ID ${manifest.network.chainId})`);
  console.log(`RPC Endpoint:   ${manifest.network.rpcUrl}`);
  console.log(`GenVM Runner:   ${manifest.genvmRunnerHash}\n`);

  const client = createClient({ chain: chains.studionet });
  let passed = 0;
  let failed = 0;

  // StudioNet enforces ~30 requests/minute. Space reads and back off on 429s.
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let lastReadAt = 0;
  async function read(fn) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const gap = Date.now() - lastReadAt;
      if (gap < 2200) await sleep(2200 - gap);
      try {
        lastReadAt = Date.now();
        return await fn();
      } catch (error) {
        lastReadAt = Date.now();
        const message = String(error?.message || error);
        if (/rate limit/i.test(message) && attempt < 5) {
          await sleep(4000 * (attempt + 1));
          continue;
        }
        throw error;
      }
    }
  }

  console.log('--- 1. Verifying Live Deployed Contracts ---');
  for (const [name, info] of Object.entries(manifest.contracts || {})) {
    try {
      if (name === 'TierDefinitions') {
        await read(() => client.readContract({ address: info.address, functionName: 'get_tier_definition', args: [1] }));
      } else if (name === 'BugReport') {
        await read(() => client.readContract({ address: info.address, functionName: 'get_report_count', args: [] }));
      }
      console.log(`  ✓ ${name.padEnd(18)} | Addr: ${info.address} | Status: ${info.status}`);
      passed++;
    } catch (error) {
      console.error(`  ✗ ${name.padEnd(18)} | Live contract verification failed: ${error.message}`);
      failed++;
    }
  }

  console.log('\n--- 2. Verifying Live Frozen Tier Definitions ---');
  for (let tier = 1; tier <= 4; tier++) {
    const manifestTier = manifest.tierDefinitions[`tier${tier}`];
    try {
      const liveDefinition = await read(() => client.readContract({ address: manifest.contracts.TierDefinitions.address, functionName: 'get_tier_definition', args: [tier] }));
      const liveHash = await read(() => client.readContract({ address: manifest.contracts.TierDefinitions.address, functionName: 'get_tier_hash', args: [tier] }));
      const definitionMatch = String(liveDefinition) === manifestTier.definition;
      const hashMatch = String(liveHash).replace(/^0x/, '') === manifestTier.hash;
      console.log(`  Tier ${tier}: definition ${definitionMatch ? '✓' : '✗'} | hash ${hashMatch ? '✓' : '✗'}`);
      if (definitionMatch) passed++; else failed++;
      if (hashMatch) passed++; else failed++;
    } catch (error) {
      console.error(`  ✗ Tier ${tier} live verification failed: ${error.message}`);
      failed += 2;
    }
  }

  try {
    const frozen = await read(() => client.readContract({ address: manifest.contracts.TierDefinitions.address, functionName: 'is_definitions_frozen', args: [] }));
    const isFrozen = frozen === true || String(frozen).toLowerCase() === 'true';
    console.log(`  Definitions frozen: ${isFrozen ? '✓ YES' : '✗ NO'}`);
    if (isFrozen) passed++; else failed++;
  } catch (error) {
    console.error(`  ✗ Frozen-state verification failed: ${error.message}`);
    failed++;
  }

  console.log('\n--- 3. Verifying Live BugReport Count ---');
  try {
    const liveCount = await read(() => client.readContract({ address: manifest.contracts.BugReport.address, functionName: 'get_report_count', args: [] }));
    console.log(`  Live report count: ${Number(liveCount)}`);
    passed++;
  } catch (error) {
    console.error(`  ✗ Live report-count verification failed: ${error.message}`);
    failed++;
  }

  console.log('\n--- 4. Verifying Live Demo Cases ---');
  const demoPath = path.join(__dirname, '..', 'deploy', 'demo_cases.json');
  if (fs.existsSync(demoPath)) {
    const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8'));
    for (const c of demo.cases || []) {
      if (c.evidenceStatus === 'LEGACY_UNPINNED') {
        console.log(`  Case ${c.caseId} (${c.name}): legacy on-chain status only; evidence is not pinned under current rules`);
      } else if (c.evidenceStatus !== 'PINNED') {
        console.error(`  ✗ Case ${c.caseId} (${c.name}): missing or unknown evidenceStatus`);
        failed++;
        continue;
      }
      if (c.reportId == null) {
        const count = Number(await read(() => client.readContract({
          address: manifest.contracts.BugReport.address,
          functionName: 'get_report_count',
          args: []
        })));
        let created = false;
        for (let id = 1; id <= count; id++) {
          const raw = await read(() => client.readContract({
            address: manifest.contracts.BugReport.address,
            functionName: 'get_report',
            args: [id]
          }));
          const report = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (report.commit_sha === c.commitSha && report.report_text === c.reportText) { created = true; break; }
        }
        console.log(`  Case ${c.caseId} (${c.name}): ${created ? '✗ injection report was created' : '✓ blocked (no report row)'}`);
        if (created) failed++; else passed++;
        continue;
      }
      try {
        const raw = await read(() => client.readContract({
          address: manifest.contracts.BugReport.address,
          functionName: 'get_report',
          args: [c.reportId]
        }));
        const report = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const statusOk = report.status === c.onChainOutput.status;
        const verdictOk = report.verdict === c.onChainOutput.verdict;
        const tierOk = (report.confirmed_tier ?? null) === (c.onChainOutput.confirmedTier ?? null);
        console.log(`  Case ${c.caseId} (${c.name}): status ${statusOk ? '✓' : '✗'} verdict ${verdictOk ? '✓' : '✗'} tier ${tierOk ? '✓' : '✗'}`);
        if (statusOk && verdictOk && tierOk) passed++; else failed++;
      } catch (error) {
        console.error(`  ✗ Case ${c.caseId} verification failed: ${error.message}`);
        failed++;
      }
    }
  } else {
    console.log('  (deploy/demo_cases.json not found — skipping)');
  }

  console.log('\n===================================================================');
  console.log(` VERIFICATION SUMMARY: ${passed} checks passed, ${failed} failed`);
  console.log('===================================================================');
  if (failed > 0) process.exit(1);
}

verifyProof().catch(error => {
  console.error(`Fatal verification error: ${error.message}`);
  process.exit(1);
});
