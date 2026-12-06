"use client";
import HsGpa from "./_tk-study/HsGpa";
import type { ToolProps } from "./kit";

export default function Tool(props: ToolProps) {
  return <HsGpa {...props} variant="weighted" />;
}
