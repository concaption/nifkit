"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Bell, Pause, Play, RotateCcw } from "@/components/icons";
import { Check, Controls, Panel, type ToolProps } from "./kit";
import { beep, notify, unlockAudio } from "./_utilities-2/audio";
import { useTitle, useWakeLock } from "./_utilities-2/hooks";
import { clock } from "./_utilities-2/num";
import { Ring } from "./_utilities-2/Ring";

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

  const configured = ((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0)) * 1000;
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
        notify(t.done);
        if (repeat) {
          endAt.current = Date.now() + total;
          setLeft(total);
          setRunning(true);
        }
      } else setLeft(l);
    }, 100);
    return () => clearInterval(id);
  }, [running, repeat, total, t.done]);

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

  // Space starts or pauses when focus is not in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest("input,textarea,select,button,[contenteditable]")) return;
      e.preventDefault();
      if (ringing && !repeat) reset();
      else if (running) pause();
      else start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useWakeLock(running);
  useTitle(running ? clock(Math.ceil(left / 1000) * 1000) : ringing ? t.done : null);
  const shown = Math.ceil(left / 1000) * 1000;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="grid w-full grid-cols-3 gap-3 sm:w-auto sm:grid-cols-[7rem_7rem_7rem]">
          <NumberField label={t.hours} value={h} onChange={setH} min={0} max={99} disabled={running} />
          <NumberField label={t.minutes} value={m} onChange={setM} min={0} max={59} disabled={running} />
          <NumberField label={t.seconds} value={s} onChange={setS} min={0} max={59} disabled={running} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[1, 3, 5, 10, 15, 30, 60].map((p) => (
            <Button key={p} size="sm" variant={configured === p * 60000 ? "accent" : "secondary"} aria-pressed={configured === p * 60000} onClick={() => preset(p)}>
              {p < 60 ? `${p} min` : "1 h"}
            </Button>
          ))}
        </div>
      </Controls>
      <Panel className={`space-y-6 py-8 ${ringing ? "ring-2 ring-brand-primary" : ""}`}>
        <Ring value={total ? left / total : 0}>
          <p className={`font-mono text-5xl font-semibold tabular-nums sm:text-6xl ${ringing ? "animate-pulse text-brand-primary" : "text-text-primary"}`} dir="ltr">
            {clock(shown)}
          </p>
          {ringing && <p className="mt-2 text-sm font-medium text-brand-primary">{t.done}</p>}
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
            +1 min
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
