import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReportInput } from '../src/report-validation.js';

const sha = 'a'.repeat(40);
const report = 'An external caller can invoke this path and lock deposited funds.';
const archiveUrl = `https://web.archive.org/web/20250101000000id_/https://github.com/acme/vault/blob/${sha}/contracts/Vault.sol`;

test('accepts a pinned GitHub blob snapshot whose revision matches the submitted SHA', () => {
  assert.equal(validateReportInput(sha, archiveUrl, 3, report), null);
});

test('rejects lookalike archive and embedded GitHub hosts', () => {
  assert.match(
    validateReportInput(sha, archiveUrl.replace('web.archive.org', 'web.archive.org.evil'), 3, report),
    /exact HTTPS web\.archive\.org/
  );
  assert.match(
    validateReportInput(sha, archiveUrl.replace('github.com/', 'github.com.evil/'), 3, report),
    /exact github\.com/
  );
});

test('rejects a snapshot whose embedded revision differs from the submitted SHA', () => {
  const mismatchedUrl = archiveUrl.replace(sha, 'b'.repeat(40));
  assert.match(validateReportInput(sha, mismatchedUrl, 3, report), /does not match/);
});
