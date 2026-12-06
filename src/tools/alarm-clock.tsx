"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { TimePicker } from "@/components/ui/DatePicker";
import { Bell, BellOff, Play, Plus, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Panel, fmt, type ToolProps } from "./kit";
import { SOUNDS, minutesUntil, playSound, type SoundId } from "./_media-device/alarm";
import { intlLocale } from "@/lib/i18n";

type Alarm = { id: string; time: string; label: string; on: boolean; sound: SoundId; days: number[] };
const KEY = "nifkit.alarm-clock.v1";
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
const EXAMPLE: Alarm[] = [{ id: "example", time: "07:30", label: "", on: false, sound: "chime", days: [] }];

export default function AlarmClock({ t }: ToolProps) {
  // Time and locale are read after mount so the static page never shows the build time.
  const [locale, setLocale] = useState("en");
  const [now, setNow] = useState<Date | null>(null);
  const [alarms, setAlarms] = useState<Alarm[]>(EXAMPLE);
  const [snoozeMin, setSnoozeMin] = useState("5");
  const [ringing, setRinging] = useState<Alarm | null>(null);
  const [snoozed, setSnoozed] = useState<{ at: number; alarm: Alarm } | null>(null);
  const [wake, setWake] = useState(false);
  const [notify, setNotify] = useState(false);
  const loaded = useRef(false);
  const fired = useRef<string>("");
  const ctx = useRef<AudioContext | null>(null);
  const loop = useRef<number>(0);

  // Load and save alarms (per browser only).
  useEffect(() => {
    setLocale(intlLocale(document.documentElement.lang) || navigator.language || "en");
    setNow(new Date());
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const v = JSON.parse(raw);
        if (Array.isArray(v.alarms)) setAlarms(v.alarms);
        if (v.snooze) setSnoozeMin(String(v.snooze));
      }
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ alarms, snooze: +snoozeMin }));
    } catch {}
  }, [alarms, snoozeMin]);

  const audio = () => {
    if (!ctx.current || ctx.current.state === "closed") ctx.current = new AudioContext();
    void ctx.current.resume();
    return ctx.current;
  };

  const stopSound = () => {
    clearInterval(loop.current);
    loop.current = 0;
  };
  useEffect(() => () => {
    stopSound();
    void ctx.current?.close();
  }, []);

  const ring = (a: Alarm) => {
    setRinging(a);
    stopSound();
    const c = audio();
    let n = 0;
    const go = () => playSound(c, a.sound, Math.min(1, 0.35 + n++ * 0.05));
    go();
    loop.current = window.setInterval(go, 1600);
    if (notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(a.label || t.alarm, { body: a.time, tag: "nifkit-alarm" });
      } catch {}
    }
  };

  // Tick every second and fire alarms whose minute has come.
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setNow(d);
      const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const stamp = `${d.toDateString()} ${hm}`;
      if (snoozed && d.getTime() >= snoozed.at) {
        setSnoozed(null);
        ring(snoozed.alarm);
        return;
      }
      if (fired.current === stamp || ringing) return;
      const hit = alarms.find((a) => a.on && a.time === hm && (!a.days.length || a.days.includes(d.getDay())));
      if (hit) {
        fired.current = stamp;
        ring(hit);
      }
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alarms, snoozed, ringing, notify]);

  // Keep the screen awake while asked to.
  useEffect(() => {
    if (!wake) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => setWake(false));
    get();
    const vis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      lock?.release().catch(() => undefined);
    };
  }, [wake]);

  const dismiss = () => {
    stopSound();
    const a = ringing;
    setRinging(null);
    // A one-time alarm (no repeat days) switches itself off after ringing.
    if (a && !a.days.length) setAlarms((l) => l.map((x) => (x.id === a.id ? { ...x, on: false } : x)));
  };
  const snooze = () => {
    stopSound();
    if (ringing) setSnoozed({ at: Date.now() + +snoozeMin * 60000, alarm: ringing });
    setRinging(null);
  };

  const update = (id: string, p: Partial<Alarm>) => {
    audio(); // unlock audio on this click so the alarm can sound later
    setAlarms((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a)));
  };
  const add = () => {
    audio();
    const d = new Date(Date.now() + 60 * 60000);
    setAlarms((l) => [...l, { id: uid(), time: `${String(d.getHours()).padStart(2, "0")}:00`, label: "", on: true, sound: "beep", days: [] }]);
  };

  const askNotify = async (v: boolean) => {
    if (!v) return setNotify(false);
    if (typeof Notification === "undefined") return;
    const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    setNotify(p === "granted");
  };

  const dayNames = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(new Date(2024, 0, 7 + i)));
  const dayLong = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: "long" }).format(new Date(2024, 0, 7 + i)));
  const inText = (min: number) => fmt(t.inTime, { h: Math.floor(min / 60), m: min % 60 });
  const next = alarms
    .filter((a) => a.on)
    .map((a) => ({ a, min: now ? minutesUntil(a, now) : null }))
    .filter((x) => x.min != null)
    .sort((x, y) => x.min! - y.min!)[0];

  return (
    <div className="space-y-4">
      <Panel className="text-center">
        <p className="font-mono text-5xl font-semibold tracking-tight text-text-primary tabular-nums sm:text-7xl" dir="ltr">
          {now ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now) : "--:--:--"}
        </p>
        <p className="mt-1 min-h-5 text-sm text-text-secondary">{now ? new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(now) : ""}</p>
        <p className="mt-2 text-sm text-text-tertiary" aria-live="polite">
          {snoozed ? fmt(t.snoozedUntil, { time: new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(snoozed.at) }) : next ? fmt(t.nextAlarm, { label: next.a.label || next.a.time, in: inText(next.min!) }) : t.noneOn}
        </p>
      </Panel>

      {ringing && (
        <div role="alertdialog" aria-live="assertive" aria-label={t.ringing} className="rounded-2xl border-2 border-brand-primary bg-brand-primary-light p-5 text-center">
          <Bell size={32} className="mx-auto animate-bounce text-brand-primary" aria-hidden="true" />
          <p className="mt-2 text-2xl font-semibold text-text-primary">{ringing.label || t.alarm}</p>
          <p className="font-mono text-lg text-text-secondary" dir="ltr">{ringing.time}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Button variant="primary" size="lg" onClick={dismiss} autoFocus>
              {t.dismiss}
            </Button>
            <Button variant="secondary" size="lg" onClick={snooze}>
              {fmt(t.snoozeFor, { n: snoozeMin })}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {alarms.map((a) => {
          const min = a.on && now ? minutesUntil(a, now) : null;
          return (
            <Panel key={a.id} className={cn("space-y-3", !a.on && "opacity-80")}>
              <div className="flex flex-wrap items-end gap-3">
                <TimePicker label={t.time} value={a.time} onChange={(v) => v && update(a.id, { time: v })} />
                <Input label={t.label} value={a.label} placeholder={t.labelPh} onChange={(e) => update(a.id, { label: e.target.value })} className="w-44" />
                <Select label={t.sound} value={a.sound} onChange={(v) => update(a.id, { sound: v as SoundId })} containerClassName="w-36" options={SOUNDS.map((s) => ({ value: s, label: t[`snd_${s}`] }))} />
                <Button variant="ghost" size="sm" className="gap-1" onClick={() => playSound(audio(), a.sound, 0.6)} aria-label={fmt(t.preview, { s: t[`snd_${a.sound}`] })}>
                  <Play size={14} aria-hidden="true" />
                  {t.test}
                </Button>
                <div className="ms-auto flex items-center gap-1">
                  <Button variant={a.on ? "primary" : "secondary"} size="sm" className="gap-1" aria-pressed={a.on} onClick={() => update(a.id, { on: !a.on })}>
                    {a.on ? <Bell size={14} aria-hidden="true" /> : <BellOff size={14} aria-hidden="true" />}
                    {a.on ? t.on : t.off}
                  </Button>
                  <Button variant="ghost" size="sm" aria-label={t.remove} onClick={() => setAlarms((l) => l.filter((x) => x.id !== a.id))}>
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t.repeat}>
                <span className="me-1 text-xs text-text-tertiary">{t.repeat}</span>
                {dayNames.map((d, i) => {
                  const sel = a.days.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={sel}
                      aria-label={dayLong[i]}
                      onClick={() => update(a.id, { days: sel ? a.days.filter((x) => x !== i) : [...a.days, i].sort() })}
                      className={cn("size-8 rounded-full border text-xs font-medium focus-visible:shadow-focus focus-visible:outline-none", sel ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border text-text-secondary hover:border-border-hover")}
                    >
                      {d}
                    </button>
                  );
                })}
                <span className="ms-2 text-xs text-text-tertiary">{a.days.length ? "" : t.once}</span>
                {min != null && <span className="ms-auto text-xs text-text-secondary">{inText(min)}</span>}
              </div>
            </Panel>
          );
        })}
      </div>

      <Controls>
        <Button variant="secondary" className="gap-1.5" onClick={add}>
          <Plus size={15} aria-hidden="true" />
          {t.add}
        </Button>
        <Select label={t.snooze} value={snoozeMin} onChange={setSnoozeMin} containerClassName="w-32" options={["1", "5", "9", "10", "15", "20"].map((n) => ({ value: n, label: fmt(t.minutes, { n }) }))} />
        <Check label={t.keepAwake} v={wake} set={setWake} />
        <Check label={t.notifications} v={notify} set={askNotify} />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
