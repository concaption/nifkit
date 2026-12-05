"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { CopyButton, fmt, type Common } from "../kit";

export type ErrEntry = {
  code: string;
  name?: string;
  cls?: string;
  sqlstate?: string;
  message: string;
  cause?: string;
  action?: string;
};

export type LookupProps = {
  t: Record<string, string>;
  c: Common;
  entries: ErrEntry[];
  classes?: { value: string; label: string }[];
  /** Pulls the codes out of a pasted error text, already normalised to entry codes. */
  extract: (text: string) => string[];
  placeholder: string;
  /** Turns an unknown code into an entry (Postgres derives the class), or null. */
  fallback?: (code: string) => ErrEntry | null;
  idPrefix: string;
};

const PAGE = 60;

export function ErrorLookup({ t, c, entries, classes, extract, placeholder, fallback, idPrefix }: LookupProps) {
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const byCode = useMemo(() => new Map(entries.map((e) => [e.code.toUpperCase(), e])), [entries]);

  const { list, exact, unknown } = useMemo(() => {
    const text = q.trim();
    const codes = text ? extract(text) : [];
    if (codes.length) {
      const found: ErrEntry[] = [];
      const missing: string[] = [];
      for (const code of [...new Set(codes)]) {
        const e = byCode.get(code.toUpperCase()) ?? fallback?.(code) ?? null;
        if (e) found.push(e);
        else missing.push(code);
      }
      if (found.length) return { list: found, exact: true, unknown: missing };
    }
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const list = entries.filter((e) => {
      if (cls && e.cls !== cls) return false;
      if (!words.length) return true;
      const hay = `${e.code} ${e.name ?? ""} ${e.sqlstate ?? ""} ${e.message} ${e.cause ?? ""} ${e.action ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    return { list, exact: false, unknown: codes };
  }, [q, cls, entries, byCode, extract, fallback]);

  const clsLabel = (v?: string) => classes?.find((x) => x.value === v)?.label ?? v;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <label htmlFor={`${idPrefix}-q`} className="block text-sm font-medium text-text-primary">
          {t.searchLabel}
        </label>
        <textarea
          id={`${idPrefix}-q`}
          dir="ltr"
          rows={2}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
          }}
          placeholder={placeholder}
          className="w-full resize-y rounded-xl border border-border bg-surface-card px-4 py-3 font-mono text-sm text-text-primary placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
        />
        <div className="flex flex-wrap items-end gap-3">
          {classes && (
            <div className="w-full sm:w-72">
              <Select label={t.classFilter} value={cls} onChange={(v) => setCls(v)} options={[{ value: "", label: t.allClasses }, ...classes]} />
            </div>
          )}
          <p className="text-sm text-text-secondary" aria-live="polite">
            {exact ? fmt(t.foundInText, { n: list.length }) : fmt(t.matches, { n: list.length, total: entries.length })}
          </p>
        </div>
        {unknown.length > 0 && <p className="text-sm text-semantic-warning-muted-foreground">{fmt(t.notInList, { codes: unknown.join(", ") })}</p>}
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-text-secondary">{t.noMatch}</p>
      ) : (
        <ul className="space-y-3">
          {list.slice(0, limit).map((e) => (
            <li key={e.code + (e.name ?? "")} className="panel space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <code dir="ltr" className="font-mono text-base font-semibold text-text-primary">
                  {e.code}
                </code>
                {e.name && (
                  <code dir="ltr" className="font-mono text-sm text-text-secondary">
                    {e.name}
                  </code>
                )}
                {e.sqlstate && <Badge variant="info">SQLSTATE {e.sqlstate}</Badge>}
                {e.cls && classes && <Badge>{clsLabel(e.cls)}</Badge>}
                <span className="ms-auto">
                  <CopyButton c={c} text={[e.code, e.name, e.message].filter(Boolean).join(" ")} />
                </span>
              </div>
              <p dir="ltr" className="text-start font-mono text-sm text-text-primary">
                {e.message}
              </p>
              {e.cause && (
                <p className="text-sm text-text-secondary">
                  <span className="font-medium text-text-primary">{t.cause}: </span>
                  {e.cause}
                </p>
              )}
              {e.action && (
                <p className="text-sm text-text-secondary">
                  <span className="font-medium text-text-primary">{t.action}: </span>
                  {e.action}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > limit && (
        <Button variant="secondary" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
          {fmt(t.showMore, { n: list.length - limit })}
        </Button>
      )}
      <p className="text-xs text-text-tertiary">{t.englishNote}</p>
    </div>
  );
}
