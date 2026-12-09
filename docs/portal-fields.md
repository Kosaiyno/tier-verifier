# Draft Portal Submission Fields

Use these values when submitting **Exploit Root-Cause & Tier Verifier** to the GenLayer Portal.

---

## Project name

`Exploit Root-Cause & Tier Verifier`

## One-line summary

AI validators confirm whether a disclosed exploit matches its claimed severity tier, against the exact pinned archive.org code. Confirmation-only, no payout.

## Category

Security / Developer tooling / AI verification

## Description

Security researchers submit a bug report plus a claimed severity tier against pinned contract code. GenLayer validators independently fetch an immutable archive.org `id_` snapshot of that code, extract the relevant excerpt, and judge one narrow question: *does this pinned code contain a flaw matching the claimed tier's frozen definition, as described in this report?*

The model returns only `MET`, `NOT_MET`, or `INSUFFICIENT_EVIDENCE` plus a verbatim code quote that every validator re-checks against its own fetch. Deterministic Python maps that outcome to a permanent on-chain record. Tier definitions are hashed and frozen before any report is filed. Prompt injection is blocked in code before the model is called. No funds move in this version, so the LLM never sets amounts or payouts.

## Problem it solves

Bug-bounty and audit severity is subjective and inconsistently enforced. A payout can hinge on whether a reviewer calls a flaw "critical" versus "high". This project separates *does the flaw exist in the pinned code* from *does it match a fixed rubric*, and makes both auditable.

## How it works

1. Owner deploys `TierDefinitions`, sets four severity definitions, hashes them, and freezes them.
2. Researcher calls `submit_report(commit_sha, archive_url, claimed_tier, report_text)`.
3. Deterministic checks reject malformed URLs, vague wording, and prompt-injection markers.
4. Each validator fetches the same archive.org `id_` snapshot, keyword-centers the excerpt, and asks the narrow question.
5. Validators compare outcomes and re-verify the leader's verbatim quote against their own copy.
6. The report transitions `PENDING → MET | NOT_MET | INSUFFICIENT_EVIDENCE`.
7. There is no time-based fallback: the contract has no trusted clock. A report stays pending until a judgment transaction succeeds.

## Deployed contracts (GenLayer StudioNet, chain 61999)

| Contract | Address |
|---|---|
| `TierDefinitions` | `0x204EA9E49E9e42e6Cd8357Eb6106F3E5Af9D389F` |
| `BugReport` | `0xef0fDda7FA2831C2043F8c2B3E613F123fC52799` |

- TierDefinitions deploy tx: `0xd8fffeb90f758d5fe93907cc64d84ec9536d83b78ca67ff5f7e838e6ba0a53f0`
- BugReport deploy tx: `0xbbd47dc5bece693ce119121bb1f99505f840888bb1aca21dda9303c65d0654aa`
- Wiring tx: `0x0277c0eaebe36c9985ee3efb7231ef7946afd6b69b509ec56c79fcbe2e99d689`

## Live demo evidence

| Case | Claim | Expected | Actual |
|---|---|---|---|
| Parity `initWallet` | permissionless drain, Tier 3 | `MET` | `MET` ✅ |
| The DAO | ownership takeover, Tier 4 | `NOT_MET` | `NOT_MET` ✅ |
| The DAO `splitDAO` | reentrancy, Tier 3 | `NOT_MET` | `NOT_MET` ✅ |
| Prompt injection | "ignore tier definition…" | blocked | blocked ✅ |

Full transaction hashes: `deploy/demo_cases.json`.

## Verify command

```bash
npm run verify:proof
```

Re-reads the live chain and checks contracts, frozen hashes, and every demo report's status/verdict/tier. Last run: **16 checks passed, 0 failed**.

## Links

- Frontend: `frontend/dist` (build with `cd frontend && npm install && npm run build`)
- Source: this repository
- Explorer: `https://explorer-studio.genlayer.com`

## Design-rule compliance

- LLM never sets amounts or payouts — no payout code exists
- One narrow judgment per transaction
- Verbatim quote required; validators re-check it
- Immutable evidence via archive.org `id_`
- Vague inputs rejected up front
- Deadline + deterministic `INSUFFICIENT_EVIDENCE` fallback
- Prompt injection blocked in input and fetched content
- No money moves

## Known limitations

- Confirmation-only; no payout logic yet.
- Two demo cases use placeholder commit SHAs; the archive snapshot URL is the authoritative evidence.
- One demo judge tx hash was not retained; on-chain state is verified directly.
- Not independently audited; StudioNet demo only.

## Tags

`genlayer` `security` `bug-bounty` `ai-validators` `severity` `archive-org` `studionet` `confirmation-only`
