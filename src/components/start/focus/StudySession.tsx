"use client";
// A flashcard study session (flashcards tool + Start page widget). The queue is fixed when the session starts:
// due reviews first, then today's new cards; "Again" sends a card to the back of the queue.
import { useEffect, useMemo, useRef, useState } from "react";
import { Undo2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { isNew, previewLabel, putCards, schedule, studyQueue, type Card, type CardData, type Grade } from "@/lib/focus/cards";
import { cn } from "@/lib/utils";
import MdLite from "./MdLite";

type S = Record<string, string>;
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const GRADES: { g: Grade; key: string; cls: string }[] = [
  { g: 1, key: "again", cls: "text-semantic-error" },
  { g: 2, key: "hard", cls: "text-semantic-warning" },
  { g: 3, key: "good", cls: "text-semantic-success" },
  { g: 4, key: "easy", cls: "text-brand-primary" },
];

export default function StudySession({ s, data, deck, compact = false, hotkeys = false, reverse = false, onExit }: { s: S; data: CardData; deck: string | null; compact?: boolean; hotkeys?: boolean; reverse?: boolean; onExit?: () => void }) {
  const [queue, setQueue] = useState<string[] | null>(null);
  const [shown, setShown] = useState(false);
  const [stats, setStats] = useState({ done: 0, again: 0 });
  const [history, setHistory] = useState<{ prev: Card; queue: string[]; stats: { done: number; again: number } }[]>([]);
  const byId = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards]);
  const box = useRef<HTMLDivElement>(null);

  // Build the queue once per deck/session.
  useEffect(() => {
    setQueue(studyQueue(data, deck).map((c) => c.id));
    setShown(false);
    setStats({ done: 0, again: 0 });
    setHistory([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck]);

  const live = queue?.filter((id) => byId.has(id)) ?? [];
  const card = live.length ? byId.get(live[0])! : null;

  const grade = (g: Grade) => {
    if (!card || !shown || !queue) return;
    const next = schedule(card, g);
    void putCards([next]);
    setHistory((h) => [...h.slice(-19), { prev: card, queue, stats }]);
    const rest = live.slice(1);
    setQueue(g === 1 ? [...rest, card.id] : rest);
    setStats((x) => ({ done: x.done + 1, again: x.again + (g === 1 ? 1 : 0) }));
    setShown(false);
    box.current?.focus();
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    void putCards([last.prev]);
    setQueue(last.queue);
    setStats(last.stats);
    setHistory((h) => h.slice(0, -1));
    setShown(true);
  };

  useEffect(() => {
    if (!hotkeys) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable],[role=dialog]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!shown && (e.code === "Space" || e.key === "Enter") && !(e.target as HTMLElement).closest("button")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        grade(Number(e.key) as Grade);
      } else if (e.key === "z" || e.key === "u") undo();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  if (!queue) return null;
  if (!card)
    return (
      <div className="space-y-3 py-4 text-center">
        <p className="text-[15px] font-semibold text-text-primary">{stats.done ? s.sessionDone : s.nothingDue}</p>
        {stats.done > 0 && <p className="text-[13px] text-text-secondary">{f(s.sessionStats, { n: stats.done, a: stats.again })}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          {history.length > 0 && (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={undo}>
              <Undo2 size={14} aria-hidden="true" />
              {s.undo}
            </Button>
          )}
          {onExit && (
            <Button size="sm" variant="secondary" onClick={onExit}>
              {s.close}
            </Button>
          )}
        </div>
      </div>
    );

  const [q, a] = reverse ? [card.back, card.front] : [card.front, card.back];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 text-[12px] text-text-tertiary">
        <span>
          {f(s.remaining, { n: live.length })}
          {isNew(card) && <span className="ms-2 rounded-full bg-brand-primary-light px-1.5 py-0.5 text-[11px] font-medium text-brand-primary">{s.newBadge}</span>}
        </span>
        <span className="flex items-center gap-1">
          {history.length > 0 && (
            <IconButton label={s.undo} size="sm" onClick={undo}>
              <Undo2 aria-hidden="true" />
            </IconButton>
          )}
          {onExit && (
            <IconButton label={s.close} size="sm" onClick={onExit}>
              <X aria-hidden="true" />
            </IconButton>
          )}
        </span>
      </div>
      <div ref={box} tabIndex={-1} className={cn("rounded-xl border border-border bg-surface-card text-center outline-none", compact ? "px-3 py-4" : "px-4 py-8")} aria-live="polite">
        <MdLite text={q} className={cn("break-words text-text-primary", compact ? "text-[16px] leading-6" : "text-[20px] leading-8")} />
        {shown && (
          <>
            <hr className="my-4 border-border" />
            <MdLite text={a} className={cn("break-words text-text-secondary", compact ? "text-[14.5px] leading-6" : "text-[17px] leading-7")} />
          </>
        )}
      </div>
      {!shown ? (
        <Button variant="primary" className="w-full" onClick={() => setShown(true)}>
          {s.show}
          {hotkeys && <span className="ms-2 text-[11px] opacity-70">Space</span>}
        </Button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map(({ g, key, cls }) => (
            <button
              key={g}
              type="button"
              onClick={() => grade(g)}
              className="flex flex-col items-center rounded-xl border border-border bg-surface-card px-1 py-2 text-[13px] font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
            >
              <span>{s[key]}</span>
              <span className={cn("text-[11.5px] tabular-nums", cls)} dir="ltr">
                {previewLabel(card, g)}
                {hotkeys && <span className="ms-1 text-text-tertiary">{g}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
