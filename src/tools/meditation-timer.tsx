"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Square, Trash2, Volume2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { getCtx } from "@/lib/focus/audio";
import { dayOf, saveFile } from "@/lib/focus/idb";
import { cn } from "@/lib/utils";
import { BELLS, strike, type BellKind } from "./_focus/bells";
import { Stat, Stats, fmt, type ToolProps } from "./kit";
import { intlLocale } from "@/lib/i18n";

// Meditation timer: preparation countdown, synthesized bells (start, intervals, end), pause/resume, a session log
// with streak and totals, JSON export. Bells are scheduled on the audio clock so they stay on time in a background
// tab. Settings "nifkit:meditation", log "nifkit:meditation-log" (this browser only).
type Prefs = { minutes: number; prep: number; every: number; bell: BellKind; volume: number };
type Entry = { start: number; min: number; planned: number };
const PKEY = "nifkit:meditation";
const LKEY = "nifkit:meditation-log";
const DEF: Prefs = { minutes: 10, prep: 10, every: 0, bell: "bowl", volume: 70 };
const PREPS = [0, 5, 10, 15, 30, 60];
const EVERY = [0, 1, 2, 3, 5, 10, 15, 20, 30];

function cleanPrefs(v: unknown): Prefs {
  const r = (v ?? {}) as Partial<Prefs>;
  return {
    minutes: Math.max(1, Math.min(240, Math.round(Number(r.minutes) || DEF.minutes))),
    prep: PREPS.includes(Number(r.prep)) ? Number(r.prep) : DEF.prep,
    every: EVERY.includes(Number(r.every)) ? Number(r.every) : DEF.every,
    bell: BELLS.includes(r.bell as BellKind) ? (r.bell as BellKind) : DEF.bell,
    volume: Number.isFinite(r.volume) ? Math.max(0, Math.min(100, Number(r.volume))) : DEF.volume,
  };
}
function loadLog(): Entry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LKEY) || "[]");
    return (Array.isArray(v) ? v : []).filter((e) => e && Number.isFinite(e.start) && Number.isFinite(e.min)).slice(-2000);
  } catch {
    return [];
  }
}
const clock = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? h + ":" : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** Run = sit start time (ms, may be in the future during prep) plus the planned end. */
type Run = { prepStart: number; sitStart: number; end: number; paused: number | null };

export default function MeditationTimer({ t }: ToolProps) {
  const [p, setP] = useState<Prefs>(DEF);
  const [log, setLog] = useState<Entry[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [done, setDone] = useState(false);
  const [clearing, setClearing] = useState(false);
  const cancels = useRef<(() => void)[]>([]);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    try {
      setP(cleanPrefs(JSON.parse(localStorage.getItem(PKEY) || "null")));
    } catch {}
    setLog(loadLog());
  }, []);
  const set = (patch: Partial<Prefs>) =>
    setP((cur) => {
      const next = cleanPrefs({ ...cur, ...patch });
      try {
        localStorage.setItem(PKEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const saveLog = (next: Entry[]) => {
    setLog(next);
    try {
      localStorage.setItem(LKEY, JSON.stringify(next));
    } catch {}
  };

  const cancelBells = () => {
    cancels.current.forEach((c) => c());
    cancels.current = [];
  };
  /** Schedule every bell still ahead of `from` (ms) for this run. */
  const scheduleBells = (r: Run, from: number) => {
    const ctx = getCtx();
    if (!ctx) return;
    cancelBells();
    const vol = (p.volume / 100) ** 2;
    const toAudio = (ms: number) => ctx.currentTime + Math.max(0, (ms - Date.now()) / 1000) + 0.05;
    const times: number[] = [r.sitStart];
    if (p.every) for (let x = r.sitStart + p.every * 60000; x < r.end - 1000; x += p.every * 60000) times.push(x);
    for (const x of times) if (x >= from - 200) cancels.current.push(strike(ctx, toAudio(x), p.bell, vol));
    // Three strikes at the end.
    [0, 2500, 5000].forEach((d) => r.end + d >= from && cancels.current.push(strike(ctx, toAudio(r.end + d), p.bell, vol * (d ? 0.8 : 1))));
  };

  const lockScreen = async () => {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      wake.current = (await wl?.request("screen")) ?? null;
    } catch {}
  };
  const unlockScreen = () => {
    void wake.current?.release().catch(() => {});
    wake.current = null;
  };

  const begin = () => {
    getCtx();
    const t0 = Date.now();
    const sitStart = t0 + p.prep * 1000;
    const r = { prepStart: t0, sitStart, end: sitStart + p.minutes * 60000, paused: null };
    setRun(r);
    setDone(false);
    scheduleBells(r, t0);
    void lockScreen();
  };
  const pause = () => {
    if (!run) return;
    cancelBells();
    setRun({ ...run, paused: Date.now() });
    unlockScreen();
  };
  const resume = () => {
    if (!run?.paused) return;
    getCtx();
    const shift = Date.now() - run.paused;
    const r = { prepStart: run.prepStart + shift, sitStart: run.sitStart + shift, end: run.end + shift, paused: null };
    setRun(r);
    scheduleBells(r, Date.now());
    void lockScreen();
  };
  const finish = (complete: boolean) => {
    if (!run) return;
    const stopAt = complete ? run.end : (run.paused ?? Date.now());
    const sat = Math.floor(Math.max(0, stopAt - run.sitStart) / 60000);
    if (sat >= 1) saveLog([...loadLog(), { start: run.sitStart, min: sat, planned: Math.round((run.end - run.sitStart) / 60000) }]);
    if (!complete) cancelBells();
    setRun(null);
    setDone(complete);
    unlockScreen();
  };

  useEffect(() => {
    if (!run || run.paused) return;
    const iv = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(iv);
  }, [run]);
  useEffect(() => {
    if (run && !run.paused && now >= run.end) finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  // Re-take the wake lock when the tab becomes visible again; release on unmount.
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && run && !run.paused && void lockScreen();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  });
  useEffect(
    () => () => {
      cancelBells();
      unlockScreen();
    },
    [],
  );

  const at = run?.paused ?? now;
  const inPrep = !!run && at < run.sitStart;
  const left = run ? (inPrep ? (run.sitStart - at) / 1000 : (run.end - at) / 1000) : p.minutes * 60;
  const frac = run && !inPrep ? Math.min(1, (at - run.sitStart) / (run.end - run.sitStart)) : 0;
  const R = 46;
  const C = 2 * Math.PI * R;

  // Stats.
  const today = dayOf();
  const perDay = new Map<string, number>();
  for (const e of log) perDay.set(dayOf(e.start), (perDay.get(dayOf(e.start)) ?? 0) + e.min);
  let streak = 0;
  const d = new Date();
  if (!perDay.get(today)) d.setDate(d.getDate() - 1);
  while (perDay.get(dayOf(d))) streak++, d.setDate(d.getDate() - 1);
  const weekAgo = Date.now() - 7 * 86400000;
  const locale = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
  const df = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <section className="panel flex flex-col items-center gap-4" aria-label={t.timer}>
          <div className="relative grid h-60 w-60 place-items-center sm:h-64 sm:w-64">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="50" cy="50" r={R} fill="none" strokeWidth="2.5" className="stroke-border" />
              <circle cx="50" cy="50" r={R} fill="none" strokeWidth="2.5" strokeLinecap="round" className="stroke-brand-primary" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
            </svg>
            <div className="relative text-center">
              <p className="text-[13px] text-text-secondary">{run ? (run.paused ? t.paused : inPrep ? t.prepare : t.sitting) : done ? t.complete : t.ready}</p>
              <p className="text-[52px] font-semibold tabular-nums leading-[60px] tracking-tight text-text-primary" dir="ltr" role="timer" aria-label={`${t.left}: ${clock(left)}`}>
                {clock(left)}
              </p>
              {run && p.every > 0 && !inPrep && <p className="text-[12px] text-text-tertiary">{fmt(t.everyNote, { n: p.every })}</p>}
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            {run ? (run.paused ? t.paused : inPrep ? t.prepare : t.sitting) : done ? t.complete : ""}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {!run ? (
              <Button variant="primary" size="lg" className="min-w-32 gap-2" onClick={begin}>
                <Play size={18} aria-hidden="true" />
                {t.begin}
              </Button>
            ) : (
              <>
                <Button variant="primary" size="lg" className="min-w-32 gap-2" onClick={run.paused ? resume : pause}>
                  {run.paused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
                  {run.paused ? t.resume : t.pause}
                </Button>
                <Button variant="secondary" size="lg" className="gap-2" onClick={() => finish(false)}>
                  <Square size={16} aria-hidden="true" />
                  {t.end}
                </Button>
              </>
            )}
          </div>
        </section>
        <section className="panel space-y-4" aria-labelledby="mt-settings">
          <h2 id="mt-settings" className="text-[14px] font-semibold text-text-primary">
            {t.settings}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField label={t.duration} value={p.minutes} onChange={(v) => v && set({ minutes: v })} min={1} max={240} suffix={t.min} disabled={!!run} />
            <Select size="sm" label={t.prepTime} value={String(p.prep)} disabled={!!run} onChange={(v) => set({ prep: Number(v) })} options={PREPS.map((s) => ({ value: String(s), label: s ? fmt(t.seconds, { n: s }) : t.none }))} />
            <Select size="sm" label={t.interval} value={String(p.every)} disabled={!!run} onChange={(v) => set({ every: Number(v) })} options={EVERY.map((m) => ({ value: String(m), label: m ? fmt(t.everyMin, { n: m }) : t.none }))} />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Segmented value={p.bell} onChange={(v) => set({ bell: v })} label={t.bell} showLabel options={BELLS.map((b) => ({ value: b, label: t[`bell_${b}`] }))} />
            <IconButton
              label={t.test}
              variant="secondary"
              onClick={() => {
                const ctx = getCtx();
                if (ctx) strike(ctx, ctx.currentTime + 0.05, p.bell, (p.volume / 100) ** 2);
              }}
            >
              <Volume2 aria-hidden="true" />
            </IconButton>
          </div>
          <Slider label={t.volume} value={p.volume} min={0} max={100} step={1} onChange={(v) => set({ volume: v })} thumbLabel={t.volume} formatValue={(v) => `${v}%`} />
          <p className="text-[12.5px] leading-5 text-text-tertiary">{t.note}</p>
        </section>
      </div>
      <section className="panel space-y-3" aria-labelledby="mt-log">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="mt-log" className="text-[14px] font-semibold text-text-primary">
            {t.log}
          </h2>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={!log.length} onClick={() => saveFile(JSON.stringify({ app: "nifkit", kind: "meditation-log", v: 1, sessions: log }, null, 2), `nifkit-meditation-${today}.json`)}>
              <Download size={14} aria-hidden="true" />
              {t.export}
            </Button>
            <Button size="sm" variant={clearing ? "danger" : "ghost"} className="gap-1.5" disabled={!log.length} onClick={() => (clearing ? (saveLog([]), setClearing(false)) : setClearing(true))} onBlur={() => setClearing(false)}>
              <Trash2 size={14} aria-hidden="true" />
              {clearing ? t.clearConfirm : t.clear}
            </Button>
          </div>
        </div>
        <Stats>
          <Stat label={t.today} value={fmt(t.minN, { n: perDay.get(today) ?? 0 })} />
          <Stat label={t.week} value={fmt(t.minN, { n: log.filter((e) => e.start >= weekAgo).reduce((a, e) => a + e.min, 0) })} />
          <Stat label={t.streak} value={fmt(t.daysN, { n: streak })} />
          <Stat label={t.sessions} value={log.length} hint={fmt(t.totalMin, { n: log.reduce((a, e) => a + e.min, 0) })} />
        </Stats>
        {log.length ? (
          <ul className="divide-y divide-border">
            {[...log]
              .reverse()
              .slice(0, 10)
              .map((e) => (
                <li key={e.start} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                  <span className="text-text-secondary">{df.format(new Date(e.start))}</span>
                  <span className={cn("tabular-nums", e.min >= e.planned ? "text-text-primary" : "text-text-tertiary")}>
                    {fmt(t.minN, { n: e.min })}
                    {e.min < e.planned && ` / ${e.planned}`}
                  </span>
                </li>
              ))}
          </ul>
        ) : (
          <p className="text-[13px] text-text-tertiary">{t.noLog}</p>
        )}
      </section>
    </div>
  );
}
