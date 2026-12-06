"use client";
import type { ToolProps } from "./kit";
import Citation from "./_tk-study/Citation";

export default function ApaCitationGenerator(props: ToolProps) {
  return <Citation {...props} style="apa" />;
}
