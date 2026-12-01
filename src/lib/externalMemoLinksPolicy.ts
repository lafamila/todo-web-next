import type { ExternalMemoLinkInterface } from './types';

export interface ExternalMemoLinksScope {
  accountId: string | null;
  memoId: string;
  epoch: number;
}

export function isExternalMemoLinksScopeCurrent(
  captured: ExternalMemoLinksScope,
  current: ExternalMemoLinksScope,
): boolean {
  return captured.accountId === current.accountId &&
    captured.memoId === current.memoId &&
    captured.epoch === current.epoch;
}

export function normalizeExternalServiceKey(value: string): string {
  return value.trim().toLowerCase();
}

export function canCreateExternalMemoLink(input: {
  serviceKey: string;
  busy: boolean;
}): boolean {
  const serviceKey = normalizeExternalServiceKey(input.serviceKey);
  return !input.busy && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(serviceKey);
}

export function canManageExternalMemoLinks(input: {
  featureEnabled: boolean;
  canWrite: boolean;
  isBacklog: boolean;
  isViewingVersion: boolean;
  memoKind: 'memo' | 'backlog' | undefined;
}): boolean {
  return input.featureEnabled &&
    input.canWrite &&
    !input.isBacklog &&
    !input.isViewingVersion &&
    (input.memoKind ?? 'memo') === 'memo';
}

export function replaceExternalMemoLink(
  links: ExternalMemoLinkInterface[],
  next: ExternalMemoLinkInterface,
): ExternalMemoLinkInterface[] {
  return [next, ...links.filter((link) => link.id !== next.id)]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id));
}

export const externalMemoLinkStatusLabel: Record<ExternalMemoLinkInterface['status'], string> = {
  pending: '등록 대기',
  active: '연결됨',
  expired: '키 만료',
  revoked: '해제됨',
  stale: '원본 위치 변경',
};
