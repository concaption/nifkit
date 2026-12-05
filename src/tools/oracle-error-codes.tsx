"use client";
import { useMemo } from "react";
import { type ToolProps } from "./kit";
import { ErrorLookup, type ErrEntry } from "./_database/lookup";
import { ORA, ORA_CLASSES } from "./_database/oracodes";

const norm = (n: string) => `ORA-${n.replace(/^0+(?=\d{5})/, "").padStart(5, "0")}`;

function extract(text: string) {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:ORA|PLS|TNS)?-?\s?(\d{4,5})\b/gi)) {
    if (/^(ora|tns)/i.test(m[0]) || /^\s*-?\d{4,5}\s*$/.test(text)) out.push(norm(m[1]));
  }
  return out;
}

export default function OracleErrorCodes({ t, c }: ToolProps) {
  const entries: ErrEntry[] = useMemo(() => ORA.map(([code, cls, message, cause, action]) => ({ code, cls, message, cause, action })), []);
  return <ErrorLookup t={t} c={c} entries={entries} classes={ORA_CLASSES} extract={extract} placeholder="ORA-00942, 1017, or paste a full error stack" idPrefix="oraerr" />;
}
