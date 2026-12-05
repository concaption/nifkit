"use client";
import { type ToolProps } from "./kit";
import { LibArchiveTool } from "./_files-2/LibArchiveTool";

export default function SevenZipExtractor({ t, c }: ToolProps) {
  return <LibArchiveTool t={t} c={c} accept=".7z,application/x-7z-compressed" ext="7z" />;
}
