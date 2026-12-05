"use client";
import type { ToolProps } from "./kit";
import CaseTool from "./_developer-3/CaseTool";

export default function PathCase(p: ToolProps) {
  return <CaseTool {...p} mode="path" />;
}
