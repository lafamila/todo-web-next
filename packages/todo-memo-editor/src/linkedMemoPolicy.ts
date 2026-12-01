export interface LinkedMemoDocument {
  id: string;
  title: string;
  content: string;
  revision: string;
}

export interface LinkedMemoSaveInput {
  content: string;
  baseRevision: string;
}

export interface LinkedMemoAdapter {
  load(signal: AbortSignal): Promise<LinkedMemoDocument>;
  save(input: LinkedMemoSaveInput, signal: AbortSignal): Promise<LinkedMemoDocument>;
}

export class LinkedMemoConflictError extends Error {
  readonly code = 'memo_conflict';
  readonly status = 409;

  constructor(message = '연결된 메모가 다른 곳에서 변경되었습니다.') {
    super(message);
    this.name = 'LinkedMemoConflictError';
  }
}

export function isLinkedMemoConflict(error: unknown): boolean {
  if (error instanceof LinkedMemoConflictError) return true;
  if (!error || typeof error !== 'object') return false;
  const record = error as { status?: unknown; code?: unknown };
  return record.status === 409 || record.code === 'memo_conflict' || record.code === 'revision_conflict';
}

export function isCurrentLinkedMemoRequest(
  request: { targetKey: string; epoch: number },
  current: { targetKey: string; epoch: number },
): boolean {
  return request.targetKey === current.targetKey && request.epoch === current.epoch;
}

export function applyLinkedMemoSaveResult(input: {
  submittedContent: string;
  currentContent: string;
  response: LinkedMemoDocument;
}): { document: LinkedMemoDocument; content: string } {
  return {
    document: input.response,
    content: input.currentContent === input.submittedContent
      ? input.response.content
      : input.currentContent,
  };
}
