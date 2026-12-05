"use client";
// Word document editor: a paged, browser-only word processor. Opens .docx / .odt / .rtf / .html / .md / .txt,
// edits with a Word-style toolbar, exports .docx / .odt / .pdf / .html / .md / .txt. Pieces live in ./_ed-word-editor/.
import type { ToolProps } from "./kit";
import { Editor } from "./_ed-word-editor/Editor";

export default function WordEditor({ t, c }: ToolProps) {
  return <Editor t={t} c={c} />;
}
