'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TodoMemoEditor } from './TodoMemoEditor.js';
import {
  applyLinkedMemoSaveResult,
  isCurrentLinkedMemoRequest,
  isLinkedMemoConflict,
  type LinkedMemoAdapter,
  type LinkedMemoDocument,
} from './linkedMemoPolicy.js';

export interface LinkedMemoViewProps {
  targetKey: string;
  adapter: LinkedMemoAdapter;
  readOnly?: boolean;
  className?: string;
  resolveAttachmentImageUrl?: (attachmentId: string) => string | undefined;
  confirmDiscard?: () => boolean | Promise<boolean>;
  onDocumentChange?: (document: LinkedMemoDocument) => void;
  /** Host가 route 전환을 막거나 dirty draft를 저장할 수 있는 신호. */
  onDirtyChange?: (dirty: boolean) => void;
  /** dirty 전환이 거절됐을 때 host URL/selection을 되돌리는 데 사용한다. */
  onTargetChangeBlocked?: (requestedTargetKey: string) => void;
}

type ViewStatus = 'loading' | 'ready' | 'saving' | 'error' | 'conflict';

export function LinkedMemoView({
  targetKey,
  adapter,
  readOnly,
  className,
  resolveAttachmentImageUrl,
  confirmDiscard,
  onDocumentChange,
  onDirtyChange,
  onTargetChangeBlocked,
}: LinkedMemoViewProps) {
  const requestedProps = useMemo<LinkedMemoViewProps>(() => ({
    targetKey,
    adapter,
    readOnly,
    className,
    resolveAttachmentImageUrl,
    confirmDiscard,
    onDocumentChange,
    onDirtyChange,
    onTargetChangeBlocked,
  }), [
    adapter,
    className,
    confirmDiscard,
    onDirtyChange,
    onDocumentChange,
    onTargetChangeBlocked,
    readOnly,
    resolveAttachmentImageUrl,
    targetKey,
  ]);
  const [activeProps, setActiveProps] = useState(requestedProps);
  const [dirty, setDirty] = useState(false);
  const targetChanged = requestedProps.targetKey !== activeProps.targetKey;

  useLayoutEffect(() => {
    if (targetChanged) return;
    setActiveProps((previous) => (
      previous.adapter === requestedProps.adapter
      && previous.readOnly === requestedProps.readOnly
      && previous.className === requestedProps.className
      && previous.resolveAttachmentImageUrl === requestedProps.resolveAttachmentImageUrl
      && previous.confirmDiscard === requestedProps.confirmDiscard
      && previous.onDocumentChange === requestedProps.onDocumentChange
      && previous.onDirtyChange === requestedProps.onDirtyChange
      && previous.onTargetChangeBlocked === requestedProps.onTargetChangeBlocked
        ? previous
        : requestedProps
    ));
  }, [requestedProps, targetChanged]);

  useEffect(() => {
    if (!targetChanged) return;
    let cancelled = false;
    const switchTarget = async () => {
      const accepted = !dirty || await (
        activeProps.confirmDiscard?.()
        ?? globalThis.confirm?.('저장하지 않은 변경을 버리고 다른 연결을 열까요?')
        ?? false
      );
      if (cancelled) return;
      if (!accepted) {
        requestedProps.onTargetChangeBlocked?.(requestedProps.targetKey);
        return;
      }
      setDirty(false);
      setActiveProps(requestedProps);
    };
    void switchTarget();
    return () => { cancelled = true; };
  // Target identity is the transition trigger. Prop-object churn must not re-open
  // a discard prompt for the same requested target.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProps.targetKey, dirty, requestedProps.targetKey, targetChanged]);

  const renderedProps = targetChanged ? activeProps : requestedProps;
  const renderedDirtyChange = renderedProps.onDirtyChange;
  const reportDirty = useCallback((next: boolean) => {
    setDirty(next);
    renderedDirtyChange?.(next);
  }, [renderedDirtyChange]);
  return (
    <LinkedMemoSurface
      key={renderedProps.targetKey}
      {...renderedProps}
      onDirtyChange={reportDirty}
    />
  );
}

function LinkedMemoSurface({
  targetKey,
  adapter,
  readOnly = false,
  className,
  resolveAttachmentImageUrl,
  confirmDiscard,
  onDocumentChange,
  onDirtyChange,
}: LinkedMemoViewProps) {
  const [document, setDocument] = useState<LinkedMemoDocument | null>(null);
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<ViewStatus>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const scopeRef = useRef({ targetKey, epoch: 1 });
  const abortRef = useRef<AbortController | null>(null);
  const contentRef = useRef(content);

  const isDirty = document !== null && content !== document.content;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const load = useCallback(async (replaceDirty: boolean) => {
    const scope = { ...scopeRef.current };
    if (replaceDirty && isDirty) {
      const accepted = await (confirmDiscard?.() ?? globalThis.confirm?.('저장하지 않은 변경을 버릴까요?') ?? false);
      if (!accepted || !isCurrentLinkedMemoRequest(scope, scopeRef.current)) return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('loading');
    setMessage(null);
    try {
      const next = await adapter.load(controller.signal);
      if (controller.signal.aborted || !isCurrentLinkedMemoRequest(scope, scopeRef.current)) return;
      setDocument(next);
      contentRef.current = next.content;
      setContent(next.content);
      setStatus('ready');
      onDocumentChange?.(next);
    } catch (error) {
      if (controller.signal.aborted || !isCurrentLinkedMemoRequest(scope, scopeRef.current)) return;
      setStatus('error');
      setMessage(error instanceof Error ? error.message : '연결된 메모를 불러오지 못했습니다.');
    }
  }, [adapter, confirmDiscard, isDirty, onDocumentChange]);

  useEffect(() => {
    void load(false);
    return () => abortRef.current?.abort();
  // The public wrapper keys this surface by targetKey, so a target change unmounts
  // the old editor synchronously instead of briefly rendering A under B's adapter.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback(async () => {
    if (!document || readOnly || status === 'saving' || contentRef.current === document.content) return;
    const scope = { ...scopeRef.current };
    const submittedContent = contentRef.current;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setStatus('saving');
    setMessage(null);
    try {
      const response = await adapter.save({
        content: submittedContent,
        baseRevision: document.revision,
      }, controller.signal);
      if (controller.signal.aborted || !isCurrentLinkedMemoRequest(scope, scopeRef.current)) return;
      const applied = applyLinkedMemoSaveResult({
        submittedContent,
        currentContent: contentRef.current,
        response,
      });
      setDocument(applied.document);
      contentRef.current = applied.content;
      setContent(applied.content);
      setStatus('ready');
      setMessage(applied.content === applied.document.content ? '저장됨' : '저장 후 변경사항이 남아 있습니다.');
      onDocumentChange?.(response);
    } catch (error) {
      if (controller.signal.aborted || !isCurrentLinkedMemoRequest(scope, scopeRef.current)) return;
      setStatus(isLinkedMemoConflict(error) ? 'conflict' : 'error');
      setMessage(error instanceof Error ? error.message : '연결된 메모를 저장하지 못했습니다.');
    }
  }, [adapter, document, onDocumentChange, readOnly, status]);

  const changeContent = useCallback((next: string) => {
    contentRef.current = next;
    setContent(next);
  }, []);

  if (!document && status === 'loading') {
    return <div className="linked-memo-view linked-memo-loading" role="status">연결된 메모를 불러오는 중…</div>;
  }

  if (!document) {
    return (
      <div className="linked-memo-view linked-memo-error" role="alert">
        <p>{message ?? '연결된 메모를 불러오지 못했습니다.'}</p>
        <button type="button" onClick={() => void load(false)}>다시 시도</button>
      </div>
    );
  }

  return (
    <section className={['linked-memo-view', className].filter(Boolean).join(' ')} data-status={status}>
      <header className="linked-memo-header">
        <div>
          <strong>{document.title}</strong>
          <span>{isDirty ? '저장하지 않은 변경' : message ?? (readOnly ? '읽기 전용' : '저장됨')}</span>
        </div>
        <div className="linked-memo-actions">
          <button
            type="button"
            disabled={isDirty || status === 'saving' || status === 'loading'}
            onClick={() => void load(false)}
          >
            새로 고침
          </button>
          {!readOnly && (
            <button type="button" disabled={!isDirty || status === 'saving' || status === 'loading'} onClick={() => void save()}>
              {status === 'saving' ? '저장 중…' : '저장'}
            </button>
          )}
        </div>
      </header>
      {(status === 'error' || status === 'conflict') && (
        <div className="linked-memo-message" role="alert">
          <span>{message}</span>
          <button type="button" onClick={() => void load(true)}>서버 버전 다시 불러오기</button>
        </div>
      )}
      <TodoMemoEditor
        value={content}
        onChange={changeContent}
        onSave={() => save()}
        readOnly={readOnly || status === 'loading'}
        resolveAttachmentImageUrl={resolveAttachmentImageUrl}
      />
    </section>
  );
}
