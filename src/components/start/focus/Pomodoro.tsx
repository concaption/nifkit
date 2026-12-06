"use client";
// Pomodoro timer UI (Start page widget + focus-timer tool). State: lib/focus/pomodoro.ts.
import { useEffect, useRef, useState } from "react";
import { usePageVisible } from "@/lib/start-time";
import { Bell, BellOff, Pause, Play, RotateCcw, Settings2, SkipForward } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { chime, getCtx, peekCtx } from "@/lib/focus/audio";
import {
  addMinute,
  clock,
  finish,
  leftNow,
  patchTimer,
  pause,
  reset,
  setPhase,
  setProfile,
  start,
  useTimer,
  withLock,
  type Finished,
  type Phase,
  type Profile,
} from "@/lib/focus/pomodoro";
import { cn } from "@/lib/utils";

type S = Record<string, string>;
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const PHASES: Phase[] = ["focus", "short", "long"];

export default function Pomodoro({
  s,
  compact = false,
  titleCountdown = true,
  mode,
  onProfile,
  hotkey = false,
}: {
  s: S;
  compact?: boolean;
  titleCountdown?: boolean;
  /** Mode id recorded with each logged session. */
  mode?: string;
  /** Called when the user edits durations (the Start page saves them into the mode). */
  onProfile?: (p: Profile) => void;
  /** Space starts and pauses (tool page only). */
  hotkey?: boolean;
}) {
  const st = useTimer();
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState("");
  const [denied, setDenied] = useState(false);
  const busy = useRef(false);
  const left = leftNow(st, now);
  const visible = usePageVisible();

  // Tick while running; finishing is timestamp based, so a slow or throttled tick only delays the chime.
  // While the tab is hidden nobody sees the digits: tick once a second only for the tab-title countdown, otherwise
  // just wake at the end time so the chime and notification still fire. Back on screen it re-syncs at once.
  useEffect(() => {
    if (!st.running) return;
    setNow(Date.now());
    if (!visible && !titleCountdown) {
      const t = window.setTimeout(() => setNow(Date.now()), Math.max(0, st.endAt - Date.now()) + 50);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => setNow(Date.now()), visible ? 250 : 1000);
    return () => clearInterval(t);
  }, [st.running, st.endAt, visible, titleCountdown]);

  useEffect(() => {
    if (!st.running || now < st.endAt || busy.current) return;
    busy.current = true;
    const end = st.endAt;
    void withLock(() => finish(end))
      .then((done) => done && afterFinish(done))
      .finally(() => (busy.current = false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, st.running, st.endAt]);

  const afterFinish = (d: Finished) => {
    if (d.phase === "focus" && d.minutes >= 1)
      void import("@/lib/focus/stats").then((m) => m.addSession({ start: d.startedAt, end: d.endedAt, min: d.minutes, ...(d.task ? { task: d.task } : {}), ...(mode ? { mode } : {}) }));
    if (d.skipped) return;
    if (st.sound) chime(d.phase === "focus" ? "done" : "start");
    if (st.notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(d.phase === "focus" ? s.notifyFocusDone : s.notifyBreakDone, { tag: "nifkit-focus", silent: true });
      } catch {}
    }
    setLive(d.next === "focus" ? s.liveFocus : s.liveBreak);
  };

  // A timer still running after a reload has no click to unlock audio yet: unlock on the next interaction.
  useEffect(() => {
    if (!st.running || !st.sound || peekCtx()) return;
    const once = () => void getCtx();
    window.addEventListener("pointerdown", once, { once: true, passive: true });
    window.addEventListener("keydown", once, { once: true });
    return () => {
      window.removeEventListener("pointerdown", once);
      window.removeEventListener("keydown", once);
    };
  }, [st.running, st.sound]);

  // Countdown in the tab title while running.
  useEffect(() => {
    if (!titleCountdown || !st.running) return;
    const old = document.title;
    return () => {
      document.title = old;
    };
  }, [titleCountdown, st.running]);
  useEffect(() => {
    if (titleCountdown && st.running) document.title = `${clock(left)} · ${s[st.phase]}`;
  }, [titleCountdown, st.running, left, st.phase, s]);

  const toggle = () => {
    getCtx(); // unlock audio inside the click so the chime can play later
    if (st.running) {
      pause();
      setLive(s.livePaused);
    } else {
      start();
      setLive(st.phase === "focus" ? s.liveFocus : s.liveBreak);
    }
  };
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest("input,textarea,select,button,[contenteditable],[role=slider]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const skip = () => {
    void withLock(() => finish(null, true)).then((d) => {
      if (d) {
        afterFinish(d);
        setLive(d.next === "focus" ? s.liveFocus : s.liveBreak);
      }
    });
  };
  const prof = (p: Partial<Profile>) => {
    setProfile(p);
    onProfile?.({ ...st.profile, ...p });
  };
  const toggleNotify = async (on: boolean) => {
    if (!on) return patchTimer({ notify: false });
    if (typeof Notification === "undefined") return setDenied(true);
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission().catch(() => "denied" as NotificationPermission);
    setDenied(perm !== "granted");
    patchTimer({ notify: perm === "granted" });
  };

  const frac = st.planned ? 1 - left / st.planned : 0;
  const R = 46;
  const C = 2 * Math.PI * R;
  const cycle = st.profile.every;
  const roundNo = st.phase === "focus" ? st.round + 1 : st.phase === "long" ? cycle : st.round;

  return (
    <div className={cn("@container space-y-4", compact && "space-y-3")}>
      <div className="flex justify-center">
        <Segmented value={st.phase} onChange={(p) => setPhase(p)} label={s.phase} size={compact ? "sm" : "md"} options={PHASES.map((p) => ({ value: p, label: s[p] }))} />
      </div>
      <div className="flex justify-center">
        <div className={cn("relative grid place-items-center", compact ? "h-44 w-44" : "h-60 w-60 @xl:h-64 @xl:w-64")}>
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="3" className="stroke-border" />
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="3" strokeLinecap="round" className={st.phase === "focus" ? "stroke-brand-primary" : "stroke-semantic-success"} strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, Math.max(0, frac)))} />
          </svg>
          <div className="relative text-center">
            <p className={cn("font-semibold tabular-nums tracking-tight text-text-primary", compact ? "text-[40px] leading-[48px]" : "text-[54px] leading-[62px]")} dir="ltr" role="timer" aria-label={`${s.timeLeft}: ${clock(left)}`}>
              {clock(left)}
            </p>
            <p className="mx-auto mt-1 max-w-36 truncate text-[13px] text-text-secondary" dir="auto">
              {st.task || s[st.phase]}
            </p>
            <p className="mt-0.5 text-[12px] text-text-tertiary">{f(s.round, { n: roundNo || 1, of: cycle })}</p>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite" role="status">
        {live}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" size={compact ? "md" : "lg"} className="min-w-28 gap-2" onClick={toggle}>
          {st.running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {st.running ? s.pause : left < st.planned ? s.resume : s.start}
        </Button>
        <Button variant="secondary" size={compact ? "md" : "lg"} onClick={addMinute} aria-label={s.addMinute}>
          {s.plusMin}
        </Button>
        <IconButton label={s.skip} variant="secondary" onClick={skip}>
          <SkipForward aria-hidden="true" />
        </IconButton>
        <IconButton label={s.reset} variant="secondary" onClick={reset}>
          <RotateCcw aria-hidden="true" />
        </IconButton>
        <IconButton label={s.settings} variant="secondary" active={open} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Settings2 aria-hidden="true" />
        </IconButton>
      </div>
      <input
        value={st.task}
        onChange={(e) => patchTimer({ task: e.target.value.slice(0, 120) })}
        placeholder={s.task}
        aria-label={s.task}
        dir="auto"
        className="field mx-auto block h-10 w-full max-w-sm text-center text-[14px]"
      />
      {open && (
        <div className="space-y-3 rounded-xl border border-border bg-surface-section p-3">
          <div className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
            <NumberField label={s.focusMin} value={st.profile.focus} onChange={(v) => v && prof({ focus: v })} min={1} max={240} />
            <NumberField label={s.shortMin} value={st.profile.short} onChange={(v) => v && prof({ short: v })} min={1} max={120} />
            <NumberField label={s.longMin} value={st.profile.long} onChange={(v) => v && prof({ long: v })} min={1} max={180} />
            <NumberField label={s.every} value={st.profile.every} onChange={(v) => v && prof({ every: v })} min={1} max={12} />
          </div>
          <div className="grid gap-2 @xl:grid-cols-2">
            <Switch size="sm" checked={st.autoBreak} onChange={(v) => patchTimer({ autoBreak: v })} label={s.autoBreak} />
            <Switch size="sm" checked={st.autoFocus} onChange={(v) => patchTimer({ autoFocus: v })} label={s.autoFocus} />
            <Switch size="sm" checked={st.sound} onChange={(v) => (getCtx(), patchTimer({ sound: v }))} label={s.chime} />
            <div className="flex items-center gap-2">
              <Switch size="sm" checked={st.notify} onChange={(v) => void toggleNotify(v)} label={s.notify} />
              {st.notify ? <Bell size={14} className="text-text-tertiary" aria-hidden="true" /> : <BellOff size={14} className="text-text-tertiary" aria-hidden="true" />}
            </div>
          </div>
          {denied && <p className="text-[12.5px] text-semantic-warning">{s.notifyDenied}</p>}
        </div>
      )}
    </div>
  );
}
