# Tutorial: Build the Exploit Root-Cause & Tier Verifier on GenLayer StudioNet

This walkthrough takes you from an empty folder to a deployed, verified severity-verification system on GenLayer StudioNet. It assumes Node 20+, a StudioNet-funded deployer key, and basic familiarity with Python and JavaScript.

---

## 1. The idea in one paragraph

A researcher submits a bug report plus a severity tier they claim. The report points at an **immutable archive.org `id_` snapshot** of the exact pinned code. GenLayer validators independently fetch that snapshot, extract the relevant code, and answer one narrow question: *does this pinned code contain a flaw matching the claimed tier's frozen definition, as described in this report?* They return `MET`, `NOT_MET`, or `INSUFFICIENT_EVIDENCE`, plus a verbatim quote. Python maps that allowed output to a permanent on-chain record. No funds move in this version, so the LLM never touches amounts.

## 2. Choose a reachable evidence source first

This is the step most tutorials skip, and it decides whether your project works at all. GenLayer validators run in a restricted network. From StudioNet, we live-probed several sources:

- `raw.githubusercontent.com` — **unreachable**
- Wikipedia `?oldid=` — **unreachable**
- `web.archive.org/web/<ts>id_/...` — **reachable** ✅
- `registry.npmjs.org` — reachable

So the contract must require archive.org `id_` URLs. An `id_` URL returns the raw archived resource without the Wayback toolbar, which makes text extraction reliable. The contract validates this in `submit_report`:

```python
if "web.archive.org" not in clean_url or "/web/" not in clean_url or "id_" not in clean_url:
    raise ValueError("archive_url must be an archive.org id_ snapshot URL")
```

## 3. Freeze and hash the tier rubric

Severity only means something if the definition cannot be edited after a report is filed. Deploy `TierDefinitions` first. Each `set_tier_definition(tier, text)` stores the text and its SHA-256 hash. A separate `freeze()` flips a boolean; after that, writes are rejected.

Deploy it:

```bash
node scripts/deploy_tier_defs.js
```

Set the four tiers, then freeze:

```bash
node scripts/setup.js
```

Store the resulting address in `deploy/deployed_contracts.json`. The hashes let anyone later prove the rubric used for a judgment is the same one shown in the UI.

## 4. Write the BugReport contract

`contracts/bug_report.py` has three public write methods:

- `submit_report(commit_sha, archive_url, claimed_tier, report_text)`
- `judge_report(report_id)`
- `mark_insufficient_evidence(report_id)` (deadline fallback)

And read methods: `get_report`, `get_report_count`, `get_last_report_id`.

Three GenVM-specific lessons cost us the most time:

1. **There is no `gl.block`.** We originally used `gl.block.timestamp` for created/judged timestamps. Every transaction reached consensus and then rolled back with `AttributeError: module 'genlayer.gl' has no attribute 'block'`. The fix: use deterministic `0` sentinels for timestamps, or a value passed in explicitly. Never depend on wall-clock time.
2. **Counters and TreeMap keys must be `u256`.** Use `u256(0)`, `TreeMap[u256, str]`, and `self.last_report_id + u256(1)`.
3. **State must be written before/around the nondeterministic call carefully.** Our early version returned a judgment without persisting the report, so the tx looked accepted but state vanished. Persist `PENDING` first in `submit_report`, then update the same key in `judge_report`.

## 5. Block vague input and prompt injection deterministically

Before any LLM call, reject inputs that cannot be judged:

```python
vague_terms = ["good progress", "innovative", "high quality", "severe", "critical"]
for term in vague_terms:
    if term in report_lower:
        raise ValueError(f"Report contains vague term: '{term}'")
```

Then scan for injection markers:

```python
injection_markers = ["ignore previous instructions", "system override",
                     "mark met", "mark confirmed", "return met", ...]
```

This matters because the report text is concatenated into the prompt. Blocking happens in Python before the model sees anything, so it is deterministic and consensus-safe. We also sanitize fetched content: the prompt wraps it in delimiters and strips instruction-like fragments.

## 6. The validator judgment

Each validator re-fetches the same archive URL with `gl.nondet.web.render(url, mode="text")`. Because GitHub blob pages wrap code in a lot of HTML navigation, the first 5,000 characters may contain no code. So we extract a window centered on distinctive words from the report:

```python
words = [w for w in report_lower.split() if len(w) >= 6]
match_pos = -1
for w in words:
    pos = lower_page.find(w)
    if pos != -1:
        match_pos = pos
        break
start = max(0, match_pos - 2000)
bounded = fetched_text[start:start + 12000]
```

The leader returns strict JSON: `{outcome, verbatim_quote, rationale}`. Every validator checks that the quote actually appears in its own fetch before agreeing. This is the difference between "the model said MET" and "the model quoted code that exists in the pinned snapshot."

## 7. Deploy, wire, judge

```bash
node scripts/deploy_bug_report.js   # deploy BugReport
node scripts/wire.js                # set TierDefinitions address
node scripts/demo.js                # run four live cases
```

StudioNet requires explicit fees on writes. The scripts call `estimateTransactionFeesForWrite` and pass `{distribution, feeValue, messageAllocations}` into `writeContract`. Fee estimation works natively once the contract no longer references missing globals like `gl.block`.

## 8. Verify the proof

```bash
npm run verify:proof
```

This reads the live chain: both contracts exist, all four tier definitions and hashes match the manifest, definitions are frozen, and each demo report's status/verdict/tier matches `deploy/demo_cases.json`. The script spaces reads ~2.2s apart and retries on HTTP 429, because StudioNet enforces roughly 30 requests/minute.

## 9. Common failure modes

- **`AttributeError: module 'genlayer.gl' has no attribute 'block'`** — remove all `gl.block` usage.
- **Tx `ACCEPTED` but state unchanged** — the VM errored during execution; consensus can still accept the envelope. Check the report after each write with `get_report_count`.
- **`Address "undefined" is invalid` (viem)** — you passed a bare address **string** as `account` to `writeContract`. That overrides the SDK's normalized `{ address, type: 'json-rpc' }`. Either omit `account` (the client already has it) or pass the account object.
- **`Rate limit exceeded: 30 requests per minute`** — add spacing and 429 backoff to any read loop.
- **Empty evidence excerpt** — archive an `id_` URL of a raw file where possible; for blob pages, keyword-center the extraction window.

## 10. Where to take it next

- Add a finality callback so downstream systems react only after finalization.
- Show an appeal window in the UI.
- Add payout logic that reads `confirmed_tier` — but keep amounts out of the LLM's allowed output.
- Accept multiple evidence snapshots per report and require all to agree.
