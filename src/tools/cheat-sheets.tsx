"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { ChipGroup, CopyButton, DownloadButton, EmptyState, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { SHEETS } from "./_tk-rc-dev/cheats-data";
import { highlight, parseSheet, search, sheetMarkdown, sheetPrintHtml, terms, type Row, type Sheet } from "./_tk-rc-dev/cheats";
import { isTyping, printHtml } from "./_tk-rc-dev/print";

const ALL: Sheet[] = SHEETS.map(parseSheet);
const TOTAL = ALL.reduce((a, s) => a + s.count, 0);

function Marked({ text, ts }: { text: string; ts: string[] }) {
  return (
    <>
      {highlight(text, ts).map(([p, m], i) =>
        m ? (
          <mark key={i} className="rounded-sm bg-brand-primary/20 text-inherit">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

function CheatRow({ row, kind, ts, copyLabel, copiedLabel, sub }: { row: Row; kind: Sheet["kind"]; ts: string[]; copyLabel: string; copiedLabel: string; sub?: string }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    void copyText(row.code);
    setDone(true);
    setTimeout(() => setDone(false), 1200);
  };
  return (
    <li className="group flex items-start gap-3 py-1.5">
      <code
        dir="ltr"
        className={
          kind === "keys"
            ? "shrink-0 max-w-[55%] break-words rounded-md border border-b-2 border-border bg-surface-card px-1.5 py-0.5 font-mono text-[13px] leading-5 text-text-primary"
            : "shrink-0 max-w-[60%] break-all rounded-md bg-surface-section px-1.5 py-0.5 font-mono text-[13px] leading-5 text-text-primary"
        }
      >
        <Marked text={row.code} ts={ts} />
      </code>
      <span className="min-w-0 flex-1 pt-0.5 text-[13px] leading-5 text-text-secondary">
        <Marked text={row.desc} ts={ts} />
        {sub && <span className="block text-xs text-text-tertiary">{sub}</span>}
      </span>
      <IconButton label={done ? copiedLabel : `${copyLabel}: ${row.code}`} size="sm" className="shrink-0 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" onClick={copy}>
        {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      </IconButton>
    </li>
  );
}

export default function CheatSheets({ t, c }: ToolProps) {
  const [sheetId, setSheetId] = useState(ALL[0].id);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useUrlState({
    sheet: { value: sheetId, set: (v) => ALL.some((s) => s.id === v) && setSheetId(v), default: ALL[0].id },
    q: { value: q, set: setQ, default: "", maxLen: 80 },
  });

  const sheet = ALL.find((s) => s.id === sheetId) ?? ALL[0];
  const ts = useMemo(() => terms(q), [q]);
  const hits = useMemo(() => search(ALL, q), [q]);
  // Group hits by sheet, sheets ordered by their best hit.
  const groups = useMemo(() => {
    const m = new Map<string, { sheet: Sheet; rows: { row: Row; section: string }[] }>();
    for (const h of hits) {
      const g = m.get(h.sheet.id) ?? { sheet: h.sheet, rows: [] };
      g.rows.push({ row: h.row, section: h.section.title });
      m.set(h.sheet.id, g);
    }
    return [...m.values()];
  }, [hits]);

  // Keys: "/" focuses search, "[" and "]" switch sheets (outside text fields).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "[" || e.key === "]") {
        const i = ALL.findIndex((s) => s.id === sheetId);
        const n = (i + (e.key === "]" ? 1 : -1) + ALL.length) % ALL.length;
        setSheetId(ALL[n].id);
        setQ("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetId]);

  const md = useMemo(() => sheetMarkdown(sheet), [sheet]);
  const searching = ts.length > 0;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <SearchInput inputRef={searchRef} value={q} onChange={setQ} placeholder={fmt(t.searchPh, { n: TOTAL, s: ALL.length })} ariaLabel={t.search} />
        <ChipGroup
          label={t.sheet}
          value={searching ? "" : sheet.id}
          onChange={(v: string) => {
            setSheetId(v);
            setQ("");
          }}
          options={ALL.map((s) => ({ value: s.id, label: s.name, dir: "ltr" as const }))}
        />
        <p className="hidden text-xs text-text-tertiary sm:block">{t.keysHint}</p>
      </div>

      {searching ? (
        <div className="space-y-4" aria-live="polite">
          <p className="text-sm text-text-secondary">{fmt(hits.length === 1 ? t.matchOne : t.matches, { n: hits.length })}</p>
          {!hits.length && <EmptyState title={t.noMatch}>{t.noMatchHint}</EmptyState>}
          {groups.map((g) => (
            <section key={g.sheet.id} className="panel">
              <div className="mb-1 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary" dir="ltr">
                  {g.sheet.name}
                </h2>
                <Button
                  size="sm"
                  variant="link"
                  onClick={() => {
                    setSheetId(g.sheet.id);
                    setQ("");
                  }}
                >
                  {t.openSheet}
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {g.rows.map(({ row, section }, i) => (
                  <CheatRow key={i} row={row} kind={g.sheet.kind} ts={ts} copyLabel={c.copy} copiedLabel={c.copied} sub={section} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-text-primary" dir="ltr">
                {fmt(t.sheetTitle, { name: sheet.name })}
              </h2>
              <p className="text-[13px] text-text-secondary">
                {sheet.blurb} · {fmt(t.count, { n: sheet.count })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={md} c={c} label={t.copyMd} />
              <DownloadButton data={md} filename={`${sheet.id}-cheat-sheet.md`} type="text/markdown;charset=utf-8" c={c} label={t.downloadMd} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => printHtml(sheetPrintHtml(sheet, t.printFooter))}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
            </div>
          </div>
          <div className="gap-4 md:columns-2 xl:columns-3">
            {sheet.sections.map((sec) => (
              <section key={sec.title} className="panel mb-4 break-inside-avoid">
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{sec.title}</h3>
                <ul className="divide-y divide-border">
                  {sec.rows.map((row, i) => (
                    <CheatRow key={i} row={row} kind={sheet.kind} ts={[]} copyLabel={c.copy} copiedLabel={c.copied} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
