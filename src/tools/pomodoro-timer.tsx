"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Pause, Play, RotateCcw } from "@/components/icons";
import { Check, Controls, Panel, Presets, Segmented, Stat, Stats, fmt, usePresets, type ToolProps } from "./kit";
import { beep, notify, unlockAudio } from "./_utilities-2/audio";
import { useTitle, useWakeLock } from "./_utilities-2/hooks";
import { clock } from "./_utilities-2/num";
import { Ring } from "./_utilities-2/Ring";

type Phase = "focus" | "short" | "long";
const KEY = "toolkit:pomodoro";

export default function PomodoroTimer({ t, c }: ToolProps) {
  const [len, setLen] = useState<Record<Phase, number | null>>({ focus: 25, short: 5, long: 15 });
  const [every, setEvery] = useState<number | null>(4);
  const [auto, setAuto] = useState(true);
  const [sound, setSound] = useState(true);
  const [phase, setPhase] = useState<Phase>("focus");
  const [left, setLeft] = useState(25 * 60000);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0); // focus sessions finished
  const [focusMs, setFocusMs] = useState(0);
  const [task, setTask] = useState("");
  const endAt = useRef(0);
  const dur = (p: Phase) => Math.max(1, len[p] ?? 1) * 60000;

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.len) setLen(s.len);
      if (s?.every) setEvery(s.every);
      if (s?.len?.focus) setLeft(s.len.focus * 60000);
    } catch {
      /* storage blocked */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ len, every }));
    } catch {
      /* storage blocked */
    }
    if (!running) setLeft(dur(phase));
  }, [len, every]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (p: Phase, run: boolean) => {
    setPhase(p);
    setLeft(dur(p));
    endAt.current = Date.now() + dur(p);
    setRunning(run);
  };

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const l = endAt.current - Date.now();
      if (l > 0) return setLeft(l);
      if (sound) beep(phase === "focus" ? 3 : 2, phase === "focus" ? 880 : 660);
      let next: Phase = "focus";
      if (phase === "focus") {
        const n = done + 1;
        setDone(n);
        setFocusMs((x) => x + dur("focus"));
        next = n % Math.max(1, every ?? 4) === 0 ? "long" : "short";
      }
      notify(next === "focus" ? t.notifyFocus : t.notifyBreak);
      go(next, auto);
    }, 200);
    return () => clearInterval(id);
  }); // re-bound each render so it sees current state

  const toggle = () => {
    unlockAudio();
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
    if (running) {
      setLeft(Math.max(0, endAt.current - Date.now()));
      setRunning(false);
    } else {
      endAt.current = Date.now() + left;
      setRunning(true);
    }
  };

  // Space starts or pauses when focus is not in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest("input,textarea,select,button,[contenteditable]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useWakeLock(running);
  useTitle(running ? `${clock(Math.ceil(left / 1000) * 1000)} · ${t[phase]}` : null);
  const cycle = Math.max(1, every ?? 4);
  const setPart = (p: Phase) => (v: number | null) => setLen((l) => ({ ...l, [p]: v }));
  const presets = usePresets(
    [
      { id: "classic", label: t.pClassic ?? "Classic 25/5", hint: t.pClassicHint, values: { focus: 25, short: 5, long: 15, every: 4 } },
      { id: "52-17", label: "52/17", hint: t.p5217Hint, values: { focus: 52, short: 17, long: 30, every: 4 } },
      { id: "deep-work", label: t.pDeep ?? "Deep work 90", hint: t.pDeepHint, values: { focus: 90, short: 20, long: 30, every: 2 } },
      { id: "short", label: t.pShort ?? "Short 15/3", hint: t.pShortHint, values: { focus: 15, short: 3, long: 10, every: 4 } },
    ],
    { focus: [len.focus, setPart("focus")], short: [len.short, setPart("short")], long: [len.long, setPart("long")], every: [every, setEvery] },
  );

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <Panel className="space-y-6 py-8">
        <div className="flex justify-center">
          <Segmented
            value={phase}
            onChange={(p) => go(p, false)}
            label={t.phase}
            options={(["focus", "short", "long"] as Phase[]).map((p) => ({ value: p, label: t[p] }))}
          />
        </div>
        <Ring value={left / dur(phase)}>
          <p className="font-mono text-5xl font-semibold tabular-nums text-text-primary sm:text-6xl" dir="ltr">
            {clock(Math.ceil(left / 1000) * 1000)}
          </p>
          <p className="mt-2 max-w-48 truncate text-sm text-text-secondary" dir="auto">
            {task || t[phase]}
          </p>
          <p className="mt-1 text-xs text-text-tertiary">{fmt(t.round, { n: (done % cycle) + (phase === "focus" ? 1 : 0) || cycle, of: cycle })}</p>
        </Ring>
        <div className="flex flex-wrap justify-center gap-3">
          <Button size="lg" variant="primary" className="min-w-32 gap-2" onClick={toggle}>
            {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {running ? t.pause : t.start}
          </Button>
          <Button size="lg" variant="secondary" onClick={() => (endAt.current = Date.now(), !running && (setRunning(true)))}>
            {t.skip}
          </Button>
          <Button size="lg" variant="ghost" className="gap-2" onClick={() => go(phase, false)}>
            <RotateCcw size={18} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        <div className="mx-auto max-w-sm">
          <Input aria-label={t.task} placeholder={t.task} value={task} onChange={(e) => setTask(e.target.value)} dir="auto" />
        </div>
      </Panel>
      <Stats className="lg:grid-cols-3">
        <Stat label={t.sessions} value={done} />
        <Stat label={t.focusTime} value={`${Math.round(focusMs / 60000)} min`} />
        <Stat label={t.untilLong} value={cycle - (done % cycle)} />
      </Stats>
      <Controls>
        {(["focus", "short", "long"] as Phase[]).map((p) => (
          <div key={p} className="w-[calc(50%-0.5rem)] sm:w-32">
            <NumberField label={fmt(t.minutesOf, { p: t[p] })} value={len[p]} onChange={(v) => setLen((l) => ({ ...l, [p]: v }))} min={1} max={180} />
          </div>
        ))}
        <div className="w-[calc(50%-0.5rem)] sm:w-40">
          <NumberField label={t.every} value={every} onChange={setEvery} min={1} max={12} />
        </div>
        <Check label={t.auto} v={auto} set={setAuto} />
        <Check label={t.sound} v={sound} set={setSound} />
        <Button size="sm" variant="ghost" onClick={() => (setDone(0), setFocusMs(0))}>
          {t.resetStats}
        </Button>
      </Controls>
    </div>
  );
}
