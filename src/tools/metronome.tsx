"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Minus, Pause, Play, Plus } from "@/components/icons";
import { Check, type ToolProps } from "./kit";
import { audioCtx } from "./_media/audio";

type Sound = "click" | "beep" | "wood" | "cowbell";

const MARKINGS: [number, string][] = [
  [40, "Grave"],
  [55, "Largo"],
  [66, "Adagio"],
  [76, "Andante"],
  [108, "Moderato"],
  [120, "Allegretto"],
  [156, "Allegro"],
  [176, "Vivace"],
  [200, "Presto"],
  [999, "Prestissimo"],
];
const marking = (bpm: number) => MARKINGS.find(([max]) => bpm < max)?.[1] ?? "";

/** One click at `at`. Level 2 = bar accent, 1 = beat, 0 = subdivision. */
function click(ctx: AudioContext, at: number, level: 0 | 1 | 2, sound: Sound, vol: number) {
  const g = ctx.createGain();
  g.connect(ctx.destination);
  const peak = vol * (level === 2 ? 1 : level === 1 ? 0.7 : 0.35);
  const len = sound === "beep" ? 0.06 : sound === "cowbell" ? 0.12 : 0.03;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  const base = sound === "wood" ? 1200 : sound === "cowbell" ? 560 : sound === "beep" ? 880 : 2000;
  const f = base * (level === 2 ? 1.5 : level === 0 ? 0.8 : 1);
  const osc = ctx.createOscillator();
  osc.type = sound === "beep" ? "sine" : sound === "cowbell" ? "square" : "triangle";
  osc.frequency.setValueAtTime(f, at);
  if (sound === "click" || sound === "wood") osc.frequency.exponentialRampToValueAtTime(f * 0.5, at + len);
  osc.connect(g);
  osc.start(at);
  osc.stop(at + len + 0.01);
  if (sound === "cowbell") {
    const o2 = ctx.createOscillator();
    o2.type = "square";
    o2.frequency.value = f * 1.48;
    o2.connect(g);
    o2.start(at);
    o2.stop(at + len + 0.01);
  }
}

export default function Metronome({ t }: ToolProps) {
  const [bpm, setBpm] = useState(100);
  const [beats, setBeats] = useState("4");
  const [sub, setSub] = useState("1");
  const [accent, setAccent] = useState(true);
  const [sound, setSound] = useState<Sound>("click");
  const [vol, setVol] = useState(70);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(-1);
  const cfg = useRef({ bpm, beats: +beats, sub: +sub, accent, sound, vol });
  cfg.current = { bpm, beats: +beats, sub: +sub, accent, sound, vol };
  const timer = useRef<number | null>(null);
  const uiTimers = useRef<number[]>([]);
  const taps = useRef<number[]>([]);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    uiTimers.current.forEach(clearTimeout);
    uiTimers.current = [];
    setRunning(false);
    setBeat(-1);
  }, []);

  const start = useCallback(() => {
    const ctx = audioCtx();
    let next = ctx.currentTime + 0.08;
    let tickN = 0;
    // Lookahead scheduler: a coarse JS timer queues sample-accurate clicks 120 ms ahead.
    const schedule = () => {
      const c = cfg.current;
      const step = 60 / c.bpm / c.sub;
      while (next < ctx.currentTime + 0.12) {
        const perBar = c.beats * c.sub;
        const pos = tickN % perBar;
        const isBeat = pos % c.sub === 0;
        const level: 0 | 1 | 2 = !isBeat ? 0 : pos === 0 && c.accent && c.beats > 1 ? 2 : 1;
        click(ctx, next, level, c.sound, c.vol / 100);
        if (isBeat) {
          const b = pos / c.sub;
          uiTimers.current.push(window.setTimeout(() => setBeat(b), Math.max(0, (next - ctx.currentTime) * 1000)));
          if (uiTimers.current.length > 64) uiTimers.current.splice(0, 32);
        }
        next += step;
        tickN++;
      }
    };
    schedule();
    timer.current = window.setInterval(schedule, 25);
    setRunning(true);
  }, []);

  useEffect(() => stop, [stop]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest("input,textarea,button,[role=slider],[role=listbox]")) return;
      e.preventDefault();
      if (timer.current) stop();
      else start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [start, stop]);

  const set = (v: number) => setBpm(Math.max(30, Math.min(260, Math.round(v))));
  const tap = () => {
    const now = performance.now();
    const list = taps.current.filter((x) => now - x < 2500);
    list.push(now);
    taps.current = list.slice(-6);
    if (taps.current.length >= 2) {
      const d = taps.current.slice(1).map((x, i) => x - taps.current[i]);
      set(60000 / (d.reduce((s, v) => s + v, 0) / d.length));
    }
  };
  const n = +beats;
  return (
    <div className="space-y-4">
      <div className="panel space-y-6">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <IconButton label={t.slower} variant="secondary" onClick={() => set(bpm - 1)}>
            <Minus size={18} />
          </IconButton>
          <div className="min-w-40 text-center">
            <div className="text-6xl font-semibold tabular-nums text-text-primary">{bpm}</div>
            <div className="text-sm text-text-secondary">
              BPM · <span lang="it">{marking(bpm)}</span>
            </div>
          </div>
          <IconButton label={t.faster} variant="secondary" onClick={() => set(bpm + 1)}>
            <Plus size={18} />
          </IconButton>
        </div>
        <div className="flex flex-wrap justify-center gap-2" dir="ltr" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <span key={i} className={`h-5 w-5 rounded-full border transition-colors duration-75 ${beat === i ? (i === 0 && accent && n > 1 ? "border-brand-primary bg-brand-primary scale-125" : "border-brand-primary bg-brand-primary") : "border-border-hover bg-surface-section"}`} />
          ))}
        </div>
        <Slider label={t.tempo} value={bpm} onChange={set} min={30} max={260} step={1} showValue thumbLabel={t.tempo} />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" variant="primary" className="min-w-36 gap-2" onClick={running ? stop : start}>
            {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {running ? t.stop : t.start}
          </Button>
          <Button size="lg" variant="secondary" onClick={tap}>
            {t.tap}
          </Button>
        </div>
        <p className="text-center text-xs text-text-tertiary">{t.keys}</p>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Select label={t.beatsPerBar} value={beats} onChange={setBeats} containerClassName="w-36" options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
        <Select
          label={t.subdivision}
          value={sub}
          onChange={setSub}
          containerClassName="w-48"
          options={[
            { value: "1", label: t.subQuarter },
            { value: "2", label: t.subEighth },
            { value: "3", label: t.subTriplet },
            { value: "4", label: t.subSixteenth },
          ]}
        />
        <Select
          label={t.sound}
          value={sound}
          onChange={(v) => setSound(v as Sound)}
          containerClassName="w-40"
          options={(["click", "beep", "wood", "cowbell"] as Sound[]).map((s) => ({ value: s, label: t["sound_" + s] }))}
        />
        <div className="min-w-48 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <Check label={t.accent} v={accent} set={setAccent} />
      </div>
    </div>
  );
}
