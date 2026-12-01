'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CODE_FENCE_MARK, formatCodeFence, isCodeFenceLine } from '../../core/codeFence.js';
import { toggleCheckbox } from '../../core/utils.js';
import {
  buildLineGroups,
  attachmentInsertionIndexForCursor,
  classifyLine,
  editableLineIds,
  isAutoRenderTarget,
  isCompletePattern,
  linesToText,
  type EditorLine,
  type LineGroup,
} from './classifyLine.js';
import { createEditorHistory, type EditorSnapshot } from './history.js';
import {
  insertAttachmentRowsAtIndex,
  insertAttachmentRowsAtSelection,
} from '../../core/attachmentImage.js';
import { updateAttachmentImageLineAlignment, updateAttachmentImageLineWidth, type AttachmentImageAlignment } from '../../core/attachmentImage.js';
import { isMemoHistoryShortcut } from '../../core/memoDocumentHistory.js';
import { isEditorStrikeShortcut } from '../../core/editorActivity.js';
import { toggleSlashStrikeRange } from '../../core/memoSyntax.js';
import { reconcileEditorLines } from '../../core/editorLineReconcile.js';

/** 자동 렌더 안정화 타이머. MemoSection 의 6초 락 해제 타이머와는 별개로 관리한다. */
export const RENDER_SETTLE_MS = 2000;
export const FLASH_MS = 200;

export type LineMode = 'editing' | 'focused-rendered';

export interface MentionState {
  query: string;
  top: number;
  left: number;
}

export interface UseLineStateMachineOptions {
  value: string;
  onChange: (next: string, change?: InlineDocumentChange) => void;
  /** 즉시 서버 반영이 필요한 변경(체크박스 토글)에만 호출된다. */
  onPersist?: (next: string) => void;
  /** 활성 라인 유무가 바뀔 때만 호출된다 — 6초 락 해제 타이머의 기준. */
  onEditingChange?: (editing: boolean) => void;
  onMentionChange?: (state: MentionState | null) => void;
  /** @ 검색 드롭다운이 떠 있으면 방향키/Enter/Escape 를 드롭다운에 먼저 넘긴다. */
  mentionActive?: boolean;
  onMentionKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Cmd/Ctrl+A — 라인 하나가 아니라 문서 전체를 선택해야 한다 (호출부가 Raw 모드로 전환). */
  onSelectAll?: () => void;
  /**
   * Shift+↑/↓ — 여러 줄 선택. 라인마다 textarea 가 따로라 DOM 선택이 줄을 넘지 못하므로
   * 문서 오프셋(anchor→focus)을 호출부에 넘겨 단일 텍스트 서피스에서 이어받게 한다.
   */
  onSelectRange?: (anchor: number, focus: number) => void;
  onHistoryShortcut?: (action: 'undo' | 'redo') => void;
  readOnly?: boolean;
}

export interface InlineDocumentChange {
  group: string;
  coalesce: boolean;
}

/**
 * 표 직렬화 결과의 한 물리 줄. sourceLineOffset은 현재 표 그룹 안의 기존 줄을 가리키며,
 * null인 줄에만 새 session-local line id를 발급한다.
 */
export interface TableLineReplacement {
  lines: readonly string[];
  lineOrigins: readonly (number | null)[];
}

/**
 * 세션-로컬 라인 id 발급기.
 * 값 자체는 렌더에 쓰이지 않고 오직 React key 의 안정성만 담당하므로 모듈 카운터로 충분하다.
 */
let lineIdCounter = 0;

function nextLineId(): number {
  lineIdCounter += 1;
  return lineIdCounter;
}

function splitDocument(text: string): EditorLine[] {
  return text.split('\n').map((line) => ({ id: nextLineId(), text: line }));
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** SSR 경고 없이 브라우저에서만 layout effect 를 쓴다. */
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function isPrintableKey(e: React.KeyboardEvent): boolean {
  return e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey;
}

/**
 * IME 조합 중 keydown 은 상태 머신 입력으로 취급하지 않는다.
 * `keyCode === 229` 는 deprecated 지만 **의도적**이다 — 일부 브라우저는 조합 첫 keydown 에
 * `isComposing` 을 아직 세우지 않고 229 만 보낸다. 두 신호를 OR 로 봐야 첫 글자가 새지 않는다.
 */
function isCompositionKey(e: React.KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

export function useLineStateMachine(options: UseLineStateMachineOptions) {
  const [lines, setLinesState] = useState<EditorLine[]>(() => splitDocument(options.value));
  const [activeLineId, setActiveLineIdState] = useState<number | null>(null);
  const [activeMode, setActiveModeState] = useState<LineMode | null>(null);
  const [flashLineId, setFlashLineId] = useState<number | null>(null);

  const linesRef = useRef(lines);
  const activeLineIdRef = useRef(activeLineId);
  const activeModeRef = useRef(activeMode);
  const lastDocRef = useRef(options.value);
  const composingRef = useRef(false);
  const switchingRef = useRef(false);
  const pendingCaretRef = useRef<number | null>(null);
  const forceHistoryBoundaryRef = useRef(false);
  const renderSettleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastCursorLineIdRef = useRef<number | null>(null);
  const lastCursorColumnRef = useRef(0);
  const historyRef = useRef(createEditorHistory());
  const fireRenderSettleRef = useRef<() => void>(() => {});

  // 콜백/옵션은 ref 로 들고 다닌다 (레포 관례 — useMemoSocket 과 동일 패턴).
  const optionsRef = useRef(options);
  // lease loss 직후 첫 입력도 막아야 하므로 passive effect까지 기다리지 않는다.
  useBrowserLayoutEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const groups = useMemo(() => buildLineGroups(lines), [lines]);

  /** 방금 만들어진 코드블록의 여는 펜스 id — 그 그룹의 Monaco 가 마운트되면 포커스를 가져간다. */
  const [pendingCodeFocusId, setPendingCodeFocusId] = useState<number | null>(null);

  /**
   * 라인 단위 편집이 허용되는 id 집합을 그 시점의 linesRef 로 계산한다.
   * 분할/병합 직후처럼 커밋 전에 물어보는 경로가 있어 렌더 결과를 캐시해 두면 한 커밋 뒤처진다.
   */
  const currentEditableIds = useCallback(
    () => editableLineIds(buildLineGroups(linesRef.current)),
    [],
  );

  const snapshot = useCallback((): EditorSnapshot => ({
    lines: linesRef.current,
    activeLineId: activeLineIdRef.current,
    caret: textareaRef.current?.selectionStart ?? 0,
  }), []);

  // Legacy internal snapshots remain only for non-shortcut structural helpers.
  // All user-facing Undo/Redo shortcuts are owned by MemoSection's document history.
  const commitHistory = useCallback((coalesce: boolean) => {
    const forced = forceHistoryBoundaryRef.current;
    forceHistoryBoundaryRef.current = false;
    historyRef.current.commit(snapshot(), { coalesce: coalesce && !forced });
  }, [snapshot]);

  /** 라인 배열을 교체하고 문서 문자열을 위로 올린다. 바이트 동일 왕복이 여기서 보장된다. */
  const commitLines = useCallback((
    next: EditorLine[],
    change: InlineDocumentChange = { group: 'inline:structural', coalesce: false },
  ) => {
    linesRef.current = next;
    setLinesState(next);

    const text = linesToText(next);
    if (text !== lastDocRef.current) {
      lastDocRef.current = text;
      optionsRef.current.onChange(text, change);
    }
    return text;
  }, []);

  const clearRenderSettleTimer = useCallback(() => {
    if (renderSettleTimerRef.current) {
      clearTimeout(renderSettleTimerRef.current);
      renderSettleTimerRef.current = null;
    }
  }, []);

  const armRenderSettleTimer = useCallback(() => {
    clearRenderSettleTimer();
    renderSettleTimerRef.current = setTimeout(() => {
      fireRenderSettleRef.current();
    }, RENDER_SETTLE_MS);
  }, [clearRenderSettleTimer]);

  const setActive = useCallback((id: number | null, mode: LineMode | null) => {
    activeLineIdRef.current = id;
    activeModeRef.current = mode;
    setActiveLineIdState(id);
    setActiveModeState(mode);
  }, []);

  const deactivate = useCallback(() => {
    clearRenderSettleTimer();
    setActive(null, null);
  }, [clearRenderSettleTimer, setActive]);

  // lease를 잃은 렌더에서도 기존 활성 textarea가 한 프레임 살아 있을 수 있다.
  // 즉시 비활성화/blur해 네이티브 입력과 조합 입력이 모델에 들어올 틈을 닫는다.
  useEffect(() => {
    if (!options.readOnly) return;
    composingRef.current = false;
    pendingCaretRef.current = null;
    setPendingCodeFocusId(null);
    optionsRef.current.onMentionChange?.(null);
    deactivate();
    textareaRef.current?.blur();
  }, [deactivate, options.readOnly]);

  const findIndex = useCallback((id: number | null) => {
    if (id == null) return -1;
    return linesRef.current.findIndex((line) => line.id === id);
  }, []);

  const activateLine = useCallback(
    (id: number, caret: number | null, mode: LineMode = 'editing') => {
      if (optionsRef.current.readOnly) return;
      if (!currentEditableIds().has(id)) return;

      clearRenderSettleTimer();
      switchingRef.current = true;
      pendingCaretRef.current = caret;
      lastCursorLineIdRef.current = id;
      if (caret != null) lastCursorColumnRef.current = caret;
      setActive(id, mode);
    },
    [clearRenderSettleTimer, currentEditableIds, setActive],
  );

  /** 자동 렌더 발화: 조합 중이면 재무장하고, 완결 패턴일 때만 focused-rendered 로 넘어간다. */
  const fireRenderSettle = useCallback(() => {
    renderSettleTimerRef.current = null;

    if (composingRef.current) {
      armRenderSettleTimer();
      return;
    }

    const id = activeLineIdRef.current;
    if (id == null || activeModeRef.current !== 'editing') return;

    const el = textareaRef.current;
    if (!el || document.activeElement !== el) return;

    const line = linesRef.current.find((item) => item.id === id);
    if (!line) return;

    const cls = classifyLine(line.text);
    if (!isAutoRenderTarget(cls) || !isCompletePattern(cls)) return;

    activeModeRef.current = 'focused-rendered';
    setActiveModeState('focused-rendered');

    setFlashLineId(id);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashLineId(null), FLASH_MS);
  }, [armRenderSettleTimer]);

  useEffect(() => {
    fireRenderSettleRef.current = fireRenderSettle;
  }, [fireRenderSettle]);

  // 외부 갱신(소켓 수신 / 메모 전환)은 락 비보유 상태에서만 오므로 전체 재구성으로 단순 처리한다.
  useEffect(() => {
    if (options.value === lastDocRef.current) return;

    lastDocRef.current = options.value;
    const rebuilt = reconcileEditorLines(linesRef.current, options.value, nextLineId);

    linesRef.current = rebuilt;
    setLinesState(rebuilt);
    clearRenderSettleTimer();
    setActive(null, null);
    historyRef.current.reset();
  }, [options.value, clearRenderSettleTimer, setActive]);

  // 활성 라인이 바뀌면 포커스와 캐럿을 적용한다.
  // useLayoutEffect 여야 전역 keydown → 포커스 이동 → 브라우저 기본 입력 순서가 지켜진다.
  useBrowserLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      switchingRef.current = false;
      return;
    }

    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }

    const caret = pendingCaretRef.current;
    if (caret != null) {
      const position = Math.min(Math.max(caret, 0), el.value.length);
      el.setSelectionRange(position, position);
      pendingCaretRef.current = null;
    }

    switchingRef.current = false;
  }, [activeLineId, activeMode]);

  // 활성 라인 유무가 바뀔 때만 알린다 (락 유지/해제 판단 기준).
  const wasActiveRef = useRef(false);
  useEffect(() => {
    const isActive = activeMode !== null;
    if (wasActiveRef.current === isActive) return;
    wasActiveRef.current = isActive;
    optionsRef.current.onEditingChange?.(isActive);
  }, [activeMode]);

  useEffect(() => {
    return () => {
      if (renderSettleTimerRef.current) clearTimeout(renderSettleTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const updateMention = useCallback((el: HTMLTextAreaElement) => {
    const onMentionChange = optionsRef.current.onMentionChange;
    if (!onMentionChange) return;

    const beforeCaret = el.value.slice(0, el.selectionStart);
    const atIndex = beforeCaret.lastIndexOf('@');

    if (atIndex === -1) {
      onMentionChange(null);
      return;
    }

    const query = beforeCaret.slice(atIndex + 1);
    if (query.includes(' ')) {
      onMentionChange(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    onMentionChange({ query, top: rect.bottom, left: rect.left + 100 });
  }, []);

  const closeMention = useCallback(() => {
    optionsRef.current.onMentionChange?.(null);
  }, []);

  /**
   * 활성 라인 안으로 개행이 들어온 경우의 안전망.
   * 전역 keydown 이 포커스만 옮기고 브라우저 기본 입력에 맡기는 설계이므로
   * 네이티브 Enter/붙여넣기/드래그 앤 드롭이 라인 텍스트에 '\n' 을 심을 수 있다.
   * 개행을 만나면 그 자리에서 라인을 쪼개 모델 불변식을 지킨다.
   */
  const absorbNewlines = useCallback(
    (index: number, text: string, caret: number) => {
      const parts = text.split('\n');
      const current = linesRef.current;
      const base = current[index];

      const inserted = parts.map((part, offset) => ({
        id: offset === 0 ? base.id : nextLineId(),
        text: part,
      }));

      const next = [...current.slice(0, index), ...inserted, ...current.slice(index + 1)];
      commitLines(next);

      const beforeCaret = text.slice(0, caret);
      const newlineCount = beforeCaret.split('\n').length - 1;
      const target = inserted[Math.min(newlineCount, inserted.length - 1)];
      const column = beforeCaret.length - (beforeCaret.lastIndexOf('\n') + 1);

      forceHistoryBoundaryRef.current = true;
      activateLine(target.id, column, 'editing');
    },
    [activateLine, commitLines],
  );

  /**
   * 여는 펜스가 막 만들어졌을 때 코드블록을 완성한다.
   * 빈 본문 + 닫는 펜스를 함께 넣어 뒤따르는 문서가 코드 본문으로 빨려 들어가지 않게 하고,
   * 펜스 라인은 비활성화해 화면에서 감춘 뒤 포커스를 코드편집기로 넘긴다
   * (활성 상태로 두면 ``` 가 그대로 보이고 커서만 사라진다).
   */
  const openCodeBlock = useCallback(
    (openLineId: number) => {
      const current = linesRef.current;
      const index = current.findIndex((line) => line.id === openLineId);
      if (index === -1) return;

      commitLines([
        ...current.slice(0, index + 1),
        { id: nextLineId(), text: '' },
        { id: nextLineId(), text: CODE_FENCE_MARK },
        ...current.slice(index + 1),
      ]);
      forceHistoryBoundaryRef.current = true;

      deactivate();
      setPendingCodeFocusId(openLineId);
    },
    [commitLines, deactivate],
  );

  const consumeCodeFocus = useCallback(() => setPendingCodeFocusId(null), []);

  const handleLineChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (optionsRef.current.readOnly) return;
      const el = e.target;
      const id = activeLineIdRef.current;
      if (id == null) return;

      const index = findIndex(id);
      if (index === -1) return;

      const inputType = (e.nativeEvent as InputEvent).inputType;
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        optionsRef.current.onHistoryShortcut?.(inputType === 'historyUndo' ? 'undo' : 'redo');
        return;
      }

      commitHistory(true);
      const text = el.value;

      if (text.includes('\n')) {
        clearRenderSettleTimer();
        closeMention();
        absorbNewlines(index, text, el.selectionStart);
        return;
      }

      const current = linesRef.current;
      const previousText = current[index].text;
      const next = current.map((line) => (line.id === id ? { ...line, text } : line));
      commitLines(next, { group: `inline:line:${id}`, coalesce: true });

      // 이번 입력으로 여는 펜스가 만들어졌으면 바로 코드블록을 완성하고 편집기로 넘긴다.
      // 조합 중에는 미룬다 — 확정 전 중간 글자에 반응하면 안 된다.
      if (!composingRef.current && isCodeFenceLine(text) && !isCodeFenceLine(previousText)) {
        clearRenderSettleTimer();
        closeMention();
        openCodeBlock(id);
        return;
      }

      if (activeModeRef.current !== 'editing') {
        activeModeRef.current = 'editing';
        setActiveModeState('editing');
      }

      updateMention(el);

      // 조합 중에는 타이머를 걸지 않는다. compositionend 에서 다시 무장한다.
      if (composingRef.current) {
        clearRenderSettleTimer();
      } else {
        armRenderSettleTimer();
      }
    },
    [
      absorbNewlines,
      armRenderSettleTimer,
      clearRenderSettleTimer,
      closeMention,
      commitHistory,
      commitLines,
      findIndex,
      openCodeBlock,
      updateMention,
    ],
  );

  const enterEditing = useCallback((caret: number | null) => {
    clearRenderSettleTimer();
    pendingCaretRef.current = caret;
    activeModeRef.current = 'editing';
    setActiveModeState('editing');
  }, [clearRenderSettleTimer]);

  const splitLine = useCallback(
    (el: HTMLTextAreaElement) => {
      const id = activeLineIdRef.current;
      const index = findIndex(id);
      if (index === -1) return;

      commitHistory(false);

      const current = linesRef.current;
      const line = current[index];
      const before = line.text.slice(0, el.selectionStart);
      const after = line.text.slice(el.selectionEnd);
      const created: EditorLine = { id: nextLineId(), text: after };

      commitLines([
        ...current.slice(0, index),
        { ...line, text: before },
        created,
        ...current.slice(index + 1),
      ]);

      forceHistoryBoundaryRef.current = true;
      activateLine(created.id, 0, 'editing');
    },
    [activateLine, commitHistory, commitLines, findIndex],
  );

  const mergeWithPrevious = useCallback(() => {
    const id = activeLineIdRef.current;
    const index = findIndex(id);
    if (index <= 0) return;

    commitHistory(false);

    const current = linesRef.current;
    const previous = current[index - 1];
    const caret = previous.text.length;

    commitLines([
      ...current.slice(0, index - 1),
      { ...previous, text: previous.text + current[index].text },
      ...current.slice(index + 1),
    ]);

    forceHistoryBoundaryRef.current = true;
    activateLine(previous.id, caret, 'editing');
  }, [activateLine, commitHistory, commitLines, findIndex]);

  const mergeWithNext = useCallback(() => {
    const id = activeLineIdRef.current;
    const index = findIndex(id);
    if (index === -1 || index >= linesRef.current.length - 1) return;

    commitHistory(false);

    const current = linesRef.current;
    const line = current[index];
    const caret = line.text.length;

    commitLines([
      ...current.slice(0, index),
      { ...line, text: line.text + current[index + 1].text },
      ...current.slice(index + 2),
    ]);

    forceHistoryBoundaryRef.current = true;
    activateLine(line.id, caret, 'editing');
  }, [activateLine, commitHistory, commitLines, findIndex]);

  /** 인접한 "편집 가능" 라인을 찾는다 — 코드 그룹 본문은 Monaco 소유이므로 건너뛴다. */
  const findAdjacentEditable = useCallback(
    (index: number, delta: number) => {
      const current = linesRef.current;
      const editable = currentEditableIds();
      for (let i = index + delta; i >= 0 && i < current.length; i += delta) {
        if (editable.has(current[i].id)) return current[i];
      }
      return null;
    },
    [currentEditableIds],
  );

  const applySnapshot = useCallback(
    (snap: EditorSnapshot) => {
      commitLines(snap.lines);
      if (snap.activeLineId != null && snap.lines.some((line) => line.id === snap.activeLineId)) {
        activateLine(snap.activeLineId, snap.caret, 'editing');
      } else {
        deactivate();
      }
    },
    [activateLine, commitLines, deactivate],
  );

  const undo = useCallback(() => {
    if (optionsRef.current.readOnly) return;
    const snap = historyRef.current.undo(snapshot());
    if (snap) applySnapshot(snap);
  }, [applySnapshot, snapshot]);

  const redo = useCallback(() => {
    if (optionsRef.current.readOnly) return;
    const snap = historyRef.current.redo(snapshot());
    if (snap) applySnapshot(snap);
  }, [applySnapshot, snapshot]);

  const handleLineKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const el = e.currentTarget;
      if (optionsRef.current.readOnly) {
        if (
          isPrintableKey(e) ||
          e.key === 'Enter' ||
          e.key === 'Backspace' ||
          e.key === 'Delete'
        ) {
          e.preventDefault();
        }
        return;
      }
      if (optionsRef.current.mentionActive && optionsRef.current.onMentionKeyDown?.(e)) {
        return;
      }

      if (isCompositionKey(e)) return;

      // Cmd/Ctrl+A: 브라우저 기본값은 활성 라인 textarea 하나만 고른다.
      // 문서 전체 선택은 단일 텍스트 서피스가 필요하므로 호출부(Raw 모드)에 넘긴다.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'a' || e.key === 'A')) {
        const selectAll = optionsRef.current.onSelectAll;
        if (selectAll) {
          e.preventDefault();
          selectAll();
          return;
        }
      }

      const id = activeLineIdRef.current;
      const index = findIndex(id);
      if (id == null || index === -1) return;

      const line = linesRef.current[index];
      const mode = activeModeRef.current;

      if (isEditorStrikeShortcut(e.nativeEvent)) {
        e.preventDefault();
        closeMention();
        const toggled = toggleSlashStrikeRange(
          line.text,
          el.selectionStart,
          el.selectionEnd,
        );
        if (!toggled.changed) return;

        commitHistory(false);
        commitLines(
          linesRef.current.map((item) =>
            item.id === id ? { ...item, text: toggled.text } : item,
          ),
          { group: `inline:strike:${id}`, coalesce: false },
        );
        forceHistoryBoundaryRef.current = true;
        requestAnimationFrame(() => {
          const current = textareaRef.current;
          if (!current || activeLineIdRef.current !== id) return;
          current.setSelectionRange(toggled.selectionStart, toggled.selectionEnd);
        });
        return;
      }

      // Shift+↑/↓: 줄을 넘는 선택은 라인별 textarea 로 표현할 수 없다.
      // 네이티브와 같은 열 유지 규칙으로 anchor/focus 오프셋을 만들어 호출부(Raw 모드)에 넘기면
      // 이후 Shift+방향키·복사·삭제는 전부 브라우저 기본 동작으로 이어진다.
      if (
        e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const selectRange = optionsRef.current.onSelectRange;
        const lines = linesRef.current;
        const back = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
        const targetIndex = index + (back ? -1 : 1);
        const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
        // ←/→ 는 줄 경계에서만 넘어간다. 줄 안쪽에서는 네이티브 선택이 그대로 낫다.
        const leaving =
          !horizontal ||
          (el.selectionStart === el.selectionEnd &&
            (back ? el.selectionStart === 0 : el.selectionStart === line.text.length));

        if (selectRange && leaving && targetIndex >= 0 && targetIndex < lines.length) {
          const target = lines[targetIndex];
          const offsetOf = (at: number) =>
            lines.slice(0, at).reduce((sum, item) => sum + item.text.length + 1, 0);
          const column = el.selectionStart;
          e.preventDefault();
          closeMention();
          selectRange(
            offsetOf(index) + column,
            offsetOf(targetIndex) +
              (horizontal ? (back ? target.text.length : 0) : Math.min(column, target.text.length)),
          );
          return;
        }
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        closeMention();
        deactivate();
        el.blur();
        return;
      }

      const historyAction = isMemoHistoryShortcut(e.nativeEvent);
      if (historyAction) {
        e.preventDefault();
        optionsRef.current.onHistoryShortcut?.(historyAction);
        return;
      }

      if (mode === 'focused-rendered') {
        if (e.key === 'Backspace') {
          // 삭제 없이 소스 복귀만 — 이 키는 여기서 소비된다.
          e.preventDefault();
          enterEditing(line.text.length);
          return;
        }

        if (e.key === 'Enter') {
          e.preventDefault();
          enterEditing(line.text.length);
          const created: EditorLine = { id: nextLineId(), text: '' };
          commitHistory(false);
          commitLines([
            ...linesRef.current.slice(0, index + 1),
            created,
            ...linesRef.current.slice(index + 1),
          ]);
          forceHistoryBoundaryRef.current = true;
          activateLine(created.id, 0, 'editing');
          return;
        }

        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const target = findAdjacentEditable(index, e.key === 'ArrowUp' ? -1 : 1);
          if (!target) return;
          e.preventDefault();
          activateLine(target.id, Math.min(el.selectionStart, target.text.length), 'editing');
          return;
        }

        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          enterEditing(e.key === 'ArrowLeft' ? 0 : line.text.length);
          return;
        }

        if (isPrintableKey(e)) {
          // preventDefault 하지 않는다 — 캐럿만 끝으로 옮기고 입력은 브라우저에 맡긴다.
          el.setSelectionRange(line.text.length, line.text.length);
          enterEditing(null);
        }
        return;
      }

      if (mode !== 'editing') return;

      if (e.key === 'Enter') {
        e.preventDefault();
        closeMention();
        splitLine(el);
        return;
      }

      if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
        if (index === 0) return;
        e.preventDefault();
        mergeWithPrevious();
        return;
      }

      if (
        e.key === 'Delete' &&
        el.selectionStart === line.text.length &&
        el.selectionEnd === line.text.length
      ) {
        if (index >= linesRef.current.length - 1) return;
        e.preventDefault();
        mergeWithNext();
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const target = findAdjacentEditable(index, e.key === 'ArrowUp' ? -1 : 1);
        if (!target) return;
        e.preventDefault();
        closeMention();
        activateLine(target.id, Math.min(el.selectionStart, target.text.length), 'editing');
        return;
      }

      // 줄 경계에서 ←/→ 는 앞/뒤 줄로 넘어간다 (한 줄에 갇히지 않게).
      // ⌘/Alt 조합은 줄 처음·끝/단어 이동이라 건드리지 않는다.
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.metaKey && !e.altKey && !e.ctrlKey) {
        const collapsed = el.selectionStart === el.selectionEnd;
        const atStart = collapsed && el.selectionStart === 0;
        const atEnd = collapsed && el.selectionStart === line.text.length;
        const leaving = e.key === 'ArrowLeft' ? atStart : atEnd;
        if (!leaving) return;

        const target = findAdjacentEditable(index, e.key === 'ArrowLeft' ? -1 : 1);
        if (!target) return;
        e.preventDefault();
        closeMention();
        activateLine(target.id, e.key === 'ArrowLeft' ? target.text.length : 0, 'editing');
      }
    },
    [
      activateLine,
      closeMention,
      commitHistory,
      commitLines,
      deactivate,
      enterEditing,
      findAdjacentEditable,
      findIndex,
      mergeWithNext,
      mergeWithPrevious,
      splitLine,
    ],
  );

  const handleCompositionStart = useCallback(() => {
    if (optionsRef.current.readOnly) return;
    composingRef.current = true;
    clearRenderSettleTimer();

    const id = activeLineIdRef.current;
    if (id != null && activeModeRef.current === 'focused-rendered') {
      const line = linesRef.current.find((item) => item.id === id);
      const el = textareaRef.current;
      if (line && el) {
        el.setSelectionRange(line.text.length, line.text.length);
      }
      enterEditing(null);
    }
  }, [clearRenderSettleTimer, enterEditing]);

  const handleCompositionEnd = useCallback(() => {
    if (optionsRef.current.readOnly) return;
    composingRef.current = false;
    if (activeModeRef.current === 'editing') {
      armRenderSettleTimer();
    }
  }, [armRenderSettleTimer]);

  const handleLineBlur = useCallback(() => {
    const id = activeLineIdRef.current;
    const el = textareaRef.current;
    if (id != null && el) {
      lastCursorLineIdRef.current = id;
      lastCursorColumnRef.current = el.selectionStart;
    }
    if (composingRef.current) return;
    if (switchingRef.current) return;
    closeMention();
    deactivate();
  }, [closeMention, deactivate]);

  const handleLinePaste = useCallback(() => {
    if (optionsRef.current.readOnly) return;
    // 붙여넣기는 커밋 경계 — 다음 change 가 타이핑과 병합되지 않게 한다.
    // 여러 줄은 handleLineChange 의 개행 안전망이 라인 분할로 흡수한다.
    forceHistoryBoundaryRef.current = true;
  }, []);

  const handleLineActivate = useCallback(
    (id: number, caret: number | null) => {
      activateLine(id, caret, 'editing');
    },
    [activateLine],
  );

  const handleToggleCheckbox = useCallback(
    (id: number) => {
      if (optionsRef.current.readOnly) return;
      const index = findIndex(id);
      if (index === -1) return;

      const current = linesRef.current;
      const line = current[index];
      // 문서 전체 토글 함수를 한 줄짜리 문서로 재사용해 기존 동작과 동일함을 보장한다.
      const nextText = toggleCheckbox(line.text, 0);
      if (nextText === line.text) return;

      commitHistory(false);
      const text = commitLines(
        current.map((item) => (item.id === id ? { ...item, text: nextText } : item)),
      );
      forceHistoryBoundaryRef.current = true;
      optionsRef.current.onPersist?.(text);
    },
    [commitHistory, commitLines, findIndex],
  );

  const setCodeGroupBody = useCallback(
    (openLineId: number, code: string) => {
      if (optionsRef.current.readOnly) return;
      const current = linesRef.current;
      const openIndex = current.findIndex((line) => line.id === openLineId);
      if (openIndex === -1) return;

      const group = buildLineGroups(current).find(
        (item): item is Extract<LineGroup, { type: 'code' }> =>
          item.type === 'code' && item.open.id === openLineId,
      );
      if (!group) return;

      const bodyLength = group.body.length;
      const replacement = normalizeNewlines(code)
        .split('\n')
        .map((text) => ({ id: nextLineId(), text }));

      commitHistory(false);
      commitLines([
        ...current.slice(0, openIndex + 1),
        ...replacement,
        ...current.slice(openIndex + 1 + bodyLength),
      ], { group: `inline:code:${openLineId}`, coalesce: true });
      forceHistoryBoundaryRef.current = true;
    },
    [commitHistory, commitLines],
  );

  /**
   * 표 모델의 순수 mutation 결과를 현재 문서의 정확히 같은 표 span에 반영한다.
   * expectedRaw가 달라졌으면 늦은 셀/구조 편집 결과이므로 아무것도 적용하지 않는다.
   */
  const setTableGroupLines = useCallback(
    (
      openLineId: number,
      expectedRaw: string,
      replacement: TableLineReplacement,
      change: InlineDocumentChange,
    ): boolean => {
      if (optionsRef.current.readOnly) return false;
      if (replacement.lines.length !== replacement.lineOrigins.length) return false;

      const current = linesRef.current;
      const group = buildLineGroups(current).find(
        (item): item is Extract<LineGroup, { type: 'table' }> =>
          item.type === 'table' && item.lines[0]?.id === openLineId,
      );
      if (!group || linesToText(group.lines) !== expectedRaw) return false;

      const groupStart = current.findIndex((line) => line.id === openLineId);
      if (groupStart < 0) return false;

      const usedOrigins = new Set<number>();
      const nextLines: EditorLine[] = [];
      for (let index = 0; index < replacement.lines.length; index++) {
        const origin = replacement.lineOrigins[index];
        if (origin === null) {
          nextLines.push({ id: nextLineId(), text: replacement.lines[index] });
          continue;
        }
        if (
          !Number.isInteger(origin) ||
          origin < 0 ||
          origin >= group.lines.length ||
          usedOrigins.has(origin)
        ) return false;
        usedOrigins.add(origin);
        nextLines.push({ id: group.lines[origin].id, text: replacement.lines[index] });
      }

      const nextRaw = linesToText(nextLines);
      if (nextRaw === expectedRaw) return false;

      commitHistory(false);
      commitLines(
        [
          ...current.slice(0, groupStart),
          ...nextLines,
          ...current.slice(groupStart + group.lines.length),
        ],
        change,
      );
      forceHistoryBoundaryRef.current = true;
      closeMention();
      deactivate();
      return true;
    },
    [closeMention, commitHistory, commitLines, deactivate],
  );

  /** Monaco 헤더의 언어 선택을 여는 펜스 라인에 되쓴다 (선택이 문서에 남아야 다음에도 유지된다). */
  const setCodeGroupLanguage = useCallback(
    (openLineId: number, language: string) => {
      if (optionsRef.current.readOnly) return;
      const current = linesRef.current;
      const index = current.findIndex((line) => line.id === openLineId);
      if (index === -1) return;

      const nextText = formatCodeFence(language);
      if (current[index].text === nextText) return;

      commitHistory(false);
      commitLines(
        current.map((line, i) => (i === index ? { ...line, text: nextText } : line)),
      );
      forceHistoryBoundaryRef.current = true;
    },
    [commitHistory, commitLines],
  );

  const focusLastLine = useCallback(() => {
    const current = linesRef.current;
    const editable = currentEditableIds();
    for (let i = current.length - 1; i >= 0; i--) {
      if (editable.has(current[i].id)) {
        const target = current[i];
        // 전역 keydown 은 React 이벤트 밖이라 flushSync 로 포커스를 즉시 옮겨야
        // 이어지는 브라우저 기본 입력이 이 textarea 에 들어간다.
        flushSync(() => activateLine(target.id, target.text.length, 'editing'));
        return;
      }
    }
  }, [activateLine, currentEditableIds]);

  /**
   * 문서 절대 오프셋이 가리키는 줄을 편집 상태로 만든다.
   * Raw 모드에서 인라인으로 돌아올 때 캐럿을 그 자리에 그대로 남기기 위한 진입점이며,
   * 오프셋이 코드 본문(Monaco 소유, 라인 편집 불가)에 걸리면 직전 편집 가능 줄로 떨어진다.
   */
  const focusOffset = useCallback(
    (offset: number) => {
      const current = linesRef.current;
      const editable = currentEditableIds();
      let remaining = Math.max(0, offset);
      let fallback: EditorLine | null = null;

      for (const line of current) {
        if (remaining <= line.text.length) {
          const target = editable.has(line.id) ? line : fallback;
          if (target) {
            activateLine(target.id, target === line ? remaining : target.text.length, 'editing');
            return;
          }
          break;
        }
        if (editable.has(line.id)) fallback = line;
        remaining -= line.text.length + 1;
      }

      focusLastLine();
    },
    [activateLine, currentEditableIds, focusLastLine],
  );

  /**
   * 렌더 화면에서 드래그로 만든 선택을 문서 오프셋으로 환산해 호출부(Raw 모드)에 넘긴다.
   * 렌더 텍스트와 소스가 다른 줄(체크박스·마크다운)에서는 열 위치가 근사값이다 — 줄은 정확하다.
   * 승격했으면 true.
   */
  const selectDomRange = useCallback(
    (
      anchor: { lineId: number; column: number },
      focus: { lineId: number; column: number },
    ): boolean => {
      const selectRange = optionsRef.current.onSelectRange;
      if (!selectRange) return false;

      const lines = linesRef.current;
      const offsetOf = (lineId: number, column: number) => {
        const at = lines.findIndex((line) => line.id === lineId);
        if (at === -1) return null;
        const base = lines.slice(0, at).reduce((sum, item) => sum + item.text.length + 1, 0);
        return base + Math.max(0, Math.min(column, lines[at].text.length));
      };

      const from = offsetOf(anchor.lineId, anchor.column);
      const to = offsetOf(focus.lineId, focus.column);
      if (from == null || to == null || from === to) return false;

      selectRange(from, to);
      return true;
    },
    [],
  );

  const insertAtCaret = useCallback(
    (text: string, replaceFromLastAt: boolean) => {
      if (optionsRef.current.readOnly) return;
      const el = textareaRef.current;
      const id = activeLineIdRef.current;
      const index = findIndex(id);
      if (!el || index === -1) return;

      const line = linesRef.current[index];
      const caret = el.selectionStart;
      const beforeCaret = line.text.slice(0, caret);
      const atIndex = replaceFromLastAt ? beforeCaret.lastIndexOf('@') : -1;
      const start = atIndex === -1 ? caret : atIndex;

      const nextText = line.text.slice(0, start) + text + line.text.slice(el.selectionEnd);

      commitHistory(false);
      commitLines(
        linesRef.current.map((item) => (item.id === id ? { ...item, text: nextText } : item)),
      );
      forceHistoryBoundaryRef.current = true;
      closeMention();
      activateLine(line.id, start + text.length, 'editing');
    },
    [activateLine, closeMention, commitHistory, commitLines, findIndex],
  );

  const insertAttachmentImageRows = useCallback(
    (attachmentIds: string[], afterCodeOpenLineId?: number | null) => {
      if (optionsRef.current.readOnly || attachmentIds.length === 0) return;
      const current = linesRef.current;
      let result: { lines: EditorLine[]; caretLineId: number; caret: number } | null;

      const activeId = activeLineIdRef.current;
      const activeIndex = findIndex(activeId);
      const el = textareaRef.current;
      const activeGroup: Extract<LineGroup, { type: 'code' | 'table' }> | null = activeId === null
        ? null
        : buildLineGroups(current).find(
            (group): group is Extract<LineGroup, { type: 'code' | 'table' }> =>
              (group.type === 'code' && (group.open.id === activeId || group.close?.id === activeId)) ||
              (group.type === 'table' && group.lines.some((line) => line.id === activeId)),
          ) ?? null;
      if (activeGroup) {
        const lastGroupLine = activeGroup.type === 'code'
          ? (activeGroup.close ?? activeGroup.body.at(-1) ?? activeGroup.open)
          : activeGroup.lines.at(-1)!;
        const insertionIndex = current.findIndex((line) => line.id === lastGroupLine.id) + 1;
        result = insertAttachmentRowsAtIndex({
          lines: current, insertionIndex, attachmentIds, makeId: nextLineId,
        });
      } else if (activeId !== null && activeIndex >= 0 && el) {
        result = insertAttachmentRowsAtSelection({
          lines: current,
          lineIndex: activeIndex,
          selectionStart: el.selectionStart,
          selectionEnd: el.selectionEnd,
          attachmentIds,
          makeId: nextLineId,
        });
      } else if (afterCodeOpenLineId != null) {
        const codeGroup = buildLineGroups(current).find(
          (item): item is Extract<LineGroup, { type: 'code' }> =>
            item.type === 'code' && item.open.id === afterCodeOpenLineId,
        );
        if (!codeGroup) return;
        const lastGroupLine = codeGroup.close ?? codeGroup.body.at(-1) ?? codeGroup.open;
        const insertionIndex = current.findIndex((line) => line.id === lastGroupLine.id) + 1;
        result = insertAttachmentRowsAtIndex({
          lines: current, insertionIndex, attachmentIds, makeId: nextLineId,
        });
      } else if (current.length > 0 && current.at(-1)?.text === '') {
        result = insertAttachmentRowsAtSelection({
          lines: current,
          lineIndex: current.length - 1,
          selectionStart: 0,
          selectionEnd: 0,
          attachmentIds,
          makeId: nextLineId,
        });
      } else {
        result = insertAttachmentRowsAtIndex({
          lines: current, insertionIndex: current.length, attachmentIds, makeId: nextLineId,
        });
      }

      if (!result) return;
      commitHistory(false);
      commitLines(result.lines);
      forceHistoryBoundaryRef.current = true;
      closeMention();
      activateLine(result.caretLineId, result.caret, 'editing');
    },
    [activateLine, closeMention, commitHistory, commitLines, findIndex],
  );

  const insertAttachmentImageRowsAfterCaret = useCallback(
    (
      attachmentIds: string[],
      cursorOffset?: number | null,
      afterCodeOpenLineId?: number | null,
    ): boolean => {
      if (optionsRef.current.readOnly || attachmentIds.length === 0) return false;
      const current = linesRef.current;
      const groups = buildLineGroups(current);
      let insertionIndex = current.length;

      const codeGroup = cursorOffset === undefined && afterCodeOpenLineId != null
        ? groups.find(
            (group): group is Extract<LineGroup, { type: 'code' }> =>
              group.type === 'code' && group.open.id === afterCodeOpenLineId,
          ) ?? null
        : null;
      if (cursorOffset === null) {
        insertionIndex = current.length;
      } else if (cursorOffset !== undefined) {
        insertionIndex = attachmentInsertionIndexForCursor(current, cursorOffset);
      } else if (codeGroup) {
        const last = codeGroup.close ?? codeGroup.body.at(-1) ?? codeGroup.open;
        insertionIndex = current.findIndex((line) => line.id === last.id) + 1;
      } else {
        const cursorLineId = lastCursorLineIdRef.current;
        const lineIndex = current.findIndex((line) => line.id === cursorLineId);
        if (lineIndex >= 0) {
          const structural = groups.find((group) =>
            (group.type === 'code' && (
              group.open.id === cursorLineId ||
              group.body.some((line) => line.id === cursorLineId) ||
              group.close?.id === cursorLineId
            )) ||
            (group.type === 'table' && group.lines.some((line) => line.id === cursorLineId)),
          );
          const last = structural?.type === 'code'
            ? (structural.close ?? structural.body.at(-1) ?? structural.open)
            : structural?.type === 'table'
              ? structural.lines.at(-1)!
              : current[lineIndex];
          insertionIndex = current.findIndex((line) => line.id === last.id) + 1;
        }
      }

      const result = insertAttachmentRowsAtIndex({
        lines: current, insertionIndex, attachmentIds, makeId: nextLineId,
      });
      if (!result) return false;
      commitHistory(false);
      commitLines(result.lines);
      forceHistoryBoundaryRef.current = true;
      closeMention();
      activateLine(result.caretLineId, result.caret, 'editing');
      return true;
    },
    [activateLine, closeMention, commitHistory, commitLines],
  );

  const getAttachmentDropCursorOffset = useCallback(
    (afterCodeOpenLineId?: number | null): number | null => {
      const current = linesRef.current;
      if (afterCodeOpenLineId != null) {
        const code = buildLineGroups(current).find(
          (group): group is Extract<LineGroup, { type: 'code' }> =>
            group.type === 'code' && group.open.id === afterCodeOpenLineId,
        );
        if (code) {
          const openIndex = current.findIndex((line) => line.id === code.open.id);
          return current.slice(0, openIndex).reduce((sum, line) => sum + line.text.length + 1, 0);
        }
      }
      const lineId = lastCursorLineIdRef.current;
      const lineIndex = current.findIndex((line) => line.id === lineId);
      if (lineIndex < 0) return null;
      const liveCaret = activeLineIdRef.current === lineId
        ? textareaRef.current?.selectionStart
        : undefined;
      const column = Math.min(
        Math.max(liveCaret ?? lastCursorColumnRef.current, 0),
        current[lineIndex].text.length,
      );
      return current.slice(0, lineIndex).reduce((sum, line) => sum + line.text.length + 1, 0) + column;
    },
    [],
  );

  const updateAttachmentImageWidth = useCallback(
    (lineId: number, widthPercent?: number): boolean => {
      if (optionsRef.current.readOnly) return false;
      const index = findIndex(lineId);
      if (index < 0) return false;
      const nextText = updateAttachmentImageLineWidth(linesRef.current[index].text, widthPercent);
      if (!nextText || nextText === linesRef.current[index].text) return false;
      commitHistory(false);
      commitLines(linesRef.current.map((line, at) =>
        at === index ? { ...line, text: nextText } : line,
      ));
      forceHistoryBoundaryRef.current = true;
      return true;
    },
    [commitHistory, commitLines, findIndex],
  );

  const updateAttachmentImageAlignment = useCallback(
    (lineId: number, alignment: AttachmentImageAlignment): boolean => {
      if (optionsRef.current.readOnly) return false;
      const index = findIndex(lineId);
      if (index < 0) return false;
      const nextText = updateAttachmentImageLineAlignment(linesRef.current[index].text, alignment);
      if (!nextText || nextText === linesRef.current[index].text) return false;
      commitHistory(false);
      commitLines(linesRef.current.map((line, at) => at === index ? { ...line, text: nextText } : line));
      forceHistoryBoundaryRef.current = true;
      return true;
    },
    [commitHistory, commitLines, findIndex],
  );

  // 활성 라인 하나에만 전달되지만, 안정적이어야 LineView 의 memo 가 유지된다.
  // ref 는 여기 섞지 않는다 — 섞으면 객체 전체가 ref 취급돼 렌더 중 접근으로 잡힌다.
  const lineHandlers = useMemo(
    () => ({
      onChange: handleLineChange,
      onKeyDown: handleLineKeyDown,
      onCompositionStart: handleCompositionStart,
      onCompositionEnd: handleCompositionEnd,
      onBlur: handleLineBlur,
      onPaste: handleLinePaste,
    }),
    [
      handleCompositionEnd,
      handleCompositionStart,
      handleLineBlur,
      handleLineChange,
      handleLineKeyDown,
      handleLinePaste,
    ],
  );

  return {
    lines,
    groups,
    activeLineId,
    activeMode,
    flashLineId,
    textareaRef,
    activateLine: handleLineActivate,
    deactivate,
    focusLastLine,
    focusOffset,
    insertAtCaret,
    insertAttachmentImageRows,
    insertAttachmentImageRowsAfterCaret,
    getAttachmentDropCursorOffset,
    updateAttachmentImageWidth,
    updateAttachmentImageAlignment,
    pendingCodeFocusId,
    consumeCodeFocus,
    selectDomRange,
    setCodeGroupBody,
    setCodeGroupLanguage,
    setTableGroupLines,
    toggleCheckboxLine: handleToggleCheckbox,
    undo,
    redo,
    lineHandlers,
  };
}

export type LineStateMachine = ReturnType<typeof useLineStateMachine>;
export type LineHandlers = LineStateMachine['lineHandlers'];
