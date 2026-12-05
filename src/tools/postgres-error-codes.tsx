"use client";
import { useMemo } from "react";
import { fmt, type ToolProps } from "./kit";
import { ErrorLookup, type ErrEntry } from "./_database/lookup";
import { PG_CLASSES, PG_CODES } from "./_database/pgcodes";

const human = (name: string) => name.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());

export default function PostgresErrorCodes({ t, c }: ToolProps) {
  const entries: ErrEntry[] = useMemo(
    () =>
      PG_CODES.map((p) => ({
        code: p.code,
        name: p.name,
        cls: p.cls,
        message: p.meaning ?? human(p.name) + ".",
        action: p.fix,
      })),
    [],
  );
  const byName = useMemo(() => new Map(PG_CODES.map((p) => [p.name, p.code])), []);
  const extract = useMemo(
    () => (text: string) => {
      const out: string[] = [];
      for (const m of text.matchAll(/\b([0-9A-Z]{2}[0-9A-Z]{3})\b/g)) if (/\d/.test(m[1])) out.push(m[1]);
      for (const m of text.toLowerCase().matchAll(/\b[a-z][a-z0-9_]{3,}\b/g)) {
        const code = byName.get(m[0]);
        if (code && m[0].includes("_")) out.push(code);
        else if (code && text.trim().toLowerCase() === m[0]) out.push(code);
      }
      return out;
    },
    [byName],
  );
  const fallback = useMemo(
    () => (code: string) => {
      const cls = PG_CLASSES.find((x) => x.value === code.slice(0, 2));
      return cls ? { code, cls: cls.value, message: fmt(t.unknownInClass, { cls: cls.label }) } : null;
    },
    [t.unknownInClass],
  );
  return (
    <ErrorLookup
      t={t}
      c={c}
      entries={entries}
      classes={PG_CLASSES}
      extract={extract}
      fallback={fallback}
      placeholder='23505, unique_violation, or ERROR: duplicate key value violates unique constraint (SQLSTATE 23505)'
      idPrefix="pgerr"
    />
  );
}
