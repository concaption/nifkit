"use client";
// Start page "Flashcards due" widget (loaded on demand): due counts per deck and a quick review in place.
import Link from "next/link";
import { useState } from "react";
import { Layers } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import StudySession from "@/components/start/focus/StudySession";
import { deckCounts, useCards } from "@/lib/focus/cards";
import { cn } from "@/lib/utils";
import { ACTION, CARD, Label, MUTED, pick, type Ui } from "./common";

export default function FlashcardsWidget({ ui, locale, compact }: { ui: Ui; locale: string; compact: boolean }) {
  const data = useCards();
  const [study, setStudy] = useState<string | null | undefined>(undefined);
  const s = pick(ui, "startC_");
  const f = (k: string, v: Record<string, number>) => (s[k] ?? "").replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? ""));
  const rows = data ? data.decks.map((d) => ({ d, n: deckCounts(data, d.id) })) : [];
  const due = rows.reduce((a, r) => a + r.n.due + r.n.fresh, 0);
  return (
    <section>
      <Label
        icon={<Layers size={13} aria-hidden="true" />}
        action={
          <Link prefetch={false} href={`/${locale}/flashcards/`} className={ACTION}>
            {s.open}
          </Link>
        }
      >
        {ui.startW_flashcards}
      </Label>
      {!data ? (
        <div className="skeleton h-20 rounded-2xl" aria-hidden="true" />
      ) : !data.decks.length ? (
        <p className={MUTED}>{s.empty}</p>
      ) : (
        <div className={cn(CARD, compact ? "p-3" : "p-4")}>
          {study !== undefined ? (
            <StudySession s={s} data={data} deck={study} compact onExit={() => setStudy(undefined)} />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[14px] text-text-primary">
                  <span className="text-[26px] font-semibold tabular-nums">{due}</span> <span className="text-text-secondary">{s.dueToday}</span>
                </p>
                <Button size="sm" variant="primary" disabled={!due} onClick={() => setStudy(null)}>
                  {s.review}
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {rows.slice(0, 6).map(({ d, n }) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate text-[13.5px] text-text-primary" dir="auto">
                      {d.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-[12px] tabular-nums text-text-secondary">
                      {f("dueNew", { d: n.due, n: n.fresh })}
                      <Button size="sm" variant="ghost" disabled={!(n.due + n.fresh)} onClick={() => setStudy(d.id)}>
                        {s.study}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
