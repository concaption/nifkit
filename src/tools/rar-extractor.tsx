"use client";
import { type ToolProps } from "./kit";
import { LibArchiveTool } from "./_files-2/LibArchiveTool";

export default function RarExtractor({ t, c }: ToolProps) {
  return <LibArchiveTool t={t} c={c} accept=".rar,application/vnd.rar,application/x-rar-compressed" ext="RAR" />;
}
