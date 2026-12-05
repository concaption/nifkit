"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Image as ImageIcon, RotateCcw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { lines } from "./_party-sc/deck";
import { Progress, resultPng, shareOrDownload } from "./_party-sc/quiz";

const BANDS = [90, 75, 55, 35, 15, 0];

export default function PurityTest({ t, c }: ToolProps) {
  const items = useMemo(() => lines(t.items), [t.items]);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [done, setDone] = useState(false);
  const score = items.length ? Math.round(((items.length - checked.size) / items.length) * 100) : 100;
  const band = BANDS.findIndex((b) => score >= b);
  const toggle = (i: number) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const shareText = fmt(t.shareText, { s: score, b: t[`b${band}`] });
  const image = async () => {
    const blob = await resultPng({ title: t.imgTitle, big: String(score), sub: t[`b${band}`], footer: "nifkit.com" });
    if (blob) await shareOrDownload(blob, "purity-score.png", shareText, (b, f) => download(b, f));
  };

  if (done)
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-10 text-center shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t.yourScore}</div>
          <div className="mt-2 text-7xl font-bold tabular-nums text-brand-primary">{score}</div>
          <div className="mt-3 text-xl font-semibold text-text-primary">{t[`b${band}`]}</div>
          <p className="mx-auto mt-2 max-w-lg text-sm text-text-secondary">{t[`bd${band}`]}</p>
          <p className="mt-3 text-xs text-text-tertiary">{fmt(t.checkedN, { n: checked.size, t: items.length })}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" className="gap-1.5" onClick={image}>
            <ImageIcon size={16} aria-hidden="true" />
            {t.image}
          </Button>
          <CopyButton text={shareText} c={c} size="md" />
          <Button variant="ghost" onClick={() => setDone(false)}>
            {t.back}
          </Button>
          <Button
            variant="ghost"
            className="gap-1.5"
            onClick={() => {
              setChecked(new Set());
              setDone(false);
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            {t.restart}
          </Button>
        </div>
        <p className="text-center text-xs text-text-tertiary">{t.private}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">{t.intro}</p>
      <div className="sticky top-2 z-10 rounded-xl border border-border bg-surface-card/95 px-4 py-3 shadow-xs backdrop-blur">
        <Progress done={checked.size} total={items.length} label={fmt(t.live, { s: score })} />
      </div>
      <ol className="panel divide-y divide-border p-0">
        {items.map((q, i) => (
          <li key={i}>
            <label className={cn("flex cursor-pointer items-start gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-surface-section", checked.has(i) && "bg-brand-primary-light/30")}>
              <Checkbox wrapper="span" checked={checked.has(i)} onChange={() => toggle(i)} />
              <span className="w-7 shrink-0 tabular-nums text-text-tertiary">{i + 1}.</span>
              <span className="text-text-primary" dir="auto">
                {q}
              </span>
            </label>
          </li>
        ))}
      </ol>
      <div className="flex justify-center">
        <Button variant="primary" size="lg" onClick={() => (setDone(true), window.scrollTo({ top: 0, behavior: "smooth" }))}>
          {t.calc}
        </Button>
      </div>
    </div>
  );
}
