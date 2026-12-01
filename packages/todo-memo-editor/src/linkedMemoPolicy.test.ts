import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LinkedMemoConflictError,
  applyLinkedMemoSaveResult,
  isCurrentLinkedMemoRequest,
  isLinkedMemoConflict,
} from './linkedMemoPolicy.ts';

const saved = { id: 'memo-1', title: '계획', content: 'saved', revision: 'r2' };

test('late responses are isolated by target and epoch', () => {
  assert.equal(isCurrentLinkedMemoRequest(
    { targetKey: 'trip-a', epoch: 1 },
    { targetKey: 'trip-b', epoch: 2 },
  ), false);
  assert.equal(isCurrentLinkedMemoRequest(
    { targetKey: 'trip-b', epoch: 2 },
    { targetKey: 'trip-b', epoch: 2 },
  ), true);
});

test('save result preserves edits typed while the save was pending', () => {
  assert.deepEqual(applyLinkedMemoSaveResult({
    submittedContent: 'saved', currentContent: 'typed later', response: saved,
  }), { document: saved, content: 'typed later' });
  assert.deepEqual(applyLinkedMemoSaveResult({
    submittedContent: 'saved', currentContent: 'saved', response: saved,
  }), { document: saved, content: 'saved' });
});

test('conflicts use an explicit typed error and safe structural fallback', () => {
  assert.equal(isLinkedMemoConflict(new LinkedMemoConflictError()), true);
  assert.equal(isLinkedMemoConflict({ status: 409 }), true);
  assert.equal(isLinkedMemoConflict({ code: 'revision_conflict' }), true);
  assert.equal(isLinkedMemoConflict(new Error('offline')), false);
});
