export function assertSuccessfulAcceptedReceipt(receipt, operation) {
  const status = receipt?.status_name ?? receipt?.statusName ?? receipt?.status;
  const execution = receipt?.txExecutionResultName ?? receipt?.tx_execution_result_name;
  if (!['ACCEPTED', 'FINALIZED'].includes(status) || execution !== 'FINISHED_WITH_RETURN') {
    throw new Error(`${operation} transaction did not complete successfully (status: ${status ?? 'unknown'}, execution: ${execution ?? 'unknown'}).`);
  }
}

export function reportIdFromSubmissionReceipt(receipt) {
  assertSuccessfulAcceptedReceipt(receipt, 'Report submission');

  const leaderReceipts = receipt?.consensus_data?.leader_receipt
    ?? receipt?.consensusData?.leader_receipt;
  const entries = Array.isArray(leaderReceipts)
    ? leaderReceipts
    : leaderReceipts
      ? [leaderReceipts]
      : [];
  const returnedValues = entries
    .map(entry => entry?.result)
    .filter(result => result?.status === 'return')
    .map(result => result?.payload?.readable)
    .filter(value => typeof value === 'string')
    .map(value => value.trim().replace(/^"(\d+)"$/, '$1'))
    .filter(value => /^\d+$/.test(value));

  if (returnedValues.length !== 1 || BigInt(returnedValues[0]) <= 0n) {
    throw new Error('The accepted submission receipt did not contain exactly one valid report ID.');
  }
  return returnedValues[0];
}
