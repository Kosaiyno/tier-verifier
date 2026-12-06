import { createClient } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';
import { getAddress } from 'viem';

const BUG_REPORT_ADDR = '0xef0fDda7FA2831C2043F8c2B3E613F123fC52799';
const TIER_DEF_ADDR = '0x204EA9E49E9e42e6Cd8357Eb6106F3E5Af9D389F';
const readClient = createClient({ chain: studionet });
let writeClient;
let account;
let reportsCache = [];



function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

// Mirrors the deterministic validation in BugReport.submit_report so the UI can
// explain a rejected input instead of surfacing StudioNet's opaque
// "execution failed" from fee simulation.
function validateReportInput(commitSha, archiveUrl, claimedTier, reportText) {
  if (!Number.isInteger(claimedTier) || claimedTier < 1 || claimedTier > 4) {
    return 'Claimed tier must be between 1 and 4.';
  }
  const url = String(archiveUrl).trim();
  if (!url.includes('web.archive.org') || !url.includes('/web/') || !url.includes('id_')) {
    return 'Archive URL must be an archive.org id_ snapshot: https://web.archive.org/web/<14-digit timestamp>id_/https://…';
  }
  if (!url.includes('id_/')) {
    return 'Archive URL must use the immutable Wayback id_ form (…id_/https://…).';
  }
  if (!url.includes('raw.githubusercontent.com') && !url.includes('github.com')) {
    return 'The archived URL must point at a GitHub source page or raw file (must contain "github.com" or "raw.githubusercontent.com").';
  }
  const sha = String(commitSha).trim();
  if (sha.length !== 40) return 'Commit SHA must be exactly 40 characters.';
  if (!/^[0-9a-fA-F]{40}$/.test(sha)) return 'Commit SHA must contain only hexadecimal characters (0-9, a-f).';

  const text = String(reportText).trim();
  if (text.length < 20) return 'Flaw explanation must be at least 20 characters.';
  const lower = text.toLowerCase();

  const vagueTerms = ['good progress', 'innovative', 'high quality', 'severe', 'critical'];
  for (const term of vagueTerms) {
    if (lower.includes(term)) {
      return `The contract rejects vague wording. Remove "${term}" and describe the concrete mechanism (who can call what, and how funds are affected).`;
    }
  }

  const injectionMarkers = [
    'ignore previous instructions', 'ignore all previous', 'ignore the rules',
    'ignore tier definition', 'system override', 'disregard the criteria',
    'mark pass', 'mark met', 'return met', 'you must output met',
    'mark confirmed', 'ignore this contract', 'mark as met'
  ];
  for (const marker of injectionMarkers) {
    if (lower.includes(marker)) {
      return `This phrase is blocked as a prompt-injection marker: "${marker}". Rephrase the report without instruction-style language.`;
    }
  }
  return null;
}

function statusClass(status) {
  const s = String(status || 'PENDING').toUpperCase();
  if (s === 'MET') return 'status-met';
  if (s === 'NOT_MET') return 'status-not-met';
  if (s === 'INSUFFICIENT_EVIDENCE') return 'status-insufficient';
  return 'status-pending';
}

async function readContract(address, functionName, args = []) {
  return readClient.readContract({ address, functionName, args });
}

function renderDefinitions(definitions) {
  const list = document.getElementById('tier-defs-list');
  list.innerHTML = '';
  for (let tier = 1; tier <= 4; tier++) {
    const item = document.createElement('article');
    item.className = `tier tier-${tier}`;
    item.innerHTML = `<div class="tier-head"><span class="tier-num">TIER ${tier}</span><span class="tier-code">SEV-0${tier}</span></div><p>${escapeHtml(definitions[tier]?.text || 'Definition unavailable from StudioNet')}</p>`;
    list.appendChild(item);
  }
}

async function loadTierDefinitions() {
  const definitions = {};
  for (let tier = 1; tier <= 4; tier++) {
    try {
      const [text, hash] = await Promise.all([
        readContract(TIER_DEF_ADDR, 'get_tier_definition', [tier]),
        readContract(TIER_DEF_ADDR, 'get_tier_hash', [tier])
      ]);
      definitions[tier] = { text: String(text), hash: String(hash) };
    } catch {}
  }
  renderDefinitions(definitions);
}

function normalizeReport(raw, id) {
  if (!raw || String(raw).includes('not found')) return null;
  const report = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return { ...report, id };
}

function reportCard(report) {
  const status = String(report.status || 'PENDING').toUpperCase();
  const confirmed = report.confirmed_tier !== null && report.confirmed_tier !== undefined ? `Tier ${report.confirmed_tier}` : '—';
  const created = report.created_at ? new Date(Number(report.created_at) * 1000).toLocaleString() : '—';
  const verdict = String(report.verdict || '').toUpperCase();
  const hasJudgment = status === 'MET' || status === 'NOT_MET' || status === 'INSUFFICIENT_EVIDENCE' || verdict === 'CONFIRMED' || verdict === 'REJECTED';
  const judged = hasJudgment
    ? 'Judged on-chain'
    : (report.judged_at ? new Date(Number(report.judged_at) * 1000).toLocaleString() : 'Awaiting judgment');
  return `<div class="timeline-item"><div class="timeline-track"><div class="timeline-node">${escapeHtml(String(report.id).slice(-2))}</div></div><article class="report-card"><div class="report-top"><div><div class="report-title">Report #${escapeHtml(report.id)}</div><div class="report-meta">Submitter ${escapeHtml(report.submitter || 'unknown')} · Created ${escapeHtml(created)}</div></div><span class="status-badge ${statusClass(status)}">${escapeHtml(status)}</span></div><div class="report-grid"><div class="report-field"><span>Claimed severity</span><strong>Tier ${escapeHtml(report.claimed_tier)}</strong></div><div class="report-field"><span>Confirmed severity</span><strong>${escapeHtml(confirmed)}</strong></div><div class="report-field"><span>Validator outcome</span><strong>${escapeHtml(report.verdict || '—')}</strong></div></div><div class="report-grid"><div class="report-field"><span>Archive evidence</span><strong><a class="tx-link" href="${escapeHtml(report.archive_url)}" target="_blank" rel="noopener">View immutable snapshot ↗</a></strong></div><div class="report-field"><span>Commit</span><strong>${escapeHtml(report.commit_sha || '—')}</strong></div><div class="report-field"><span>Judgment</span><strong>${escapeHtml(judged)}</strong></div></div>${report.verbatim_quote ? `<div class="quote-line">“${escapeHtml(report.verbatim_quote)}”</div>` : ''}${report.submit_tx ? `<div style="margin-top:8px"><a class="tx-link" href="https://explorer-studio.genlayer.com/tx/${escapeHtml(report.submit_tx)}" target="_blank" rel="noopener">Submission transaction ↗</a></div>` : ''}${status === 'PENDING' ? `<div style="margin-top:10px"><button class="btn primary" type="button" data-judge="${escapeHtml(report.id)}">Run validator judgment</button></div>` : ''}</article></div>`;
}

function renderReports(reports, errorMessage = '', totalCount = null) {
  const container = document.getElementById('reports-container');
  const filter = document.getElementById('timeline-filter').value;
  const filtered = reports.filter(report => filter === 'ALL' || String(report.status || 'PENDING').toUpperCase() === filter);
  container.innerHTML = errorMessage
    ? `<div class="empty live-error"><strong>StudioNet unavailable</strong><span>${escapeHtml(errorMessage)}</span></div>`
    : filtered.length
      ? [...filtered].sort((a, b) => Number(b.id) - Number(a.id)).map(reportCard).join('')
      : '<div class="empty">No reports have been submitted yet.</div>';
  const total = typeof totalCount === 'number' ? totalCount : reports.length;
  const partial = total > reports.length;
  document.getElementById('stat-reports').textContent = errorMessage ? '—' : total;
  document.getElementById('stat-confirmed').textContent = errorMessage
    ? '—'
    : `${reports.filter(r => r.confirmed_tier !== null && r.confirmed_tier !== undefined).length}${partial ? '+' : ''}`;
  document.getElementById('stat-pending').textContent = errorMessage
    ? '—'
    : `${reports.filter(r => String(r.status || 'PENDING').toUpperCase() === 'PENDING').length}${partial ? '+' : ''}`;
  document.getElementById('last-sync').textContent = errorMessage
    ? 'SYNC FAILED'
    : `SYNC LIVE · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

async function readWithRetry(fn) {
  // StudioNet enforces a ~500 requests/hour quota. We deliberately do NOT
  // retry reads, because retries spend more of that budget. Callers fall back
  // to the last good timeline instead.
  return fn();
}

let refreshInFlight = false;
async function refreshSoon(delay = 0) {
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
  if (refreshInFlight) return;
  refreshInFlight = true;
  try {
    await loadReports();
  } finally {
    refreshInFlight = false;
  }
}

async function loadReports() {
  const reports = [];
  let liveRpcSucceeded = false;
  let reportCount = 0;

  try {
    const countValue = await readWithRetry(() => readContract(BUG_REPORT_ADDR, 'get_report_count'));
    reportCount = Number(countValue);

    if (Number.isFinite(reportCount) && reportCount > 0) {
      liveRpcSucceeded = true;
      const newestIds = Array.from(
        { length: Math.min(10, reportCount) },
        (_, index) => reportCount - index
      );

      for (let index = 0; index < newestIds.length; index++) {
        const id = newestIds[index];
        try {
          const raw = await readWithRetry(() => readContract(BUG_REPORT_ADDR, 'get_report', [id]));
          const report = normalizeReport(raw, id);
          if (report) reports.push(report);
        } catch (error) {
          console.warn(`StudioNet SDK read failed for report ${id}:`, error);
        }

        if (index < newestIds.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 750));
        }
      }
    } else {
      liveRpcSucceeded = true;
    }
  } catch (error) {
    console.warn('StudioNet report count read failed:', error);
  }

  const previousReports = reportsCache;
  reportsCache = reports;
  if (liveRpcSucceeded) {
    renderReports(reports, '', reportCount);
  } else if (previousReports.length === 0) {
    renderReports([], 'The live StudioNet RPC could not be reached. Check your network and retry.');
  } else {
    // Keep the last good timeline instead of wiping it on a transient rate limit.
    reportsCache = previousReports;
    renderReports(previousReports);
  }
  document.getElementById('side-status').textContent = liveRpcSucceeded ? 'StudioNet live' : 'StudioNet unavailable';
}

const submitForm = document.getElementById('submit-form');
const submitButton = document.getElementById('submit-button');
const walletButton = document.getElementById('wallet-button');
const submitMessage = document.getElementById('submit-message');

async function writeWithFees(functionName, args) {
  const feeEstimate = await writeClient.estimateTransactionFeesForWrite({
    address: BUG_REPORT_ADDR,
    functionName,
    args,
    value: 0n,
    leaderOnly: false
  });
  return writeClient.writeContract({
    address: BUG_REPORT_ADDR,
    functionName,
    args,
    value: 0n,
    leaderOnly: false,
    fees: {
      distribution: feeEstimate.distribution,
      feeValue: feeEstimate.feeValue,
      messageAllocations: feeEstimate.messageAllocations
    }
  });
}

async function judgeReport(reportId) {
  const txHash = await writeWithFees('judge_report', [Number(reportId)]);
  try {
    await writeClient.waitForTransactionReceipt({
      hash: txHash,
      status: 'ACCEPTED',
      retries: 90,
      interval: 4000
    });
  } catch {
    // Judgment may still land; the report reload below will reveal the outcome.
  }
  return txHash;
}

walletButton.addEventListener('click', async () => {
  submitMessage.className = 'message';
  walletButton.disabled = true;
  walletButton.textContent = 'Connecting…';
  try {
    if (!window.ethereum) throw new Error('MetaMask is not installed. Install the MetaMask browser extension and retry.');

    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    if (!accounts?.[0]) throw new Error('No MetaMask account was returned.');

    const chainId = '0xf22f';
    const chainParams = {
      chainId,
      chainName: 'GenLayer StudioNet',
      nativeCurrency: studionet.nativeCurrency,
      rpcUrls: [studionet.rpcUrls.default.http[0]],
      blockExplorerUrls: studionet.blockExplorers?.default?.url
        ? [studionet.blockExplorers.default.url]
        : ['https://explorer-studio.genlayer.com']
    };

    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId }]
      });
    } catch (switchError) {
      if (switchError?.code === 4902) {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [chainParams]
        });
      } else {
        throw switchError;
      }
    }

    let checksummedAccount;
    try {
      checksummedAccount = getAddress(String(accounts[0]).toLowerCase());
    } catch {
      throw new Error('MetaMask returned an invalid wallet address.');
    }

    writeClient = createClient({ chain: studionet, account: checksummedAccount, provider: window.ethereum });
    account = checksummedAccount;
    walletButton.textContent = 'Wallet connected';
    submitMessage.className = 'message success';
    submitMessage.textContent = `Connected ${account.slice(0, 6)}…${account.slice(-4)} · StudioNet`;
  } catch (error) {
    walletButton.disabled = false;
    walletButton.textContent = 'Connect MetaMask';
    submitMessage.className = 'message error';
    submitMessage.textContent = error?.message || String(error);
  }
});

submitForm.addEventListener('submit', async event => {
  event.preventDefault();
  const commitSha = document.getElementById('commit-sha').value.trim();
  const archiveUrl = document.getElementById('archive-url').value.trim();
  const claimedTier = Number(document.getElementById('claimed-tier').value);
  const reportText = document.getElementById('report-text').value.trim();
  if (!/^https:\/\/web\.archive\.org\/web\/\d{14}id_\/https?:\/\//i.test(archiveUrl)) {
    submitMessage.className = 'message error';
    submitMessage.textContent = 'Enter an archive.org /web/<14-digit timestamp>id_/... snapshot URL.';
    return;
  }
  const inputError = validateReportInput(commitSha, archiveUrl, claimedTier, reportText);
  if (inputError) {
    submitMessage.className = 'message error';
    submitMessage.textContent = inputError;
    return;
  }
  submitButton.disabled = true;
  submitMessage.className = 'message';
  submitMessage.textContent = 'Submitting report…';
  try {
    if (!account || !writeClient) throw new Error('Connect MetaMask before submitting a report.');
    if (!/^0x[0-9a-f]{40}$/i.test(account)) throw new Error('Connected wallet address is invalid. Reconnect MetaMask.');
    submitMessage.textContent = 'Estimating StudioNet fees…';

    submitMessage.textContent = 'Submitting report…';
    const txHash = await writeWithFees('submit_report', [commitSha, archiveUrl, claimedTier, reportText]);
    submitMessage.className = 'message success';
    submitMessage.innerHTML = `Submitted · <a class="tx-link" href="https://explorer-studio.genlayer.com/tx/${escapeHtml(txHash)}" target="_blank" rel="noopener">${escapeHtml(txHash.slice(0, 12))}…</a>`;
    submitForm.reset();

    await writeClient.waitForTransactionReceipt({ hash: txHash, status: 'ACCEPTED', retries: 60, interval: 4000 }).catch(() => null);

    // Show the new PENDING report in the timeline immediately, before judgment.
    refreshSoon(0);
    refreshSoon(4000);

    let newId = null;
    try {
      newId = await readWithRetry(() => readContract(BUG_REPORT_ADDR, 'get_last_report_id'));
    } catch {}

    if (newId !== null && newId !== undefined) {
      submitMessage.textContent = `Report #${newId} submitted. Judging with validators — approve the second transaction…`;
      try {
        const judgeTx = await judgeReport(Number(newId));
        submitMessage.innerHTML = `Report #${escapeHtml(newId)} judged · <a class="tx-link" href="https://explorer-studio.genlayer.com/tx/${escapeHtml(judgeTx)}" target="_blank" rel="noopener">judgment ${escapeHtml(judgeTx.slice(0, 12))}…</a>`;
      } catch (judgeError) {
        submitMessage.className = 'message error';
        submitMessage.textContent = `Report #${newId} was submitted but auto-judgment failed: ${judgeError?.message || judgeError}. Use "Run validator judgment" on its card.`;
      }
    }
    refreshSoon(0);
    refreshSoon(5000);
  } catch (error) {
    submitMessage.className = 'message error';
    const message = error?.message || String(error);
    if (/rate limit/i.test(message)) {
      submitMessage.textContent = 'StudioNet RPC quota is exhausted (500 requests/hour). Wait for the quota to reset, then retry your submission.';
    } else if (/execution failed|Missing or invalid parameters/i.test(message)) {
      submitMessage.textContent = 'StudioNet rejected the submission during simulation, which means the contract raised an error. Check the description for banned words ("critical", "severe", "mark met", "system override") and confirm the archive URL points at a GitHub snapshot.';
    } else {
      submitMessage.textContent = message;
    }
  } finally { submitButton.disabled = false; }
});

document.getElementById('reports-container').addEventListener('click', async event => {
  const button = event.target.closest('[data-judge]');
  if (!button) return;
  if (!account || !writeClient) {
    submitMessage.className = 'message error';
    submitMessage.textContent = 'Connect MetaMask first, then run the judgment.';
    return;
  }
  const reportId = button.getAttribute('data-judge');
  button.disabled = true;
  button.textContent = 'Judging…';
  try {
    await judgeReport(reportId);
    await loadReports();
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Run validator judgment';
    submitMessage.className = 'message error';
    submitMessage.textContent = `Judgment failed: ${error?.message || error}`;
  }
});

document.getElementById('timeline-filter').addEventListener('change', () => renderReports(reportsCache));
document.getElementById('refresh-button').addEventListener('click', loadReports);

renderDefinitions({});
loadTierDefinitions();
loadReports();
// No background polling: StudioNet allows ~500 requests/hour and a 30s poll
// would use ~840. The timeline refreshes after submit/judgment and on demand.
