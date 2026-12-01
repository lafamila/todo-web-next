import type { AttachmentImageAlignment } from './attachmentImage.js';
import type { BoxTableData } from './boxTable.js';

export type MemoAttachmentStatus = 'uploading' | 'ready' | 'failed';

export interface AttachmentPreviewState {
  id: string;
  status: MemoAttachmentStatus;
  objectUrl?: string;
  error?: string;
  fileName?: string;
}

export interface ContentBlockInterface {
  type: 'text' | 'code' | 'checkbox' | 'memo-link' | 'table' | 'attachment-image';
  content: string;
  metadata?: {
    language?: string;
    checked?: boolean;
    memoId?: string;
    memoTitle?: string;
    indent?: number;
    table?: BoxTableData;
    attachmentId?: string;
    attachmentWidthPercent?: number;
    attachmentAlignment?: AttachmentImageAlignment;
  };
}
