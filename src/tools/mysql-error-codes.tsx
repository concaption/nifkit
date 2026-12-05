"use client";
import { useMemo } from "react";
import { type ToolProps } from "./kit";
import { ErrorLookup, type ErrEntry } from "./_database/lookup";
import { MYSQL, MY_CLASSES } from "./_database/mysqlcodes";

function extract(text: string) {
  const out: string[] = [];
  const trimmed = text.trim();
  if (/^\d{4}$/.test(trimmed)) return [trimmed];
  for (const m of text.matchAll(/\b(?:ERROR|error|Error|errno|code)[\s:=]*\(?(\d{4})\b/g)) out.push(m[1]);
  for (const m of text.matchAll(/\b((?:ER|CR|WARN)_[A-Z0-9_]+)\b/g)) out.push(m[1]);
  return out;
}

export default function MysqlErrorCodes({ t, c }: ToolProps) {
  const entries: ErrEntry[] = useMemo(() => MYSQL.map(([code, name, sqlstate, cls, message, action]) => ({ code: String(code), name, sqlstate, cls, message, action })), []);
  const bySymbol = useMemo(() => new Map(entries.map((e) => [e.name!, e.code])), [entries]);
  const ex = useMemo(() => (text: string) => extract(text).map((x) => bySymbol.get(x) ?? x), [bySymbol]);
  return <ErrorLookup t={t} c={c} entries={entries} classes={MY_CLASSES} extract={ex} placeholder="1062, ER_DUP_ENTRY, or ERROR 1045 (28000): Access denied for user..." idPrefix="myerr" />;
}
