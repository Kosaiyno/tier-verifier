import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSuccessfulAcceptedReceipt,
  reportIdFromSubmissionReceipt
} from '../src/transaction-receipt.js';

function acceptedReceipt(reportId, status = 'ACCEPTED', execution = 'FINISHED_WITH_RETURN') {
  return {
    status_name: status,
    txExecutionResultName: execution,
    consensus_data: {
      leader_receipt: [{
        result: {
          status: 'return',
          payload: { readable: String(reportId) }
        }
      }]
    }
  };
}

test('extracts the report ID from its own successful accepted receipt', () => {
  assert.equal(reportIdFromSubmissionReceipt(acceptedReceipt(12)), '12');
});

test('keeps concurrent submissions bound to their respective receipts', () => {
  const firstSubmission = acceptedReceipt(12);
  const secondSubmission = acceptedReceipt(13);

  assert.equal(reportIdFromSubmissionReceipt(firstSubmission), '12');
  assert.equal(reportIdFromSubmissionReceipt(secondSubmission), '13');
});

test('accepts a successful judgment receipt and rejects unsuccessful receipts', () => {
  assert.doesNotThrow(() => assertSuccessfulAcceptedReceipt(acceptedReceipt(12), 'Judgment'));
  assert.throws(
    () => assertSuccessfulAcceptedReceipt(acceptedReceipt(12, 'REJECTED'), 'Judgment'),
    /did not complete successfully/
  );
  assert.throws(
    () => assertSuccessfulAcceptedReceipt(acceptedReceipt(12, 'ACCEPTED', 'REVERTED'), 'Judgment'),
    /did not complete successfully/
  );
});

test('does not start judgment if submission failed or its receipt lacks a report ID', () => {
  assert.throws(
    () => reportIdFromSubmissionReceipt(acceptedReceipt(12, 'REJECTED')),
    /did not complete successfully/
  );
  assert.throws(
    () => reportIdFromSubmissionReceipt({ ...acceptedReceipt(12), consensus_data: {} }),
    /did not contain exactly one valid report ID/
  );
});
