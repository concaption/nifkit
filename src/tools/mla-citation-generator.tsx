"use client";
import type { ToolProps } from "./kit";
import Citation from "./_tk-study/Citation";

export default function MlaCitationGenerator(props: ToolProps) {
  return <Citation {...props} style="mla" />;
}
