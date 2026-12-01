'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';

export interface TodoMemoEditorConfig {
  resolveAttachmentImageUrl?: (attachmentId: string) => string | undefined;
  attachmentImageBaseUrl?: string;
}

const ConfigContext = createContext<TodoMemoEditorConfig>({});

export function TodoMemoEditorProvider({
  children,
  resolveAttachmentImageUrl,
  attachmentImageBaseUrl,
}: TodoMemoEditorConfig & { children: ReactNode }) {
  const value = useMemo<TodoMemoEditorConfig>(() => ({
    resolveAttachmentImageUrl: resolveAttachmentImageUrl ?? (attachmentImageBaseUrl
      ? (attachmentId) => `${attachmentImageBaseUrl.replace(/\/$/u, '')}/${encodeURIComponent(attachmentId)}/content?inline=true`
      : undefined),
  }), [attachmentImageBaseUrl, resolveAttachmentImageUrl]);
  return (
    <ConfigContext.Provider value={value}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useTodoMemoEditorConfig(): TodoMemoEditorConfig {
  return useContext(ConfigContext);
}
