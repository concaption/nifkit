"use client";
import type { ToolProps } from "./kit";
import Citation from "./_tk-study/Citation";

export default function HarvardCitationGenerator(props: ToolProps) {
  return <Citation {...props} style="harvard" />;
}
