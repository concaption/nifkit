"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Input } from "@/components/ui/Input";
import { Bell, Pause, Play, RotateCcw } from "@/components/icons";
import { Check, Controls, Panel, fmt, useUrlState, type ToolProps } from "./kit";
import { beep, notify, unlockAudio } from "./_utilities-2/audio";
import { useTitle, useWakeLock } from "./_utilities-2/hooks";
import { clock } from "./_utilities-2/num";
import { Ring } from "./_utilities-2/Ring";

/** "1h30m", "5m", "90s", "90" (seconds) or "1:30" / "1:05:00" to seconds; null if not a duration. */
function parseDuration(v: string | null): number | null {
  if (!v) return null;
  const x = v.trim().toLowerCase();
  if (/^\d+$/.test(x)) return +x;
  const colon = x.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/);
  if (colon) return (+(colon[1] ?? 0)) * 3600 + +colon[2] * 60 + +colon[3];
  const m = x.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0);
}
const toParam = (sec: number) => (sec ? `${Math.floor(sec / 3600) ? `${Math.floor(sec / 3600)}h` : ""}${Math.floor(sec / 60) % 60 ? `${Math.floor(sec / 60) % 60}m` : ""}${sec % 60 ? `${sec % 60}s` : ""}` : "0");

export default function Timer({ t }: ToolProps) {
  const [h, setH] = useState<number | null>(0);
  const [m, setM] = useState<number | null>(5);
  const [s, setS] = useState<number | null>(0);
  const [total, setTotal] = useState(5 * 60000);
  const [left, setLeft] = useState(5 * 60000);
  const [running, setRunning] = useState(false);
  const [ringing, setRinging] = useState(false);
  const [sound, setSound] = useState(true);
  const [repeat, setRepeat] = useState(false);
  const endAt = useRef(0);

  // ?t=25m (or 1h30m, 90s, 1:30) opens the timer preset; ?label= names it.
  const [label, setLabel] = useState("");
  const configured = ((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0)) * 1000;
  useUrlState({
    t: {
      value: configured / 1000,
      default: 5 * 60,
      parse: (raw) => {
        const sec = parseDuration(raw);
        return sec != null && sec > 0 && sec < 100 * 3600 ? sec : null;
      },
      set: (sec) => {
        setH(Math.floor(sec / 3600));
        setM(Math.floor(sec / 60) % 60);
        setS(sec % 60);
      },
      format: toParam,
    },
    label: { value: label.trim(), set: setLabel, default: "", maxLen: 60 },
  });
  useEffect(() => {
    if (!running) {
      setTotal(configured);
      setLeft(configured);
    }
  }, [configured]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const l = endAt.current - Date.now();
      if (l <= 0) {
        setLeft(0);
        setRunning(false);
        setRinging(true);
        notify(label.trim() ? `${label.trim()}: ${t.done}` : t.done);
        if (repeat) {
          endAt.current = Date.now() + total;
          setLeft(total);
          setRunning(true);
        }
      } else setLeft(l);
    }, 100);
    return () => clearInterval(id);
  }, [running, repeat, total, t.done, label]);

  // Alarm: beep every 2 s until dismissed (or once when repeating).
  useEffect(() => {
    if (!ringing) return;
    if (sound) beep(4);
    if (repeat) {
      const id = setTimeout(() => setRinging(false), 1500);
      return () => clearTimeout(id);
    }
    const id = setInterval(() => sound && beep(4), 2500);
    return () => clearInterval(id);
  }, [ringing, sound, repeat]);

  const start = () => {
    unlockAudio();
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
    setRinging(false);
    const base = left > 0 ? left : total;
    if (!base) return;
    endAt.current = Date.now() + base;
    setLeft(base);
    setRunning(true);
  };
  const pause = () => {
    setLeft(Math.max(0, endAt.current - Date.now()));
    setRunning(false);
  };
  const reset = () => {
    setRunning(false);
    setRinging(false);
    setTotal(configured);
    setLeft(configured);
  };
  const addMin = () => {
    if (running) endAt.current += 60000;
    setLeft((l) => l + 60000);
    setTotal((x) => x + 60000);
    setRinging(false);
  };
  const preset = (min: number) => {
    setRunning(false);
    setRinging(false);
    setH(Math.floor(min / 60));
    setM(min % 60);
    setS(0);
  };

  // Space starts or pauses when focus is not in a field; R resets. Enter in a time field starts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (e.key === "Enter" && el.closest("[data-timer-fields]") && !running) {
        e.preventDefault();
        start();
        return;
      }
      if (el.closest("input,textarea,select,button,[contenteditable]")) return;
      if (e.key === "r" || e.key === "R") {
        reset();
        return;
      }
      if (e.code !== "Space") return;
      e.preventDefault();
      if (ringing && !repeat) reset();
      else if (running) pause();
      else start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useWakeLock(running);
  const tag = label.trim();
  useTitle(running ? `${clock(Math.ceil(left / 1000) * 1000)}${tag ? ` ${tag}` : ""}` : ringing ? (tag ? `${tag}: ${t.done}` : t.done) : null);
  const shown = Math.ceil(left / 1000) * 1000;

  return (
    <div className="space-y-4">
      <Controls>
        <div data-timer-fields className="grid w-full grid-cols-3 gap-3 sm:w-auto sm:grid-cols-[7rem_7rem_7rem]">
          <NumberField label={t.hours} value={h} onChange={setH} min={0} max={99} disabled={running} />
          <NumberField label={t.minutes} value={m} onChange={setM} min={0} max={59} disabled={running} />
          <NumberField label={t.seconds} value={s} onChange={setS} min={0} max={59} disabled={running} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[1, 3, 5, 10, 15, 20, 25, 30, 45, 60].map((p) => (
            <Button key={p} size="sm" variant={configured === p * 60000 ? "accent" : "secondary"} aria-pressed={configured === p * 60000} onClick={() => preset(p)}>
              <bdi>{p < 60 ? fmt(t.presetMin ?? "{n} min", { n: p }) : fmt(t.presetH ?? "{n} h", { n: p / 60 })}</bdi>
            </Button>
          ))}
        </div>
        <div data-timer-fields className="w-full sm:w-56">
          <Input aria-label={t.label ?? "Label"} placeholder={t.labelPh ?? "Label (optional)"} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </div>
      </Controls>
      <Panel className={`space-y-6 py-8 ${ringing ? "ring-2 ring-brand-primary" : ""}`}>
        <Ring value={total ? left / total : 0}>
          <p className={`font-mono text-5xl font-semibold tabular-nums sm:text-6xl ${ringing ? "animate-pulse text-brand-primary" : "text-text-primary"}`} dir="ltr">
            {clock(shown)}
          </p>
          {tag && !ringing && <p className="mt-2 max-w-48 truncate text-sm text-text-secondary">{tag}</p>}
          {ringing && <p className="mt-2 text-sm font-medium text-brand-primary">{tag ? `${tag}: ${t.done}` : t.done}</p>}
        </Ring>
        <div className="flex flex-wrap justify-center gap-3">
          {ringing && !repeat ? (
            <Button size="lg" variant="primary" className="gap-2" onClick={reset}>
              <Bell size={18} aria-hidden="true" />
              {t.stopAlarm}
            </Button>
          ) : (
            <Button size="lg" variant="primary" className="min-w-32 gap-2" disabled={!running && !left && !total} onClick={running ? pause : start}>
              {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              {running ? t.pause : left < total && left > 0 ? t.resume : t.start}
            </Button>
          )}
          <Button size="lg" variant="secondary" onClick={addMin}>
            <bdi>{t.addMin ?? "+1 min"}</bdi>
          </Button>
          <Button size="lg" variant="ghost" className="gap-2" onClick={reset}>
            <RotateCcw size={18} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        <div className="flex flex-wrap justify-center gap-x-6">
          <Check label={t.sound} v={sound} set={setSound} />
          <Check label={t.repeat} v={repeat} set={setRepeat} />
        </div>
      </Panel>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
