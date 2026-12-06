"use client";
import { type ToolProps } from "./kit";
import { EnglishTo } from "./_tk-ai/EnglishTo";

export default function AiRegexGenerator({ t, c }: ToolProps) {
  return <EnglishTo kind="regex" t={t} c={c} samples={[t.s1, t.s2, t.s3, t.s4]} />;
}
