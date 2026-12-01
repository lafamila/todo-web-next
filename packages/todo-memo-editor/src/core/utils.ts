import { clsx, type ClassValue } from 'clsx';
import { parseAttachmentImageLine } from './attachmentImage.js';
import { readBoxTable } from './boxTable.js';
import { codeFenceLanguage, isCodeFenceLine } from './codeFence.js';
import { matchCheckbox, toggleCheckboxLine } from './lineMarks.js';
import type { ContentBlockInterface } from './types.js';

export function cn(...classes: ClassValue[]): string {
  return clsx(classes);
}

export function parseContent(content: string): ContentBlockInterface[] {
  const blocks: ContentBlockInterface[] = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (isCodeFenceLine(line)) {
      const language = codeFenceLanguage(line);
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !isCodeFenceLine(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      blocks.push({ type: 'code', content: codeLines.join('\n'), metadata: { language } });
      continue;
    }
    const table = readBoxTable(lines, index);
    if (table) {
      blocks.push({
        type: 'table',
        content: lines.slice(index, table.endIndex).join('\n'),
        metadata: { table: table.table },
      });
      index = table.endIndex - 1;
      continue;
    }
    const image = parseAttachmentImageLine(line);
    if (image) {
      blocks.push({
        type: 'attachment-image',
        content: line,
        metadata: {
          attachmentId: image.attachmentId,
          attachmentWidthPercent: image.widthPercent,
          attachmentAlignment: image.alignment,
        },
      });
      continue;
    }
    const checkbox = matchCheckbox(line);
    if (checkbox) {
      blocks.push({
        type: 'checkbox',
        content: checkbox.content,
        metadata: { checked: checkbox.checked, indent: checkbox.indent },
      });
      continue;
    }
    const memoLink = line.match(/\[@([^\]]+)\]\(([^)]+)\)/);
    if (memoLink) {
      blocks.push({
        type: 'memo-link',
        content: line,
        metadata: { memoTitle: memoLink[1], memoId: memoLink[2], indent: 0 },
      });
      continue;
    }
    blocks.push({ type: 'text', content: line, metadata: { indent: 0 } });
  }
  return blocks;
}

export function toggleCheckbox(content: string, lineIndex: number): string {
  const lines = content.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return content;
  lines[lineIndex] = toggleCheckboxLine(lines[lineIndex]);
  return lines.join('\n');
}
