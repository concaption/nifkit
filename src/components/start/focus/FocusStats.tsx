"use client";
// Focus stats: today, week, streak, a 12-week heatmap, JSON export/import. Data: IndexedDB via lib/focus/stats.ts
// (dynamic import, so the Start page does not load it unless this widget is shown).
import { useEffect, useRef, useState } from "react";
import { Download, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import type { Session, Summary } from "@/lib/focus/stats";
import { cn } from "@/lib/utils";

type S = Record<string, string>;
type Mod = typeof import("@/lib/focus/stats");
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export default function FocusStats({ s, locale, compact = false }: { s: S; locale: string; compact?: boolean }) {
  const [mod, setMod] = useState<Mod | null>(null);
  const [list, setList] = useState<Session[] | null>(null);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    let off = () => {};
    void import("@/lib/focus/stats").then((m) => {
      if (!live) return;
      setMod(m);
      const load = () => void m.listSessions().then((l) => live && setList(l));
      load();
      off = m.onStatsChange(load);
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  const sum: Summary | null = mod && list ? mod.summarize(list) : null;
  const min = (n: number) => (n >= 60 ? f(s.hours, { h: Math.floor(n / 60), m: n % 60 }) : f(s.min, { n }));
  const cols = mod && sum ? mod.heatmap(sum.perDay) : [];
  const max = Math.max(60, ...cols.flat().map((c) => c?.min ?? 0));
  const level = (m: number) => (m <= 0 ? 0 : m < max * 0.25 ? 1 : m < max * 0.5 ? 2 : m < max * 0.75 ? 3 : 4);
  const dfmt = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });

  const exportIt = async () => {
    if (!mod) return;
    const blob = new Blob([await mod.exportJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nifkit-focus-${mod.dayKey(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="@container space-y-3">
      <dl className={cn("grid gap-2", compact ? "grid-cols-2 @xl:grid-cols-4" : "grid-cols-2 @3xl:grid-cols-4")}>
        {[
          [s.today, sum ? min(sum.today) : "-"],
          [s.week, sum ? min(sum.week) : "-"],
          [s.streak, sum ? (sum.streak === 1 ? s.day : f(s.days, { n: sum.streak })) : "-"],
          [s.sessions, sum ? String(sum.sessions) : "-"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-surface-card px-3 py-2">
            <dt className="text-[12px] text-text-tertiary">{k}</dt>
            <dd className="text-[18px] font-semibold tabular-nums text-text-primary">{v}</dd>
          </div>
        ))}
      </dl>
      {sum && (
        <div>
          <div className="overflow-x-auto pb-1">
            <div role="img" aria-label={`${s.heatmapLabel}. ${s.today}: ${min(sum.today)}. ${s.streak}: ${f(s.days, { n: sum.streak })}.`} className="flex w-max gap-[3px]" dir="ltr">
              {cols.map((col, i) => (
                <div key={i} className="flex flex-col gap-[3px]">
                  {col.map((c, j) =>
                    c ? (
                      <span
                        key={j}
                        title={f(s.cellTitle, { date: dfmt.format(c.date), n: c.min })}
                        className={cn(
                          "block h-3 w-3 rounded-[3px] @xl:h-3.5 @xl:w-3.5",
                          ["bg-surface-section border border-border", "bg-brand-primary/25", "bg-brand-primary/50", "bg-brand-primary/75", "bg-brand-primary"][level(c.min)],
                        )}
                      />
                    ) : (
                      <span key={j} className="block h-3 w-3 @xl:h-3.5 @xl:w-3.5" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-text-tertiary" aria-hidden="true">
            {s.less}
            {[0, 1, 2, 3, 4].map((l) => (
              <span key={l} className={cn("block h-2.5 w-2.5 rounded-[3px]", ["bg-surface-section border border-border", "bg-brand-primary/25", "bg-brand-primary/50", "bg-brand-primary/75", "bg-brand-primary"][l])} />
            ))}
            {s.more}
          </div>
        </div>
      )}
      {sum && !sum.sessions && <p className="text-[12.5px] text-text-tertiary">{s.noSessions}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={exportIt} disabled={!sum?.sessions}>
          <Download size={14} aria-hidden="true" />
          {s.export}
        </Button>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()} disabled={!mod}>
          <Upload size={14} aria-hidden="true" />
          {s.import}
        </Button>
        {!compact && (
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5"
            disabled={!sum?.sessions}
            onClick={() => {
              if (mod && confirm(s.clearConfirm)) void mod.clearSessions();
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            {s.clearStats}
          </Button>
        )}
        <span className="text-[12px] text-text-tertiary">{s.localOnly}</span>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const fl = e.target.files?.[0];
            e.target.value = "";
            if (!fl || !mod) return;
            const n = await mod.importJson(await fl.text());
            setMsg(n < 0 ? s.importBad : f(s.importDone, { n }));
          }}
        />
      </div>
      {msg && (
        <p className="text-[12.5px] text-text-secondary" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
