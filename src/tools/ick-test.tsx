"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Image as ImageIcon, RotateCcw, ThumbsDown, ThumbsUp, Undo2 } from "@/components/icons";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { Meter, lines } from "./_party-sc/deck";
import { Progress, resultPng, shareOrDownload, useSwipeX } from "./_party-sc/quiz";

const CATS = ["habits", "texting", "dating", "manners", "style"] as const;
const BANDS = [80, 60, 40, 20, 0];

export default function IckTest({ t, c }: ToolProps) {
  // Lines look like "habits|Chews with their mouth open".
  const items = useMemo(
    () =>
      lines(t.icks)
        .map((l) => {
          const [cat, ...rest] = l.split("|");
          return { cat, text: rest.join("|").trim() };
        })
        .filter((x) => x.text),
    [t.icks],
  );
  const [answers, setAnswers] = useState<boolean[]>([]);
  const i = answers.length;
  const done = i >= items.length;
  const answer = (ick: boolean) => !done && setAnswers((a) => [...a, ick]);
  const swipe = useSwipeX((d) => answer(d === "left"));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable]")) return;
      if (e.key === "ArrowLeft") answer(true);
      else if (e.key === "ArrowRight") answer(false);
      else if (e.key === "Backspace") setAnswers((a) => a.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const icks = answers.filter(Boolean).length;
  const score = items.length ? Math.round((icks / items.length) * 100) : 0;
  const band = BANDS.findIndex((b) => score >= b);
  const byCat = CATS.map((k) => {
    const idx = items.map((x, j) => (x.cat === k ? j : -1)).filter((j) => j >= 0);
    const n = idx.filter((j) => answers[j]).length;
    return { k, n, of: idx.length };
  }).filter((x) => x.of);
  const shareText = fmt(t.shareText, { s: score, b: t[`b${band}`] });

  if (done)
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-10 text-center shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t.yourScore}</div>
          <div className="mt-2 text-7xl font-bold tabular-nums text-brand-primary">{score}%</div>
          <div className="mt-3 text-xl font-semibold text-text-primary">{t[`b${band}`]}</div>
          <p className="mx-auto mt-2 max-w-lg text-sm text-text-secondary">{t[`bd${band}`]}</p>
        </div>
        <div className="panel space-y-3">
          <div className="text-sm font-medium text-text-primary">{t.byCat}</div>
          {byCat.map((x) => (
            <Meter key={x.k} label={t[`cat_${x.k}`]} value={x.n / x.of} display={`${x.n} / ${x.of}`} tone={x.n / x.of > 0.6 ? "error" : "brand"} />
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            className="gap-1.5"
            onClick={async () => {
              const blob = await resultPng({ title: t.imgTitle, big: `${score}%`, sub: t[`b${band}`], footer: "nifkit.com" });
              if (blob) await shareOrDownload(blob, "ick-score.png", shareText, (b, f) => download(b, f));
            }}
          >
            <ImageIcon size={16} aria-hidden="true" />
            {t.image}
          </Button>
          <CopyButton text={shareText} c={c} size="md" />
          <Button variant="ghost" className="gap-1.5" onClick={() => setAnswers([])}>
            <RotateCcw size={16} aria-hidden="true" />
            {t.restart}
          </Button>
        </div>
      </div>
    );

  const cur = items[i];
  return (
    <div className="space-y-4">
      <Progress done={i} total={items.length} label={t.progress} />
      <div
        {...swipe}
        aria-live="polite"
        className="touch-pan-y select-none rounded-2xl border border-border bg-surface-card px-5 py-12 text-center shadow-card sm:px-10"
      >
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t[`cat_${cur.cat}`] ?? ""}</div>
        <div className="text-balance text-2xl font-semibold leading-9 text-text-primary" dir="auto">
          {cur.text}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" className="gap-2 border-semantic-error/40 text-semantic-error" onClick={() => answer(true)}>
          <ThumbsDown size={18} aria-hidden="true" />
          {t.ick}
        </Button>
        <Button variant="secondary" size="lg" className="gap-2 border-semantic-success/40 text-semantic-success" onClick={() => answer(false)}>
          <ThumbsUp size={18} aria-hidden="true" />
          {t.fine}
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-text-tertiary">
        <span>{t.keys}</span>
        <Button size="sm" variant="ghost" className="gap-1.5" disabled={!i} onClick={() => setAnswers((a) => a.slice(0, -1))}>
          <Undo2 size={14} aria-hidden="true" />
          {t.undo}
        </Button>
      </div>
    </div>
  );
}
