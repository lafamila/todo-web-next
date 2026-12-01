import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canCreateExternalMemoLink,
  canManageExternalMemoLinks,
  isExternalMemoLinksScopeCurrent,
  normalizeExternalServiceKey,
  replaceExternalMemoLink,
} from './externalMemoLinksPolicy.ts';
import type { ExternalMemoLinkInterface } from './types.ts';

const link = (id: string, createdAt: string): ExternalMemoLinkInterface => ({
  id,
  serviceKey: 'travel',
  resourceId: null,
  status: 'pending',
  createdAt,
  expiresAt: '2026-01-01T00:15:00Z',
  redeemedAt: null,
  revokedAt: null,
});

test('actor, memo and epoch must all match before adopting an async result', () => {
  const current = { accountId: 'account-a', memoId: 'memo-a', epoch: 3 };
  assert.equal(isExternalMemoLinksScopeCurrent(current, current), true);
  assert.equal(isExternalMemoLinksScopeCurrent({ ...current, accountId: 'account-b' }, current), false);
  assert.equal(isExternalMemoLinksScopeCurrent({ ...current, memoId: 'memo-b' }, current), false);
  assert.equal(isExternalMemoLinksScopeCurrent({ ...current, epoch: 2 }, current), false);
});

test('service keys are canonicalized and client validation follows the API shape', () => {
  assert.equal(normalizeExternalServiceKey(' Travel '), 'travel');
  assert.equal(canCreateExternalMemoLink({ serviceKey: 'travel-planner', busy: false }), true);
  assert.equal(canCreateExternalMemoLink({ serviceKey: '-travel', busy: false }), false);
  assert.equal(canCreateExternalMemoLink({ serviceKey: 'travel-', busy: false }), false);
  assert.equal(canCreateExternalMemoLink({ serviceKey: 'travel_plan', busy: false }), false);
  assert.equal(canCreateExternalMemoLink({ serviceKey: `a${'b'.repeat(62)}c`, busy: false }), true);
  assert.equal(canCreateExternalMemoLink({ serviceKey: `a${'b'.repeat(63)}c`, busy: false }), false);
  assert.equal(canCreateExternalMemoLink({ serviceKey: 'travel', busy: true }), false);
});

test('management is visible only for writable current normal memos on a canonical feature surface', () => {
  const allowed = {
    featureEnabled: true,
    canWrite: true,
    isBacklog: false,
    isViewingVersion: false,
    memoKind: 'memo' as const,
  };
  assert.equal(canManageExternalMemoLinks(allowed), true);
  assert.equal(canManageExternalMemoLinks({ ...allowed, featureEnabled: false }), false);
  assert.equal(canManageExternalMemoLinks({ ...allowed, canWrite: false }), false);
  assert.equal(canManageExternalMemoLinks({ ...allowed, isBacklog: true }), false);
  assert.equal(canManageExternalMemoLinks({ ...allowed, isViewingVersion: true }), false);
  assert.equal(canManageExternalMemoLinks({ ...allowed, memoKind: 'backlog' }), false);
});

test('new or refreshed links replace by id and remain newest first', () => {
  const result = replaceExternalMemoLink(
    [link('old', '2026-01-01T00:00:00Z'), link('same', '2026-01-02T00:00:00Z')],
    { ...link('same', '2026-01-03T00:00:00Z'), status: 'active' },
  );
  assert.deepEqual(result.map((item) => [item.id, item.status]), [
    ['same', 'active'],
    ['old', 'pending'],
  ]);
});
