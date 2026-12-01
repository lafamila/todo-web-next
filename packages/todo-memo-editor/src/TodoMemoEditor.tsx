'use client';

import { forwardRef, useCallback } from 'react';
import { TodoMemoEditorProvider, type TodoMemoEditorConfig } from './core/config.js';
import {
  InlineEditor,
  type InlineEditorHandle,
  type InlineEditorProps,
} from './editor/inline/InlineEditor.js';

export interface TodoMemoEditorProps extends Omit<InlineEditorProps, 'onSave'>,
  TodoMemoEditorConfig {
  className?: string;
  onSave?: (content: string) => void | Promise<void>;
}

export const TodoMemoEditor = forwardRef<InlineEditorHandle, TodoMemoEditorProps>(
  function TodoMemoEditor({
    className,
    onSave,
    resolveAttachmentImageUrl,
    attachmentImageBaseUrl,
    value,
    ...props
  }, ref) {
    const save = useCallback(() => {
      void onSave?.(value);
    }, [onSave, value]);

    return (
      <TodoMemoEditorProvider
        resolveAttachmentImageUrl={resolveAttachmentImageUrl}
        attachmentImageBaseUrl={attachmentImageBaseUrl}
      >
        <div className={['todo-memo-editor', className].filter(Boolean).join(' ')}>
          <InlineEditor ref={ref} value={value} onSave={save} {...props} />
        </div>
      </TodoMemoEditorProvider>
    );
  },
);

export type { InlineDocumentChange } from './editor/inline/useLineStateMachine.js';
export type { InlineEditorHandle, InlineEditorProps } from './editor/inline/InlineEditor.js';
