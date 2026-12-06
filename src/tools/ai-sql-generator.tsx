"use client";
import { type ToolProps } from "./kit";
import { EnglishTo } from "./_tk-ai/EnglishTo";

export default function AiSqlGenerator({ t, c }: ToolProps) {
  return <EnglishTo kind="sql" t={t} c={c} samples={[t.s1, t.s2, t.s3, t.s4]} />;
}
