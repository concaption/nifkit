"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ChevronLeft, ChevronRight, Image as ImageIcon, RotateCcw } from "@/components/icons";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { Meter, lines } from "./_party-sc/deck";
import { Likert, Progress, resultPng, shareOrDownload } from "./_party-sc/quiz";
import { scoreAttachment, type AttItem } from "./_party-sc/score";

const PER_PAGE = 8;
const STYLES = ["secure", "anxious", "dismissive", "fearful"] as const;

export default function AttachmentStyleTest({ t, c }: ToolProps) {
  // Lines look like "x+|statement": x anxiety or v avoidance, + normal or - reversed.
  const items: AttItem[] = useMemo(
    () =>
      lines(t.items)
        .map((l) => {
          const [k, ...rest] = l.split("|");
          return { axis: (k[0] === "v" ? "v" : "x") as "x" | "v", rev: k[1] === "-", text: rest.join("|").trim() };
        })
        .filter((x) => x.text),
    [t.items],
  );
  const [ans, setAns] = useState<(number | undefined)[]>([]);
  const [page, setPage] = useState(0);
  const [done, setDone] = useState(false);
  const pages = Math.ceil(items.length / PER_PAGE);
  const answered = ans.filter((x) => x != null).length;
  const labels = [t.l1, t.l2, t.l3, t.l4, t.l5, t.l6, t.l7];
  const slice = items.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  const pageDone = slice.every((_, k) => ans[page * PER_PAGE + k] != null);
  const res = useMemo(() => (done ? scoreAttachment(items, ans as number[]) : null), [done, items, ans]);
  const go = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (res) {
    const style = STYLES[res.style];
    const shareText = fmt(t.shareText, { s: t[`s_${style}`] });
    // Quadrant plot: x = avoidance (1..7), y = anxiety (1..7, up is higher).
    const px = 20 + ((res.v - 1) / 6) * 200;
    const py = 220 - ((res.x - 1) / 6) * 200;
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-10 text-center shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{t.yourStyle}</div>
          <div className="mt-2 text-3xl font-bold text-text-primary">{t[`s_${style}`]}</div>
          <p className="mx-auto mt-3 max-w-xl text-sm text-text-secondary">{t[`d_${style}`]}</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel flex justify-center">
            <svg viewBox="0 0 240 260" className="w-full max-w-xs" role="img" aria-label={fmt(t.plotLabel, { x: res.x.toFixed(1), v: res.v.toFixed(1) })}>
              <rect x="20" y="20" width="100" height="100" className="fill-semantic-warning/10" />
              <rect x="120" y="20" width="100" height="100" className="fill-semantic-error/10" />
              <rect x="20" y="120" width="100" height="100" className="fill-semantic-success/10" />
              <rect x="120" y="120" width="100" height="100" className="fill-semantic-info/10" />
              <rect x="20" y="20" width="200" height="200" className="fill-none stroke-border" />
              <line x1="120" y1="20" x2="120" y2="220" className="stroke-border" strokeDasharray="3 3" />
              <line x1="20" y1="120" x2="220" y2="120" className="stroke-border" strokeDasharray="3 3" />
              <text x="70" y="36" textAnchor="middle" className="fill-text-secondary text-[9px]">{t.s_anxious}</text>
              <text x="170" y="36" textAnchor="middle" className="fill-text-secondary text-[9px]">{t.s_fearful}</text>
              <text x="70" y="212" textAnchor="middle" className="fill-text-secondary text-[9px]">{t.s_secure}</text>
              <text x="170" y="212" textAnchor="middle" className="fill-text-secondary text-[9px]">{t.s_dismissive}</text>
              <text x="120" y="240" textAnchor="middle" className="fill-text-tertiary text-[9px]">{t.axisV}</text>
              <text x="8" y="120" textAnchor="middle" transform="rotate(-90 8 120)" className="fill-text-tertiary text-[9px]">{t.axisX}</text>
              <circle cx={px} cy={py} r="7" className="fill-brand-primary stroke-surface-card" strokeWidth="2" />
            </svg>
          </div>
          <div className="panel space-y-3">
            <Meter label={t.anxiety} value={(res.x - 1) / 6} display={`${res.x.toFixed(1)} / 7`} tone="warning" />
            <Meter label={t.avoidance} value={(res.v - 1) / 6} display={`${res.v.toFixed(1)} / 7`} tone="brand" />
            <p className="text-xs text-text-tertiary">{t.howScored}</p>
          </div>
        </div>
        <p className="rounded-xl border border-border bg-surface-section px-4 py-3 text-xs text-text-secondary">{t.disclaimer}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            className="gap-1.5"
            onClick={async () => {
              const blob = await resultPng({
                title: t.imgTitle,
                big: t[`s_${style}`],
                lines: [fmt(t.imgAnx, { n: res.x.toFixed(1) }), fmt(t.imgAvo, { n: res.v.toFixed(1) })],
                footer: "nifkit.com",
              });
              if (blob) await shareOrDownload(blob, "attachment-style.png", shareText, (b, f) => download(b, f));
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
        {slice.map((it, k) => {
          const idx = page * PER_PAGE + k;
          return (
            <Likert
              key={idx}
              n={idx + 1}
              text={it.text}
              value={ans[idx]}
              points={7}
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
