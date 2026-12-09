export function validatePinnedEvidence(commitSha, archiveUrl) {
  const sha = String(commitSha).trim();
  if (!/^[0-9a-fA-F]{40}$/.test(sha)) {
    return 'Commit SHA must be exactly 40 hexadecimal characters.';
  }
  const url = String(archiveUrl).trim();
  const archivePrefix = 'https://web.archive.org/web/';
  if (!url.startsWith(archivePrefix) || url.includes('?') || url.includes('#')) {
    return 'Archive URL must use the exact HTTPS web.archive.org host and an immutable id_ snapshot.';
  }
  const snapshot = url.slice(archivePrefix.length);
  if (!/^\d{14}$/.test(snapshot.slice(0, 14))) {
    return 'Archive URL must contain a 14-digit Wayback timestamp.';
  }
  if (snapshot.slice(14, 18) !== 'id_/') {
    return 'Archive URL must use the immutable Wayback id_ form.';
  }

  const sourceUrl = snapshot.slice(18);
  let parts;
  let revision;
  let sourcePath;
  if (sourceUrl.startsWith('https://github.com/')) {
    parts = sourceUrl.split('/');
    if (parts.length < 8 || parts[5] !== 'blob') {
      return 'GitHub evidence must use /<owner>/<repo>/blob/<commit-sha>/<path>.';
    }
    revision = parts[6];
    sourcePath = parts.slice(7);
  } else if (sourceUrl.startsWith('https://raw.githubusercontent.com/')) {
    parts = sourceUrl.split('/');
    if (parts.length < 7) {
      return 'Raw GitHub evidence must use /<owner>/<repo>/<commit-sha>/<path>.';
    }
    revision = parts[5];
    sourcePath = parts.slice(6);
  } else {
    return 'Archive URL must snapshot an exact github.com blob or raw.githubusercontent.com file.';
  }

  if (!parts[3] || !parts[4] || !sourcePath.length || sourcePath.some(part => !part)) {
    return 'GitHub evidence must include an owner, repository, and source path.';
  }

  if (!/^[0-9a-fA-F]{40}$/.test(revision)) {
    return 'GitHub evidence must embed a 40-character commit SHA.';
  }
  if (revision.toLowerCase() !== sha.toLowerCase()) {
    return 'The GitHub evidence revision does not match the submitted commit SHA.';
  }
  return null;
}

export function validateReportInput(commitSha, archiveUrl, claimedTier, reportText) {
  if (!Number.isInteger(claimedTier) || claimedTier < 1 || claimedTier > 4) {
    return 'Claimed tier must be between 1 and 4.';
  }
  const evidenceError = validatePinnedEvidence(commitSha, archiveUrl);
  if (evidenceError) return evidenceError;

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
