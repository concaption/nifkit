"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ChevronLeft, ChevronRight, Image as ImageIcon, RotateCcw } from "@/components/icons";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { lines } from "./_party-sc/deck";
import { Likert, Progress, normCdf, resultPng, shareOrDownload } from "./_party-sc/quiz";
import { scoreBig5 } from "./_party-sc/score";

const PER_PAGE = 10;

export default function BigFivePersonalityTest({ t, c }: ToolProps) {
  const items = useMemo(() => lines(t.items).slice(0, 50), [t.items]);
  const [ans, setAns] = useState<(number | undefined)[]>([]);
  const [page, setPage] = useState(0);
  const [done, setDone] = useState(false);
  const pages = Math.ceil(items.length / PER_PAGE);
  const answered = ans.filter((x) => x != null).length;
  const labels = [t.l1, t.l2, t.l3, t.l4, t.l5];
  const slice = items.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  const pageDone = slice.every((_, k) => ans[page * PER_PAGE + k] != null);
  const res = useMemo(() => (done ? scoreBig5(ans as number[], normCdf) : null), [done, ans]);
  const go = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (res) {
    const summary = res.map((r) => `${t[`n_${r.trait}`]} ${r.pct}%`).join(", ");
    const shareText = fmt(t.shareText, { s: summary });
    return (
      <div className="space-y-4">
        <div className="panel space-y-5" aria-live="polite">
          <div className="text-sm font-medium text-text-primary">{t.yourProfile}</div>
          {res.map((r) => {
            const lvl = r.pctl >= 65 ? "hi" : r.pctl <= 35 ? "lo" : "mid";
            return (
              <div key={r.trait}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-base font-semibold text-text-primary">{t[`n_${r.trait}`]}</span>
                  <span className="text-sm tabular-nums text-text-secondary">
                    {r.pct}% <span className="text-text-tertiary">· {fmt(t.pctl, { p: r.pctl })}</span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-section" dir="ltr">
                  <div className="h-full rounded-full bg-brand-primary transition-[width] duration-500" style={{ width: `${r.pct}%` }} />
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-text-tertiary">
                  <span>{t[`lo_${r.trait}`]}</span>
                  <span>{t[`hi_${r.trait}`]}</span>
                </div>
                <p className="mt-1.5 text-sm text-text-secondary">{t[`${lvl}d_${r.trait}`]}</p>
              </div>
            );
          })}
        </div>
        <p className="rounded-xl border border-border bg-surface-section px-4 py-3 text-xs text-text-secondary">{t.about}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            className="gap-1.5"
            onClick={async () => {
              const blob = await resultPng({ title: t.imgTitle, big: "OCEAN", lines: res.map((r) => `${t[`n_${r.trait}`]}: ${r.pct}%`), footer: "nifkit.com" });
              if (blob) await shareOrDownload(blob, "big-five.png", shareText, (b, f) => download(b, f));
            }}
          >
            <ImageIcon size={16} aria-hidden="true" />
            {t.image}
          </Button>
          <CopyButton text={shareText} c={c} size="md" />
          <Button variant="ghost" className="gap-1.5" onClick={() => (setAns([]), setPage(0), setDone(false))}>
            <RotateCcw size={16} aria-hidden="true" />
            {t.restart}
          </Button>
        </div>
        <p className="text-center text-xs text-text-tertiary">{t.credit}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {page === 0 && <p className="text-sm text-text-secondary">{t.intro}</p>}
      <div className="sticky top-2 z-10 rounded-xl border border-border bg-surface-card/95 px-4 py-3 shadow-xs backdrop-blur">
        <Progress done={answered} total={items.length} label={fmt(t.pageOf, { p: page + 1, n: pages })} />
      </div>
      <div className="space-y-3">
        {slice.map((text, k) => {
          const idx = page * PER_PAGE + k;
          return (
            <Likert
              key={idx}
              n={idx + 1}
              text={text}
              value={ans[idx]}
              points={5}
              labels={labels}
              onChange={(v) =>
                setAns((a) => {
                  const n = [...a];
                  n[idx] = v;
                  return n;
                })
              }
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" className="gap-1.5" disabled={page === 0} onClick={() => go(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
          {t.back}
        </Button>
        {page < pages - 1 ? (
          <Button variant="primary" className="gap-1.5" disabled={!pageDone} onClick={() => go(page + 1)}>
            {t.next}
            <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        ) : (
          <Button variant="primary" disabled={answered < items.length} onClick={() => (setDone(true), window.scrollTo({ top: 0, behavior: "smooth" }))}>
            {t.results}
          </Button>
        )}
      </div>
      <p className="text-center text-xs text-text-tertiary">{t.private}</p>
    </div>
  );
}
