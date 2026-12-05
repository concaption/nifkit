"use client";
// Shared line diff view for the text-2 diff tools: change counts, side-by-side or inline, collapsed unchanged runs,
// word-level highlights inside changed lines, and a unified .patch download.
// Strings it needs in the tool's `t`: dvView, dvSplit, dvInline, dvOnlyChanges, dvAdded, dvRemoved, dvChanged,
// dvSame, dvNoDiff, dvHidden ({n}), dvPatch.
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Check, DownloadButton, Segmented, Stat, Stats, fmt, type Common } from "../kit";
import { countRows, diffLines, splitLines, toRows, unifiedDiff, wordDiff, type Row } from "./diff";

export function DiffStats({ t, add, del, chg, eq }: { t: Record<string, string>; add: number; del: number; chg: number; eq?: number }) {
  return (
    <Stats>
      <Stat label={t.dvAdded} value={<span className="text-semantic-success">+{add.toLocaleString()}</span>} />
      <Stat label={t.dvRemoved} value={<span className="text-semantic-error">-{del.toLocaleString()}</span>} />
      <Stat label={t.dvChanged} value={<span className="text-semantic-warning">~{chg.toLocaleString()}</span>} />
      {eq !== undefined && <Stat label={t.dvSame} value={eq.toLocaleString()} />}
    </Stats>
  );
}

function Segs({ segs, kind }: { segs: [string, boolean][]; kind: "add" | "del" }) {
  return (
    <>
      {segs.map(([s, ch], i) => (
        <span key={i} className={ch ? (kind === "add" ? "rounded-sm bg-semantic-success/30" : "rounded-sm bg-semantic-error/30") : undefined}>
          {s}
        </span>
      ))}
    </>
  );
}

const bg = { add: "bg-semantic-success/10", del: "bg-semantic-error/10", chg: "", eq: "" } as const;
const num = "select-none w-10 shrink-0 pe-2 text-end text-text-muted tabular-nums";

type Item = { row: Row } | { hidden: number };

function collapse(rows: Row[], only: boolean, ctx = 3): Item[] {
  if (!only) return rows.map((row) => ({ row }));
  const keep = new Uint8Array(rows.length);
  rows.forEach((r, i) => {
    if (r.k !== "eq") for (let j = Math.max(0, i - ctx); j <= Math.min(rows.length - 1, i + ctx); j++) keep[j] = 1;
  });
  const out: Item[] = [];
  let hidden = 0;
  rows.forEach((row, i) => {
    if (keep[i]) {
      if (hidden) out.push({ hidden });
      hidden = 0;
      out.push({ row });
    } else hidden++;
  });
  if (hidden) out.push({ hidden });
  return out;
}

/** Full diff view of two texts. `norm` changes how lines compare (display keeps the original text). */
export function DiffView({
  a,
  b,
  t,
  c,
  norm,
  aName = "a.txt",
  bName = "b.txt",
  extra,
  maxRows = 5000,
  showStats = true,
}: {
  a: string;
  b: string;
  t: Record<string, string>;
  c: Common;
  norm?: (s: string) => string;
  aName?: string;
  bName?: string;
  extra?: ReactNode;
  maxRows?: number;
  showStats?: boolean;
}) {
  const [view, setView] = useState<"split" | "inline">("split");
  const [only, setOnly] = useState(true);
  const { rows, counts } = useMemo(() => {
    const A = splitLines(a),
      B = splitLines(b);
    const rows = toRows(diffLines(A, B, norm), A, B);
    return { rows, counts: countRows(rows) };
  }, [a, b, norm]);
  const items = useMemo(() => collapse(rows, only), [rows, only]);
  const patch = useMemo(() => (counts.add + counts.del + counts.chg ? unifiedDiff(a, b, { aName, bName, norm }) : ""), [a, b, aName, bName, norm, counts]);
  const shown = items.slice(0, maxRows);
  const same = counts.add + counts.del + counts.chg === 0;

  const cell = (text: string | undefined, other: string | undefined, kind: "add" | "del", changed: boolean) => {
    if (text === undefined) return null;
    if (changed && other !== undefined) {
      const w = wordDiff(kind === "del" ? text : other, kind === "del" ? other : text);
      return <Segs segs={kind === "del" ? w.left : w.right} kind={kind} />;
    }
    return text || " ";
  };

  return (
    <div className="space-y-4">
      {showStats && <DiffStats t={t} add={counts.add} del={counts.del} chg={counts.chg} eq={counts.eq} />}
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.dvView}
          value={view}
          onChange={setView}
          options={[
            { value: "split", label: t.dvSplit },
            { value: "inline", label: t.dvInline },
          ]}
        />
        <Check label={t.dvOnlyChanges} v={only} set={setOnly} />
        <div className="ms-auto flex flex-wrap gap-2">
          {extra}
          <DownloadButton data={patch} filename="changes.patch" c={c} label={t.dvPatch} disabled={same} />
        </div>
      </div>
      {same ? (
        <p className="panel text-sm text-semantic-success" role="status">
          {t.dvNoDiff}
        </p>
      ) : (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card font-mono text-[12.5px] leading-5" dir="ltr">
          {view === "split" ? (
            <div className="grid min-w-[640px] grid-cols-2">
              {shown.map((it, i) =>
                "hidden" in it ? (
                  <div key={i} className="col-span-2 border-y border-border bg-surface-section px-3 py-1 text-xs text-text-tertiary">
                    {fmt(t.dvHidden, { n: it.hidden.toLocaleString() })}
                  </div>
                ) : (
                  <Fragment key={i}>
                    <div className={cn("flex min-w-0 border-e border-border", it.row.k === "del" || it.row.k === "chg" ? bg.del : undefined)}>
                      <span className={num}>{it.row.ln ?? ""}</span>
                      <span className="whitespace-pre-wrap break-all pe-2">{it.row.k === "eq" ? it.row.l || " " : cell(it.row.l, it.row.r, "del", it.row.k === "chg")}</span>
                    </div>
                    <div className={cn("flex min-w-0", it.row.k === "add" || it.row.k === "chg" ? bg.add : undefined)}>
                      <span className={num}>{it.row.rn ?? ""}</span>
                      <span className="whitespace-pre-wrap break-all pe-2">{it.row.k === "eq" ? it.row.r || " " : cell(it.row.r, it.row.l, "add", it.row.k === "chg")}</span>
                    </div>
                  </Fragment>
                ),
              )}
            </div>
          ) : (
            <div className="min-w-[480px]">
              {shown.map((it, i) => {
                if ("hidden" in it)
                  return (
                    <div key={i} className="border-y border-border bg-surface-section px-3 py-1 text-xs text-text-tertiary">
                      {fmt(t.dvHidden, { n: it.hidden.toLocaleString() })}
                    </div>
                  );
                const r = it.row;
                const line = (k: "add" | "del" | "eq", text: string | undefined, ln?: number, rn?: number, content?: ReactNode) => (
                  <div className={cn("flex", k !== "eq" && bg[k])}>
                    <span className={num}>{ln ?? ""}</span>
                    <span className={num}>{rn ?? ""}</span>
                    <span className={cn("w-4 shrink-0 select-none", k === "add" ? "text-semantic-success" : k === "del" ? "text-semantic-error" : "text-text-muted")}>{k === "add" ? "+" : k === "del" ? "-" : " "}</span>
                    <span className="whitespace-pre-wrap break-all pe-2">{content ?? (text || " ")}</span>
                  </div>
                );
                if (r.k === "eq") return <Fragment key={i}>{line("eq", r.l, r.ln, r.rn)}</Fragment>;
                return (
                  <Fragment key={i}>
                    {r.l !== undefined && line("del", r.l, r.ln, undefined, cell(r.l, r.r, "del", r.k === "chg"))}
                    {r.r !== undefined && line("add", r.r, undefined, r.rn, cell(r.r, r.l, "add", r.k === "chg"))}
                  </Fragment>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
