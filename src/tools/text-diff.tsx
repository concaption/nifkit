"use client";
import { type ToolProps } from "./kit";
import { DiffTool } from "./_text/DiffTool";

export default function TextDiff({ t, c }: ToolProps) {
  return (
    <DiffTool
      t={t}
      c={c}
      initialA={"The quick brown fox\njumps over the lazy dog.\nIt was a sunny day."}
      initialB={"The quick red fox\njumps over the lazy dog.\nIt was a bright, sunny day.\nThe end."}
    />
  );
}
