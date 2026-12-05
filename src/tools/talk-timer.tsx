"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Fullscreen, FullscreenExit, Pause, Play, Plus, RotateCcw, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { CopyButton, Panel, fmt, type ToolProps } from "./kit";
import { Chips, move, uid } from "./_devdocs/ui";

type Section = { id: string; name: string; minutes: number };

const KEY = "toolkit:talk-timer";
const EXAMPLE: Section[] = [
  { id: "a", name: "Intro and hook", minutes: 3 },
  { id: "b", name: "The problem", minutes: 5 },
  { id: "c", name: "Live demo", minutes: 10 },
  { id: "d", name: "Lessons learned", minutes: 7 },
  { id: "e", name: "Wrap-up", minutes: 2 },
  { id: "f", name: "Questions", minutes: 3 },
];

/** m:ss (or h:mm:ss), with a sign when asked. */
function mmss(ms: number, signed = false) {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const body = h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
  return (neg ? "-" : signed ? "+" : "") + body;
}

export default function TalkTimer({ t, c }: ToolProps) {
  const [sections, setSections] = useState<Section[]>(EXAMPLE);
  const [idx, setIdx] = useState(0);
  const [actual, setActual] = useState<number[]>([]); // ms spent per section (completed part)
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [, tick] = useState(0);
  const [full, setFull] = useState(false);
  const since = useRef<number | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (Array.isArray(saved) && saved.length) setSections(saved);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(sections));
    } catch {}
  }, [sections]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const liveMs = running && since.current != null ? Date.now() - since.current : 0;
  const spent = (i: number) => (actual[i] ?? 0) + (i === idx ? liveMs : 0);

  /** Fold the running stretch into the current section. */
  const bank = useCallback(() => {
    if (since.current == null) return;
    const d = Date.now() - since.current;
    since.current = Date.now();
    setActual((a) => {
      const n = a.slice();
      n[idx] = (n[idx] ?? 0) + d;
      return n;
    });
  }, [idx]);

  const toggle = useCallback(() => {
    if (done) return;
    if (running) {
      bank();
      since.current = null;
      setRunning(false);
    } else {
      since.current = Date.now();
      setRunning(true);
    }
  }, [running, done, bank]);

  const go = useCallback(
    (d: number) => {
      if (done) {
        if (d < 0) setDone(false);
        return;
      }
      bank();
      const to = idx + d;
      if (to >= sections.length) {
        since.current = null;
        setRunning(false);
        setDone(true);
        return;
      }
      setIdx(Math.max(0, to));
    },
    [bank, idx, sections.length, done],
  );

  const reset = useCallback(() => {
    since.current = null;
    setRunning(false);
    setDone(false);
    setIdx(0);
    setActual([]);
  }, []);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else stage.current?.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable], [role=listbox]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " || e.key === "k") toggle();
      else if (e.key === "ArrowRight" || e.key === "n" || e.key === "PageDown") go(1);
      else if (e.key === "ArrowLeft" || e.key === "p" || e.key === "PageUp") go(-1);
      else if (e.key === "r") reset();
      else if (e.key === "f") fullscreen();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, go, reset, fullscreen]);

  const cur = sections[idx];
  const plannedMs = (cur?.minutes ?? 0) * 60_000;
  const remaining = plannedMs - spent(idx);
  const totalPlanned = sections.reduce((n, s) => n + s.minutes * 60_000, 0);
  const totalSpent = sections.reduce((n, _, i) => n + spent(i), 0);
  // Behind (+) or ahead (-) of plan: finished sections count fully; the current one only once it runs over.
  const drift = sections.slice(0, idx).reduce((n, s, i) => n + spent(i) - s.minutes * 60_000, 0) + Math.max(0, -remaining);
  const state = done ? "done" : remaining < 0 ? "over" : remaining <= Math.min(60_000, plannedMs * 0.2) ? "warn" : "ok";
  const started = totalSpent > 0 || running;
  const pct = plannedMs ? Math.min(100, (spent(idx) / plannedMs) * 100) : 100;

  const LENGTHS = [5, 10, 20, 30, 45];
  const totalMin = Math.round(totalPlanned / 60_000);
  /** Scale every section so the plan adds up to `target` minutes (whole minutes, at least 1 each). */
  const fitTo = (target: number) =>
    setSections((l) => {
      const sum = l.reduce((n, x) => n + x.minutes, 0) || l.length;
      const next = l.map((x) => ({ ...x, minutes: Math.max(1, Math.round(((x.minutes || 1) * target) / sum)) }));
      const diff = target - next.reduce((n, x) => n + x.minutes, 0);
      const big = next.reduce((bi, x, i) => (x.minutes > next[bi].minutes ? i : bi), 0);
      next[big] = { ...next[big], minutes: Math.max(1, next[big].minutes + diff) };
      return next;
    });
  const upd = (id: string, p: Partial<Section>) => setSections((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const summary = [
    `${t.section}\t${t.planned}\t${t.actual}\t${t.diff}`,
    ...sections.map((s, i) => `${s.name}\t${mmss(s.minutes * 60_000)}\t${mmss(spent(i))}\t${mmss(spent(i) - s.minutes * 60_000, true)}`),
    `${t.total}\t${mmss(totalPlanned)}\t${mmss(totalSpent)}\t${mmss(totalSpent - totalPlanned, true)}`,
  ].join("\n");

  return (
    <div className="space-y-4">
      <div
        ref={stage}
        className={cn(
          "relative flex flex-col overflow-hidden rounded-2xl border p-5 transition-colors sm:p-8",
          full ? "h-screen justify-center rounded-none border-0 p-10" : "min-h-[22rem]",
          state === "over" ? "border-semantic-error/40 bg-semantic-error/10" : state === "warn" ? "border-semantic-warning/40 bg-semantic-warning/10" : "border-border bg-surface-card",
          full && state === "ok" && "bg-surface-page",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-secondary">
          <span className="tabular-nums">{done ? t.finished : fmt(t.sectionOf, { n: idx + 1, total: sections.length })}</span>
          <span className="tabular-nums" dir="ltr">
            {mmss(totalSpent)} / {mmss(totalPlanned)}
          </span>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center py-6 text-center" aria-live="off">
          <p className={cn("max-w-full truncate font-semibold text-text-primary", full ? "text-5xl" : "text-2xl sm:text-3xl")} dir="auto">
            {done ? t.doneTitle : cur?.name || t.untitled}
          </p>
          <p
            className={cn(
              "mt-2 font-semibold leading-none tabular-nums tracking-tight",
              full ? "text-[20vw]" : "text-7xl sm:text-8xl",
              state === "over" ? "text-semantic-error" : state === "warn" ? "text-semantic-warning" : "text-text-primary",
            )}
            dir="ltr"
            role="timer"
            aria-label={t.remaining}
          >
            {done ? mmss(totalSpent) : remaining < 0 ? mmss(-remaining, true) : mmss(remaining + 999)}
          </p>
          <p className={cn("mt-3 text-text-secondary", full ? "text-2xl" : "text-sm")}>
            {done ? fmt(t.doneLine, { diff: mmss(totalSpent - totalPlanned, true) }) : state === "over" ? t.over : started ? (drift > 1000 ? fmt(t.behind, { t: mmss(drift) }) : t.onTrack) : t.ready}
          </p>
          <div className="mt-6 flex h-2 w-full max-w-xl gap-1" aria-hidden="true">
            {sections.map((sec, i) => {
              const fillPct = i < idx || done ? 100 : i === idx ? pct : 0;
              const late = spent(i) > sec.minutes * 60_000 && spent(i) > 0;
              return (
                <div key={sec.id} className="h-full min-w-1 overflow-hidden rounded-full bg-surface-section" style={{ flex: Math.max(sec.minutes, 0.5) }} title={sec.name}>
                  <div className={cn("h-full rounded-full transition-[width] duration-200", late ? "bg-semantic-error" : i === idx && state === "warn" ? "bg-semantic-warning" : "bg-brand-primary")} style={{ width: `${fillPct}%` }} />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={cn("min-w-0 truncate text-text-secondary", full ? "text-xl" : "text-sm")} dir="auto">
            {!done && sections[idx + 1] ? fmt(t.next, { name: sections[idx + 1].name || t.untitled, m: sections[idx + 1].minutes }) : !done ? t.lastSection : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label={t.prev} onClick={() => go(-1)} disabled={idx === 0 && !done}>
              <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
            </IconButton>
            <Button type="button" variant="primary" className="min-w-28 gap-1.5" onClick={toggle} disabled={done || !sections.length}>
              {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              {running ? t.pause : started ? t.resume : t.start}
            </Button>
            <IconButton label={t.nextBtn} onClick={() => go(1)} disabled={done}>
              <ChevronRight size={18} aria-hidden="true" className="rtl:rotate-180" />
            </IconButton>
            <IconButton label={t.reset} onClick={reset} disabled={!started && !done}>
              <RotateCcw size={17} aria-hidden="true" />
            </IconButton>
            <IconButton label={full ? t.exitFull : t.full} onClick={fullscreen}>
              {full ? <FullscreenExit size={17} aria-hidden="true" /> : <Fullscreen size={17} aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-tertiary">
        <span>
          <Kbd>Space</Kbd> {t.kStart}
        </span>
        <span>
          <Kbd>→</Kbd> / <Kbd>N</Kbd> {t.kNext}
        </span>
        <span>
          <Kbd>←</Kbd> / <Kbd>P</Kbd> {t.kPrev}
        </span>
        <span>
          <Kbd>F</Kbd> {t.kFull}
        </span>
        <span>
          <Kbd>R</Kbd> {t.kReset}
        </span>
      </p>

      <div className={cn("grid gap-4 lg:items-start", (started || done) && "lg:grid-cols-2")}>
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.sections}</h2>
            <span className="text-xs tabular-nums text-text-tertiary">{fmt(t.totalPlanned, { m: totalMin })}</span>
          </div>
          {!started && (
            <Chips
              label={t.fitTo}
              value={String(totalMin)}
              onChange={(v) => fitTo(Number(v))}
              options={LENGTHS.map((m) => ({ value: String(m), label: <span dir="ltr">{m} min</span> }))}
            />
          )}
          <ol className="space-y-2">
            {sections.map((s, i) => (
              <li key={s.id} className={cn("flex items-center gap-2 rounded-xl p-1", i === idx && !done && "bg-brand-primary-light/50")}>
                <span className="w-5 shrink-0 text-center text-xs tabular-nums text-text-tertiary">{i + 1}</span>
                <input className="field h-9 min-w-0 flex-1" dir="auto" aria-label={fmt(t.sectionName, { n: i + 1 })} value={s.name} onChange={(e) => upd(s.id, { name: e.target.value })} />
                <div className="w-32 shrink-0">
                  <NumberField aria-label={t.minutes} value={s.minutes} onChange={(v) => upd(s.id, { minutes: v ?? 0 })} min={0} max={240} step={1} />
                </div>
                <div className="hidden shrink-0 sm:flex">
                  <IconButton size="sm" label={c.moveUp} disabled={i === 0} onClick={() => setSections((l) => move(l, i, i - 1))}>
                    <ArrowUp size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton size="sm" label={c.moveDown} disabled={i === sections.length - 1} onClick={() => setSections((l) => move(l, i, i + 1))}>
                    <ArrowDown size={14} aria-hidden="true" />
                  </IconButton>
                </div>
                <IconButton size="sm" variant="danger" label={c.remove} disabled={sections.length <= 1 || started} onClick={() => setSections((l) => l.filter((x) => x.id !== s.id))}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ol>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={started} onClick={() => setSections((l) => [...l, { id: uid(), name: "", minutes: 5 }])}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </Button>
          {started && <p className="text-xs text-text-tertiary">{t.lockedHint}</p>}
        </Panel>

        {(started || done) && <Panel>
          <div className="mb-3 flex min-h-8 items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.summaryTitle}</h2>
            <CopyButton text={summary} c={c} />
          </div>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-secondary">
                  <th scope="col" className="py-2 pe-3 text-start font-medium">{t.section}</th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">{t.planned}</th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">{t.actual}</th>
                  <th scope="col" className="py-2 text-end font-medium">{t.diff}</th>
                </tr>
              </thead>
              <tbody>
                {sections.map((s, i) => {
                  const d = spent(i) - s.minutes * 60_000;
                  const touched = spent(i) > 0;
                  return (
                    <tr key={s.id} className="border-b border-border last:border-0">
                      <td className="max-w-[10rem] truncate py-2 pe-3 text-text-primary" dir="auto">{s.name || t.untitled}</td>
                      <td className="py-2 pe-3 text-end tabular-nums text-text-secondary" dir="ltr">{mmss(s.minutes * 60_000)}</td>
                      <td className="py-2 pe-3 text-end tabular-nums text-text-primary" dir="ltr">{touched ? mmss(spent(i)) : "-"}</td>
                      <td className={cn("py-2 text-end tabular-nums", !touched ? "text-text-muted" : d > 0 ? "text-semantic-error" : "text-semantic-success")} dir="ltr">
                        {touched && (i < idx || done || d > 0) ? mmss(d, true) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border font-semibold">
                  <td className="py-2 pe-3 text-text-primary">{t.total}</td>
                  <td className="py-2 pe-3 text-end tabular-nums" dir="ltr">{mmss(totalPlanned)}</td>
                  <td className="py-2 pe-3 text-end tabular-nums" dir="ltr">{mmss(totalSpent)}</td>
                  <td className={cn("py-2 text-end tabular-nums", totalSpent > totalPlanned ? "text-semantic-error" : "text-text-secondary")} dir="ltr">
                    {done ? mmss(totalSpent - totalPlanned, true) : "-"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>}
      </div>
    </div>
  );
}
