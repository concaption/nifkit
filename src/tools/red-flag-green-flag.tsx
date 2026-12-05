"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Flag, Image as ImageIcon, RotateCcw, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { Meter, lines } from "./_party-sc/deck";
import { Progress, resultPng, shareOrDownload, useSwipeX } from "./_party-sc/quiz";

type Rating = "r" | "b" | "g";
const VAL: Record<Rating, number> = { r: 1, b: 0.5, g: 0 };
const PROFILES = ["p0", "p1", "p2", "p3", "p4"];

export default function RedFlagGreenFlag({ t, c }: ToolProps) {
  // Lines look like "r|Behaviour": the usual verdict (r red, g green, b beige / it depends), then the text.
  const items = useMemo(
    () =>
      lines(t.items)
        .map((l) => {
          const [k, ...rest] = l.split("|");
          return { usual: (["r", "g", "b"].includes(k) ? k : "b") as Rating, text: rest.join("|").trim() };
        })
        .filter((x) => x.text),
    [t.items],
  );
  const [ans, setAns] = useState<Rating[]>([]);
  const i = ans.length;
  const done = i >= items.length;
  const rate = (r: Rating) => !done && setAns((a) => [...a, r]);
  const swipe = useSwipeX((d) => rate(d === "left" ? "r" : "g"));

  const res = useMemo(() => {
    if (!done || !items.length) return null;
    const mine = ans.reduce((a, r) => a + VAL[r], 0) / items.length;
    const usual = items.reduce((a, x) => a + VAL[x.usual], 0) / items.length;
    const lenient = items.filter((x, k) => x.usual === "r" && ans[k] === "g").map((x) => x.text);
    const strict = items.filter((x, k) => x.usual === "g" && ans[k] === "r").map((x) => x.text);
    const agree = items.filter((x, k) => x.usual === ans[k]).length / items.length;
    const diff = mine - usual; // > 0 stricter than usual
    const p = diff > 0.15 ? 0 : diff > 0.05 ? 1 : diff >= -0.05 ? 2 : diff >= -0.15 ? 3 : 4;
    return { mine, usual, lenient, strict, agree, p, reds: ans.filter((r) => r === "r").length, greens: ans.filter((r) => r === "g").length };
  }, [done, ans, items]);

  if (res) {
    const share = fmt(t.shareText, { p: t[PROFILES[res.p]], r: res.reds, g: res.greens });
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-10 text-center shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t.profile}</div>
          <div className="mt-2 text-3xl font-bold text-text-primary">{t[PROFILES[res.p]]}</div>
          <p className="mx-auto mt-2 max-w-lg text-sm text-text-secondary">{t[`${PROFILES[res.p]}d`]}</p>
          <p className="mt-3 text-sm tabular-nums text-text-secondary">{fmt(t.counts, { r: res.reds, b: items.length - res.reds - res.greens, g: res.greens })}</p>
        </div>
        <div className="panel space-y-3">
          <Meter label={t.yourStrict} value={res.mine} tone="error" />
          <Meter label={t.usualStrict} value={res.usual} tone="warning" />
          <Meter label={t.agreement} value={res.agree} tone="success" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.letSlide}</div>
            {res.lenient.length ? (
              <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
                {res.lenient.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noneSlide}</p>
            )}
          </div>
          <div className="panel">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.strictOn}</div>
            {res.strict.length ? (
              <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
                {res.strict.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noneStrict}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            className="gap-1.5"
            onClick={async () => {
              const blob = await resultPng({ title: t.imgTitle, big: `${res.reds}:${res.greens}`, sub: t[PROFILES[res.p]], lines: [t.imgLine], footer: "nifkit.com" });
              if (blob) await shareOrDownload(blob, "red-flag-profile.png", share, (b, f) => download(b, f));
            }}
          >
            <ImageIcon size={16} aria-hidden="true" />
            {t.image}
          </Button>
          <CopyButton text={share} c={c} size="md" />
          <Button variant="ghost" className="gap-1.5" onClick={() => setAns([])}>
            <RotateCcw size={16} aria-hidden="true" />
            {t.restart}
          </Button>
        </div>
      </div>
    );
  }

  const cur = items[i];
  return (
    <div className="space-y-4">
      <Progress done={i} total={items.length} label={t.progress} />
      <div {...swipe} aria-live="polite" className="touch-pan-y select-none rounded-2xl border border-border bg-surface-card px-5 py-12 text-center shadow-card sm:px-10">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.theyDo}</div>
        <div className="text-balance text-2xl font-semibold leading-9 text-text-primary" dir="auto">
          {cur?.text}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(["r", "b", "g"] as Rating[]).map((r) => (
          <Button
            key={r}
            variant="secondary"
            size="lg"
            className={cn("gap-1.5", r === "r" && "border-semantic-error/40 text-semantic-error", r === "g" && "border-semantic-success/40 text-semantic-success")}
            onClick={() => rate(r)}
          >
            <Flag size={16} aria-hidden="true" />
            {t[`btn_${r}`]}
          </Button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-text-tertiary">
        <span>{t.hint}</span>
        <Button size="sm" variant="ghost" className="gap-1.5" disabled={!i} onClick={() => setAns((a) => a.slice(0, -1))}>
          <Undo2 size={14} aria-hidden="true" />
          {t.undo}
        </Button>
      </div>
    </div>
  );
}
