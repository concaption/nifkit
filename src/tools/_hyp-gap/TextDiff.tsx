"use client";
// pdf-compare "Text" mode: word-level diff of the two PDFs' text in reading order,
// per page or across the whole document, with copy/download of a plain-text report.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, Segmented, Stat, Stats, fmt, type Common } from "../kit";
import { nextFrame, type PdfjsDoc } from "../_pdf/core";
import { itemsToLines, textItems } from "../_pdf/text";
import { diffToText, diffWords, layout, tokenize, type DiffResult, type Tok } from "./worddiff";

type T = Record<string, string>;
type Scope = "doc" | "page";
const FOLD = 60; // unchanged runs longer than this are folded
const KEEP = 12; // words kept on each side of a fold

async function docTokens(doc: PdfjsDoc, onPage: (n: number) => void): Promise<Tok[][]> {
  const out: Tok[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage(n);
    const page = await doc.getPage(n);
    out.push(tokenize(itemsToLines(await textItems(page)), n)); // one line per break, so the view follows the page layout
    page.cleanup();
    if (n % 5 === 0) await nextFrame();
  }
  return out;
}

export function TextDiff({ da, db, t, c, page, setPage, names }: { da: PdfjsDoc; db: PdfjsDoc; t: T; c: Common; page: number; setPage: (n: number) => void; names: [string, string] }) {
  const [toks, setToks] = useState<{ a: Tok[][]; b: Tok[][] } | null>(null);
  const [reading, setReading] = useState("");
  const [scope, setScope] = useState<Scope>("doc");
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setToks(null);
    let live = true;
    (async () => {
      const a = await docTokens(da, (n) => live && setReading(`A ${n} / ${da.numPages}`));
      const b = await docTokens(db, (n) => live && setReading(`B ${n} / ${db.numPages}`));
      if (live) {
        setToks({ a, b });
        setReading("");
      }
    })().catch(() => live && setReading(""));
    return () => {
      live = false;
    };
  }, [da, db]);

  const total = Math.max(da.numPages, db.numPages);
  const perPage = useMemo(() => (toks ? Array.from({ length: total }, (_, i) => diffWords(toks.a[i] ?? [], toks.b[i] ?? [], { ignoreCase })) : []), [toks, total, ignoreCase]);
  const whole = useMemo(() => (toks ? diffWords(toks.a.flat(), toks.b.flat(), { ignoreCase }) : null), [toks, ignoreCase]);

  if (!toks)
    return (
      <p className="panel text-sm text-text-secondary tabular-nums" aria-live="polite">
        {fmt(t.readingText, { p: reading })}
      </p>
    );
  const wordsA = toks.a.reduce((s, p) => s + p.length, 0);
  const wordsB = toks.b.reduce((s, p) => s + p.length, 0);
  if (!wordsA && !wordsB) return <p className="panel text-sm text-text-secondary">{t.noText}</p>;

  const r: DiffResult = scope === "doc" ? whole! : perPage[page - 1];
  const changedPages = perPage.filter((d) => d.added + d.removed > 0).length;
  const report = () => {
    const head = `${t.textReport}\nA: ${names[0]}\nB: ${names[1]}\n${fmt(t.summaryLine, { added: r.added, removed: r.removed })}\n${scope === "page" ? fmt(t.page, { n: page }) + "\n" : ""}\n`;
    return head + diffToText(r.parts);
  };
  const rep = report();

  return (
    <div className="space-y-4">
      <Stats>
        <Stat live label={t.wordsAdded} value={<span className="text-semantic-success">{whole!.added}</span>} />
        <Stat live label={t.wordsRemoved} value={<span className="text-semantic-error">{whole!.removed}</span>} />
        <Stat live label={t.pagesWithTextChanges} value={`${changedPages} / ${total}`} />
        <Stat live label={t.similarity} value={`${Math.round((whole!.same / Math.max(1, Math.max(wordsA, wordsB))) * 100)}%`} />
      </Stats>
      {(!wordsA || !wordsB) && <p className="text-xs text-semantic-warning">{t.oneEmpty}</p>}
      <div className="panel flex flex-wrap items-end gap-4">
        <Segmented
          label={t.scope}
          value={scope}
          onChange={setScope}
          options={[
            { value: "doc", label: t.wholeDoc },
            { value: "page", label: t.perPage },
          ]}
        />
        <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
        <div className="ms-auto flex flex-wrap gap-2">
          <CopyButton text={rep} c={c} />
          <DownloadButton data={rep} filename="pdf-text-diff.txt" c={c} />
        </div>
      </div>
      <div className={cn("grid gap-4", scope === "page" && "lg:grid-cols-[12rem_minmax(0,1fr)]")}>
        {scope === "page" && (
          <ul className="flex max-h-[70vh] gap-2 overflow-auto lg:flex-col" aria-label={t.pagesList}>
            {perPage.map((d, i) => {
              const n = d.added + d.removed;
              return (
                <li key={i} className="shrink-0">
                  <button type="button" onClick={() => setPage(i + 1)} aria-current={page === i + 1} className={cn("flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm", page === i + 1 ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover")}>
                    <span className="tabular-nums">{fmt(t.page, { n: i + 1 })}</span>
                    <Badge variant={n === 0 ? "success" : "warning"}>{n === 0 ? t.same : `+${d.added} -${d.removed}`}</Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="min-w-0 space-y-2">
          <p className="flex flex-wrap items-center gap-3 text-xs text-text-secondary" aria-live="polite">
            <span className="tabular-nums">{fmt(t.summaryLine, { added: r.added, removed: r.removed })}</span>
            <span className="inline-flex items-center gap-1">
              <span className="rounded-sm bg-semantic-error/15 px-1 text-semantic-error line-through">{t.removedWord}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="rounded-sm bg-semantic-success/15 px-1 text-semantic-success">{t.addedWord}</span>
            </span>
            {r.approximate && <span className="text-semantic-warning">{t.approximate}</span>}
          </p>
          <DiffView r={r} t={t} fold={!showAll} showPages={scope === "doc"} />
          {scope === "doc" && (
            <Button size="sm" variant="ghost" onClick={() => setShowAll((x) => !x)}>
              {showAll ? t.foldUnchanged : t.showAll}
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.textNote}</p>
    </div>
  );
}

function DiffView({ r, t, fold, showPages }: { r: DiffResult; t: T; fold: boolean; showPages: boolean }) {
  const toks = layout(r.parts);
  if (!toks.length) return <p className="rounded-2xl border border-border bg-surface-card p-4 text-sm text-text-tertiary">{t.noTextPage}</p>;
  if (r.added + r.removed === 0 && !showPages) return <p className="rounded-2xl border border-border bg-surface-card p-4 text-sm text-text-secondary">{t.noChangesPage}</p>;
  const nodes: ReactNode[] = [];
  let lastPage = 0;
  let i = 0;
  while (i < toks.length) {
    const tk = toks[i];
    if (showPages && tk.op !== "del" && tk.page !== lastPage) {
      lastPage = tk.page;
      nodes.push(
        <span key={`p${i}`} className="my-2 flex items-center gap-2 text-xs font-medium text-text-tertiary">
          <span className="h-px flex-1 bg-border" />
          {fmt(t.page, { n: tk.page })}
          <span className="h-px flex-1 bg-border" />
        </span>,
      );
    }
    // fold long unchanged runs that sit on one page
    if (fold && tk.op === "eq") {
      let j = i;
      while (j < toks.length && toks[j].op === "eq" && toks[j].page === tk.page) j++;
      if (j - i > FOLD) {
        nodes.push(...words(toks.slice(i, i + KEEP), i));
        nodes.push(
          <span key={`f${i}`} className="mx-1 inline-block rounded-md bg-surface-section px-2 text-xs text-text-tertiary tabular-nums">
            {fmt(t.folded, { n: j - i - 2 * KEEP })}
          </span>,
          " ",
        );
        nodes.push(...words(toks.slice(j - KEEP, j), j - KEEP));
        i = j;
        continue;
      }
    }
    nodes.push(...words([tk], i));
    i++;
  }
  return (
    <div dir="auto" className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-2xl border border-border bg-surface-card p-4 text-sm leading-7 text-text-primary [overflow-wrap:anywhere]">
      {nodes}
    </div>
  );
}

function words(list: ReturnType<typeof layout>, at: number): ReactNode[] {
  return list.map((w, k) => {
    const cls = w.op === "del" ? "rounded-sm bg-semantic-error/15 text-semantic-error line-through" : w.op === "ins" ? "rounded-sm bg-semantic-success/15 text-semantic-success" : undefined;
    const tail = w.br ? "\n" : " ";
    return cls ? (
      <span key={at + k}>
        {w.op === "del" ? <del className={cls}>{w.w}</del> : <ins className={cn(cls, "no-underline")}>{w.w}</ins>}
        {tail}
      </span>
    ) : (
      <span key={at + k}>{w.w + tail}</span>
    );
  });
}
