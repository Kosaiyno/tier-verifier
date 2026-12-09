# Exploit Root-Cause & Tier Verifier

**Confirmation-only severity verification on GenLayer StudioNet.** Security researchers point AI validators at an immutable archive of pinned contract code and ask one narrow question: *does this code contain a flaw that matches the claimed severity tier's frozen definition?* Validators independently fetch the evidence, quote the exact code, and permanently record `MET` / `NOT_MET` / `INSUFFICIENT_EVIDENCE`. No money moves in this version.

- **Network:** GenLayer StudioNet (Chain ID `61999`)
- **RPC:** `https://studio.genlayer.com/api`
- **Explorer:** `https://explorer-studio.genlayer.com`
- **GenVM runner:** `py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6`

## Deployed contracts

| Contract | Address | Deploy tx |
|---|---|---|
| `TierDefinitions` | `0x204EA9E49E9e42e6Cd8357Eb6106F3E5Af9D389F` | `0xd8fffeb90f758d5fe93907cc64d84ec9536d83b78ca67ff5f7e838e6ba0a53f0` |
| `BugReport` | `0xef0fDda7FA2831C2043F8c2B3E613F123fC52799` | `0xbbd47dc5bece693ce119121bb1f99505f840888bb1aca21dda9303c65d0654aa` |
| Wiring (`BugReport.set_tier_definitions_address`) | — | `0x0277c0eaebe36c9985ee3efb7231ef7946afd6b69b509ec56c79fcbe2e99d689` |

Canonical addresses live in [`deploy/deployed_contracts.json`](deploy/deployed_contracts.json).

## Why this exists

Bug-bounty severity is subjective and inconsistently enforced. A payout depends on whether a reviewer agrees that a flaw is "critical" or "high". This project separates two things:

1. **Does the flaw exist in the pinned code?** — judged against a verbatim archive of the code.
2. **Does it match a fixed tier definition?** — judged against a hash-frozen rubric.

The LLM never decides an amount. It returns one of three fixed outcomes plus a quote. Deterministic Python maps that to a permanent on-chain record.

## Architecture

```
 Researcher                     GenLayer validators (N)                 On-chain state
     │                                   │                                  │
     │ submit_report(commit,             │                                  │
     │   archive.org id_ URL,            │                                  │
     │   claimed_tier, report) ─────────▶│ 1. reject vague / injection      │
     │                                   │    markers deterministically     │
     │                                   │ 2. store PENDING report ─────────▶ TreeMap[id]
     │                                   │                                  │
     │ judge_report(id) ────────────────▶│ 3. each validator fetches the    │
     │                                   │    same archive.org id_ snapshot │
     │                                   │ 4. extracts code around report   │
     │                                   │    keywords (bounded)            │
     │                                   │ 5. LLM returns STRICT JSON:      │
     │                                   │    {outcome, quote, rationale}   │
     │                                   │ 6. validators re-check the quote │
     │                                   │    against their own fetch       │
     │                                   │ 7. consensus on one narrow Q ────▶ MET / NOT_MET /
     │                                   │                                  │   INSUFFICIENT_EVIDENCE
     │                                   │                                  │
```

**One judgment per transaction.** The question is always:

> *Does this pinned code contain a flaw matching Tier X's definition, as described in this report?*

## Data flow / state

- `TierDefinitions` stores four frozen definitions and their SHA-256 hashes. Once frozen, they cannot change.
- `BugReport` stores each report as JSON in a `TreeMap[u256, str]` with a sequential `last_report_id`.
- Report lifecycle: `PENDING → MET | NOT_MET | INSUFFICIENT_EVIDENCE`. Verdict is `CONFIRMED` or `REJECTED`. There is no time-based fallback because GenLayer contracts do not expose a trusted clock; reports remain pending until judgment succeeds.

## Evidence model

Validators can reach `web.archive.org` from StudioNet (proven with a live network probe). Raw GitHub and Wikipedia `?oldid=` were **unreachable**, so the design pins archive.org `id_` snapshots — an immutable third-party copy of the code at a specific time.

## Design rules enforced

| Rule | Where |
|---|---|
| LLM never sets amounts/payouts | No payout code exists; output is a fixed enum |
| One narrow judgment per tx | `judge_report` asks a single boolean-style question |
| Verbatim quote + validator re-check | Leader returns quote; each validator verifies it |
| Immutable evidence | archive.org `id_` URL is required and validated |
| Vague inputs rejected up front | Length checks + banned vague terms in `submit_report` |
| Deadline + deterministic fallback | Timestamp-independent fallback to `INSUFFICIENT_EVIDENCE` |
| Prompt injection blocked | Deterministic marker scan on report text and fetched content |
| No money moves | Confirmation-only |

## Verify it yourself

```bash
npm run verify:proof
```

This re-reads the live StudioNet chain and checks: both contracts exist, tier definitions and hashes match the manifest, tier definitions are frozen, and each demo report's on-chain status/verdict/confirmed tier matches [`deploy/demo_cases.json`](deploy/demo_cases.json). It is rate-limit aware (StudioNet allows ~30 requests/minute).

## Pinned and historical demo results

| Case | Claim | Expected | Actual |
|---|---|---|---|
| 1 | Parity `initWallet` is a permissionless fund-drain flaw (Tier 3, pinned source) | `MET` | `MET` ✅ |
| 5 | Same Parity flaw over-claimed as Tier 1 (pinned source) | `NOT_MET` | `NOT_MET` ✅ |
| 4 | Historical prompt-injection attempt | blocked before broadcast | blocked ✅ |

Cases 2, 3, 4, 6, and 7 are historical demo entries whose original evidence URLs used tags/branches or placeholder revisions. They are marked `LEGACY_UNPINNED` in [`deploy/demo_cases.json`](deploy/demo_cases.json) and are not replayable as recorded under the current evidence rules. Case 4 includes a separate valid pinned replay input, and the prompt-injection regression test exercises it. The live proof verifier still checks legacy on-chain outcomes, not their historical source integrity.

Details and transaction hashes: [`deploy/demo_cases.json`](deploy/demo_cases.json).

## Frontend

A read-only console plus MetaMask submission flow lives in `frontend/`. It reads verdicts, quotes, evidence links, and report status without a wallet. Connecting MetaMask enables submission only.

```bash
cd frontend
npm install
npm run dev      # local dev
npm run build    # production bundle in frontend/dist
```

> **Fixed bug:** Earlier builds passed a bare address **string** as `account` to `writeContract`, which overrides the SDK's normalized `{ address, type: 'json-rpc' }` and produced viem's `Address "undefined" is invalid`. The submit flow now lets the client's normalized account handle signing.

## Repository layout

```
contracts/
  tier_definitions.py   frozen tier rubric + hashes
  bug_report.py         submit / judge
scripts/
  deploy_tier_defs.js   deploy TierDefinitions
  deploy_bug_report.js  deploy BugReport
  setup.js              set + freeze tiers
  wire.js               wire BugReport → TierDefinitions
  verify_proof.js       npm run verify:proof
  demo.js               end-to-end demo runner
deploy/
  deployed_contracts.json
  proof.json            deployment + frozen-state manifest
  demo_cases.json       live demo evidence
  report_snapshot.json  live report state at snapshot
frontend/               Vite read-only console + MetaMask submit
docs/
  tutorial.md           step-by-step build walkthrough
  demo-script.md        2-minute demo narration
  portal-fields.md      draft Portal submission fields
```

## Limitations (honest)

- Confirmation-only; no payout logic.
- Two demo cases use placeholder commit SHAs; the authoritative evidence is the archive.org snapshot URL, which validators actually fetch.
- One demo judge transaction hash was not retained; on-chain report state is the proof.
- The MET case uses an archive.org snapshot of a GitHub **blob** page (HTML-wrapped), not a raw file.
- Not independently audited; StudioNet demo only.
