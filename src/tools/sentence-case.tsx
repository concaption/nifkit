"use client";
import type { ToolProps } from "./kit";
import CaseTool from "./_developer-3/CaseTool";

export default function SentenceCase(p: ToolProps) {
  return <CaseTool {...p} mode="sentence" />;
}
