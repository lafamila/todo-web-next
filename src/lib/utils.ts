import { clsx, type ClassValue } from "clsx";
import {
  parseContent as parseMemoContent,
  toggleCheckbox as toggleMemoCheckbox,
} from "@lafamila/todo-memo-editor/internal/utils";
import type { ContentBlockInterface } from "./types";

export function cn(...classes: ClassValue[]): string {
  return clsx(classes);
}

export function formatDate(date: Date | string): string {
  const now = new Date();
  const dateObj = typeof date === "string" ? new Date(date) : date;
  const diff = now.getTime() - dateObj.getTime();
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 7) {
    return dateObj.toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  if (days > 0) {
    return `${days}일 전`;
  }

  if (hours > 0) {
    return `${hours}시간 전`;
  }

  if (minutes > 0) {
    return `${minutes}분 전`;
  }

  return "방금 전";
}

export function parseContent(content: string): ContentBlockInterface[] {
  return parseMemoContent(content) as ContentBlockInterface[];
}

export function toggleCheckbox(content: string, lineIndex: number): string {
  return toggleMemoCheckbox(content, lineIndex);
}
