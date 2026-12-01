'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import {
  ApiError,
  createExternalMemoLink,
  getExternalMemoLinks,
  revokeExternalMemoLink,
} from '@/lib/api';
import {
  canCreateExternalMemoLink,
  externalMemoLinkStatusLabel,
  isExternalMemoLinksScopeCurrent,
  normalizeExternalServiceKey,
  replaceExternalMemoLink,
  type ExternalMemoLinksScope,
} from '@/lib/externalMemoLinksPolicy';
import type { ExternalMemoLinkInterface } from '@/lib/types';

interface ExternalMemoLinksDialogProps {
  isOpen: boolean;
  memoId: string;
  memoTitle: string;
  accountId: string | null;
  onClose: () => void;
}

const formatTimestamp = (value: string | null): string | null => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? value : parsed.toLocaleString();
};

export function ExternalMemoLinksDialog({
  isOpen,
  memoId,
  memoTitle,
  accountId,
  onClose,
}: ExternalMemoLinksDialogProps) {
  const [links, setLinks] = useState<ExternalMemoLinkInterface[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [serviceKey, setServiceKey] = useState('');
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    linkId: string;
    key: string;
    serviceKey: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingIds, setRevokingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const scopeRef = useRef<ExternalMemoLinksScope>({ accountId, memoId, epoch: 1 });
  const requestAbortRef = useRef<AbortController | null>(null);
  const createAbortRef = useRef<AbortController | null>(null);
  const listRequestSequenceRef = useRef(0);
  const oneTimeSecretRef = useRef(oneTimeSecret);
  const inputRef = useRef<HTMLInputElement>(null);

  const updateScope = useCallback((next: ExternalMemoLinksScope) => {
    scopeRef.current = next;
  }, []);

  useEffect(() => {
    oneTimeSecretRef.current = oneTimeSecret;
  }, [oneTimeSecret]);

  const loadLinks = useCallback(async (captured: ExternalMemoLinksScope) => {
    requestAbortRef.current?.abort();
    createAbortRef.current?.abort();
    const controller = new AbortController();
    const requestSequence = ++listRequestSequenceRef.current;
    requestAbortRef.current = controller;
    setLoading(true);
    try {
      const response = await getExternalMemoLinks(captured.memoId, controller.signal);
      if (
        controller.signal.aborted ||
        requestSequence !== listRequestSequenceRef.current ||
        !isExternalMemoLinksScopeCurrent(captured, scopeRef.current)
      ) return;
      setLinks(response.links);
      const secret = oneTimeSecretRef.current;
      if (secret && response.links.find((link) => link.id === secret.linkId)?.status !== 'pending') {
        setOneTimeSecret(null);
        setCopyStatus(null);
      }
      setCanCreate(response.canCreate);
      setError(null);
    } catch (caught) {
      if (
        controller.signal.aborted ||
        requestSequence !== listRequestSequenceRef.current ||
        !isExternalMemoLinksScopeCurrent(captured, scopeRef.current)
      ) return;
      setError(caught instanceof Error ? caught.message : '외부 서비스 연결을 불러오지 못했습니다.');
    } finally {
      if (requestAbortRef.current === controller) requestAbortRef.current = null;
      if (
        requestSequence === listRequestSequenceRef.current &&
        isExternalMemoLinksScopeCurrent(captured, scopeRef.current)
      ) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const next = {
      accountId,
      memoId,
      epoch: scopeRef.current.epoch + 1,
    };
    requestAbortRef.current?.abort();
    listRequestSequenceRef.current += 1;
    updateScope(next);
    setLinks([]);
    setCanCreate(false);
    setServiceKey('');
    setOneTimeSecret(null);
    setCopyStatus(null);
    setError(null);
    setRevokingIds(new Set());
    setLoading(false);
    setCreating(false);
    if (isOpen) void loadLinks(next);
    return () => {
      requestAbortRef.current?.abort();
      createAbortRef.current?.abort();
    };
  }, [accountId, isOpen, loadLinks, memoId, updateScope]);

  useEffect(() => {
    if (!isOpen || loading) return;
    inputRef.current?.focus();
  }, [isOpen, loading]);

  const handleClose = useCallback(() => {
    if (creating) return;
    if (oneTimeSecret && !window.confirm('이 키는 닫은 뒤 다시 확인할 수 없습니다. 창을 닫을까요?')) return;
    requestAbortRef.current?.abort();
    listRequestSequenceRef.current += 1;
    setOneTimeSecret(null);
    setCopyStatus(null);
    onClose();
  }, [creating, oneTimeSecret, onClose]);

  const handleCreate = useCallback(async (event: FormEvent) => {
    event.preventDefault();
    if (!canCreateExternalMemoLink({ serviceKey, busy: creating })) return;
    const captured = { ...scopeRef.current };
    const normalizedServiceKey = normalizeExternalServiceKey(serviceKey);
    const controller = new AbortController();
    createAbortRef.current?.abort();
    createAbortRef.current = controller;
    setCreating(true);
    setError(null);
    setCopyStatus(null);
    try {
      const response = await createExternalMemoLink(
        captured.memoId,
        normalizedServiceKey,
        controller.signal,
      );
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) return;
      setLinks((current) => replaceExternalMemoLink(current, response.link));
      setOneTimeSecret({
        linkId: response.link.id,
        key: response.key,
        serviceKey: response.link.serviceKey,
      });
      setServiceKey('');
    } catch (caught) {
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) return;
      if (caught instanceof ApiError) {
        setError(caught.message);
        return;
      }
      const message = '키 발급 결과를 확인할 수 없습니다. 등록 대기 항목이 생겼다면 해제한 뒤 새 키를 발급하세요.';
      setError(message);
      // 응답 유실 뒤에도 서버에 pending link가 남을 수 있다. 키를 추측하지 않고 목록만 재조회한다.
      await loadLinks(captured);
      if (isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) setError(message);
    } finally {
      if (createAbortRef.current === controller) createAbortRef.current = null;
      if (isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) setCreating(false);
    }
  }, [creating, loadLinks, serviceKey]);

  const handleCopy = useCallback(async () => {
    const captured = { ...scopeRef.current };
    const key = oneTimeSecret?.key;
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current) || oneTimeSecretRef.current?.key !== key) return;
      setCopyStatus('클립보드에 복사했습니다.');
    } catch {
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current) || oneTimeSecretRef.current?.key !== key) return;
      setCopyStatus('자동 복사하지 못했습니다. 키를 직접 선택해 복사하세요.');
    }
  }, [oneTimeSecret]);

  const handleRevoke = useCallback(async (link: ExternalMemoLinkInterface) => {
    if (!window.confirm(`${link.serviceKey} 서비스 연결을 해제할까요? 발급한 키와 연결 자격증명이 즉시 폐기됩니다.`)) return;
    const captured = { ...scopeRef.current };
    setRevokingIds((current) => new Set(current).add(link.id));
    setError(null);
    try {
      await revokeExternalMemoLink(captured.memoId, link.id);
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) return;
      if (oneTimeSecretRef.current?.linkId === link.id) {
        setOneTimeSecret(null);
        setCopyStatus(null);
      }
      await loadLinks(captured);
    } catch (caught) {
      if (!isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) return;
      setError(caught instanceof Error ? caught.message : '외부 서비스 연결을 해제하지 못했습니다.');
    } finally {
      if (isExternalMemoLinksScopeCurrent(captured, scopeRef.current)) {
        setRevokingIds((current) => {
          const next = new Set(current);
          next.delete(link.id);
          return next;
        });
      }
    }
  }, [loadLinks]);

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="외부 서비스와 연결" size="lg">
      <div className="space-y-5 text-sm text-gray-700" data-external-memo-links data-memo-id={memoId}>
        <p className="leading-6">
          <strong className="text-gray-900">{memoTitle}</strong> 메모를 다른 서비스의 개념과 연결합니다.
          연결된 서비스는 같은 계정으로 이 메모를 읽고 수정할 수 있습니다.
        </p>

        {error && (
          <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-red-700" role="alert">
            {error}
          </div>
        )}

        {oneTimeSecret && (
          <section
            className="rounded border border-blue-300 bg-blue-50 p-3"
            aria-labelledby="external-link-key-heading"
            data-one-time-external-link-key
            data-link-id={oneTimeSecret.linkId}
          >
            <h3 id="external-link-key-heading" className="font-semibold text-gray-900">
              {oneTimeSecret.serviceKey}에 등록할 일회성 연결 키
            </h3>
            <p className="mt-1 leading-5 text-gray-700">
              대상 서비스에 지금 등록하세요. 키는 15분 뒤 만료되며 이 창을 닫으면 다시 확인할 수 없습니다.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                readOnly
                value={oneTimeSecret.key}
                aria-label="외부 서비스 연결 키"
                className="min-w-0 flex-1 rounded border border-gray-400 bg-white px-3 py-2 font-mono text-sm text-gray-900"
                onFocus={(event) => event.currentTarget.select()}
              />
              <button type="button" className="todo-action-button" onClick={() => void handleCopy()}>
                키 복사
              </button>
            </div>
            {copyStatus && <p className="mt-2" role="status" aria-live="polite">{copyStatus}</p>}
          </section>
        )}

        <form className="space-y-2" onSubmit={(event) => void handleCreate(event)}>
          <label htmlFor="external-service-key" className="block font-medium text-gray-900">
            대상 서비스 키
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              id="external-service-key"
              value={serviceKey}
              onChange={(event) => setServiceKey(event.target.value)}
              placeholder="예: travel"
              autoComplete="off"
              spellCheck={false}
              maxLength={64}
              disabled={loading || creating || Boolean(oneTimeSecret) || !canCreate}
              className="min-w-0 flex-1 rounded border border-gray-300 px-3 py-2 text-base text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
            />
            <button
              type="submit"
              className="todo-action-button"
              disabled={!canCreate || !canCreateExternalMemoLink({
                serviceKey,
                busy: loading || creating || Boolean(oneTimeSecret),
              })}
            >
              {creating ? '키 발급 중…' : '연결 키 발급'}
            </button>
          </div>
          <p className="text-xs leading-5 text-gray-500">
            소문자 영문·숫자·하이픈만 사용할 수 있습니다. 같은 서비스에도 여러 개의 연결 키를 발급할 수 있습니다.
            현재 키를 대상 서비스에 등록한 뒤 새로 고침하면 다음 키를 발급할 수 있습니다.
          </p>
        </form>

        <section aria-labelledby="external-links-heading">
          <div className="flex items-center justify-between gap-3">
            <h3 id="external-links-heading" className="font-semibold text-gray-900">발급·연결 내역</h3>
            <button
              type="button"
              className="todo-action-button todo-action-button--secondary"
              disabled={loading}
              onClick={() => void loadLinks({ ...scopeRef.current })}
            >
              새로 고침
            </button>
          </div>
          {loading ? (
            <p className="mt-3 text-gray-500" role="status">연결 내역을 불러오는 중입니다…</p>
          ) : links.length === 0 ? (
            <p className="mt-3 rounded border border-gray-200 px-3 py-4 text-gray-500">아직 외부 연결이 없습니다.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {links.map((link) => {
                const revoking = revokingIds.has(link.id);
                const statusAt = link.revokedAt ?? link.redeemedAt ?? link.expiresAt;
                return (
                  <li
                    key={link.id}
                    className="rounded border border-gray-200 p-3"
                    data-external-link-id={link.id}
                    data-external-link-status={link.status}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-gray-900">{link.serviceKey}</strong>
                          <span className="whitespace-nowrap rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                            {externalMemoLinkStatusLabel[link.status]}
                          </span>
                        </div>
                        {link.resourceId && (
                          <p className="mt-1 break-all text-xs text-gray-500">대상 식별자: {link.resourceId}</p>
                        )}
                        <p className="mt-1 text-xs text-gray-500">
                          발급 {formatTimestamp(link.createdAt)}
                          {statusAt ? ` · 상태 변경 ${formatTimestamp(statusAt)}` : ''}
                        </p>
                      </div>
                      {link.status !== 'revoked' && (
                        <button
                          type="button"
                          className="todo-action-button todo-action-button--danger"
                          disabled={revoking}
                          onClick={() => void handleRevoke(link)}
                        >
                          {revoking ? '해제 중…' : '연결 해제'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
