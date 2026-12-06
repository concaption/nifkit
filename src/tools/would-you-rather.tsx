"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ArrowRight, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, fmt, type ToolProps } from "./kit";
import { lines, useDeck } from "./_party-sc/deck";

const CATS = ["all", "everyday", "food", "powers", "travel", "funny", "deep", "work"] as const;
type Q = { a: string; b: string; cat: string };
type Played = Q & { va: number; vb: number };

export default function WouldYouRather({ t, c }: ToolProps) {
  const [cat, setCat] = useState<(typeof CATS)[number]>("all");
  const [votes, setVotes] = useState<[number, number]>([0, 0]);
  const [history, setHistory] = useState<Played[]>([]);
  const all = useMemo(
    () =>
      CATS.slice(1).flatMap((k) =>
        lines(t[`q_${k}`])
          .map((l) => l.split("||").map((s) => s.trim()))
          .filter((p) => p.length === 2 && p[0] && p[1])
          .map(([a, b]) => ({ a, b, cat: k })),
      ),
    [t],
  );
  const items = useMemo(() => (cat === "all" ? all : all.filter((q) => q.cat === cat)), [all, cat]);
  const deck = useDeck(items, cat);
  const q = deck.card;
  const total = votes[0] + votes[1];

  const next = () => {
    if (q && total) setHistory((h) => [{ ...q, va: votes[0], vb: votes[1] }, ...h].slice(0, 30));
    setVotes([0, 0]);
    deck.draw();
  };
  const vote = (i: 0 | 1, d = 1) => setVotes((v) => (i === 0 ? [Math.max(0, v[0] + d), v[1]] : [v[0], Math.max(0, v[1] + d)]));
  const share = (p: number) => `${Math.round(total ? (p / total) * 100 : 0)}%`;

  const Option = ({ i, text }: { i: 0 | 1; text: string }) => (
    <button
      type="button"
      onClick={() => vote(i)}
      className={cn(
        "relative flex min-h-40 flex-col items-center justify-center overflow-hidden rounded-2xl border px-5 py-8 text-center shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        i === 0 ? "border-brand-primary/40 bg-brand-primary-light/40 hover:bg-brand-primary-light/60" : "border-semantic-info/40 bg-semantic-info/10 hover:bg-semantic-info/20",
      )}
      aria-label={fmt(t.voteFor, { o: text })}
    >
      {total > 0 && <span className={cn("absolute inset-x-0 bottom-0 opacity-20", i === 0 ? "bg-brand-primary" : "bg-semantic-info")} style={{ height: `${(votes[i] / total) * 100}%` }} aria-hidden="true" />}
      <span className="relative text-balance text-lg font-semibold leading-7 text-text-primary sm:text-xl" dir="auto">
        {text}
      </span>
      <span className="relative mt-3 text-sm tabular-nums text-text-secondary">{total ? fmt(t.votes, { n: votes[i], p: share(votes[i]) }) : t.tap}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.category} value={cat} onChange={(v) => setCat(v as typeof cat)} containerClassName="w-full sm:w-60" options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
        <Button variant="primary" className="gap-1.5" onClick={next}>
          {q ? t.next : t.start}
          <ArrowRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <span className="self-center text-xs text-text-tertiary">{fmt(t.count, { n: items.length })}</span>
      </Controls>

      {q ? (
        <div className="space-y-3" aria-live="polite">
          <div className="text-center text-xs font-semibold uppercase tracking-wide text-text-secondary">{t.wyr}</div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
            <Option i={0} text={q.a} />
            <span className="text-center text-sm font-semibold text-text-tertiary">{t.or}</span>
            <Option i={1} text={q.b} />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={!total} onClick={() => setVotes([0, 0])}>
              <Undo2 size={15} aria-hidden="true" />
              {t.clearVotes}
            </Button>
            <CopyButton text={`${t.wyr} ${q.a} ${t.or} ${q.b}?`} c={c} />
          </div>
          <p className="text-center text-xs text-text-tertiary">{t.howVote}</p>
        </div>
      ) : (
        <p className="text-sm text-text-tertiary">{t.intro}</p>
      )}

      {history.length > 0 && (
        <div className="panel">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.history}</div>
          <ul className="space-y-2 text-sm">
            {history.map((h, i) => {
              const tot = h.va + h.vb;
              return (
                <li key={i} className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <span className={cn("min-w-0", h.va >= h.vb ? "font-medium text-text-primary" : "text-text-secondary")} dir="auto">
                      {h.a}
                    </span>
                    <span className={cn("min-w-0 text-end", h.vb > h.va ? "font-medium text-text-primary" : "text-text-secondary")} dir="auto">
                      {h.b}
                    </span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-surface-section" dir="ltr" aria-label={`${h.va} - ${h.vb}`}>
                    <div className="bg-brand-primary" style={{ width: `${(h.va / tot) * 100}%` }} />
                    <div className="bg-semantic-info" style={{ width: `${(h.vb / tot) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
