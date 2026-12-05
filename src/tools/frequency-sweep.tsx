"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import { ExportPanel, useLive, useRestartOn, type Build } from "./_media/gen";
import { ProgressBar } from "./_media/ui";
import { audioCtx } from "./_media/audio";

type Curve = "log" | "linear";

export default function FrequencySweep({ t, c }: ToolProps) {
  const [from, setFrom] = useState<number | null>(20);
  const [to, setTo] = useState<number | null>(20000);
  const [dur, setDur] = useState<number | null>(20);
  const [curve, setCurve] = useState<Curve>("log");
  const [wave, setWave] = useState<OscillatorType>("sine");
  const [vol, setVol] = useState(25);
  const [loop, setLoop] = useState(false);
  const [now, setNow] = useState<{ f: number; p: number } | null>(null);
  const f0 = Math.max(1, from ?? 20);
  const f1 = Math.max(1, to ?? 20000);
  const d = Math.max(0.5, dur ?? 10);
  const cur = useRef({ f0, f1, d, curve, wave, vol, loop });
  cur.current = { f0, f1, d, curve, wave, vol, loop };
  const startAt = useRef(0);

  const freqAt = (x: number, s = cur.current) => (s.curve === "log" ? s.f0 * Math.pow(s.f1 / s.f0, x) : s.f0 + (s.f1 - s.f0) * x);

  const build: Build = (ctx, out, t0, len) => {
    const s = cur.current;
    const osc = ctx.createOscillator();
    osc.type = s.wave;
    const g = ctx.createGain();
    g.gain.value = s.vol / 100;
    osc.connect(g).connect(out);
    const reps = len == null ? (s.loop ? 500 : 1) : Math.ceil(len / s.d);
    for (let r = 0; r < reps; r++) {
      const a = t0 + r * s.d;
      osc.frequency.setValueAtTime(s.f0, a);
      if (s.curve === "log") osc.frequency.exponentialRampToValueAtTime(s.f1, a + s.d);
      else osc.frequency.linearRampToValueAtTime(s.f1, a + s.d);
    }
    osc.start(t0);
    const end = len ?? s.d * reps;
    osc.stop(t0 + end);
    if (ctx instanceof AudioContext) {
      startAt.current = t0;
      osc.onended = () => live.stop();
    }
    return () => {
      osc.onended = null;
      try {
        osc.stop();
      } catch {
        /* stopped */
      }
    };
  };
  const live = useLive(build);
  useRestartOn(live, [f0, f1, d, curve, wave, vol, loop]);

  useEffect(() => {
    if (!live.playing) return setNow(null);
    let raf = 0;
    const ctx = audioCtx();
    const tick = () => {
      const s = cur.current;
      const el = Math.max(0, ctx.currentTime - startAt.current);
      const x = s.loop ? (el % s.d) / s.d : Math.min(1, el / s.d);
      setNow({ f: freqAt(x), p: x });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live.playing]);

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="w-40">
          <NumberField label={t.from} value={from} onChange={setFrom} min={1} max={22000} suffix="Hz" />
        </div>
        <div className="w-40">
          <NumberField label={t.to} value={to} onChange={setTo} min={1} max={22000} suffix="Hz" />
        </div>
        <div className="w-32">
          <NumberField label={t.sweepTime} value={dur} onChange={setDur} min={0.5} max={600} step={0.5} suffix="s" />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <Check label={t.loop} v={loop} set={setLoop} />
        <MoreOptions c={c} className="w-full">
        <div>
          <span className="label">{t.scale}</span>
          <Segmented
            label={t.scale}
            value={curve}
            onChange={setCurve}
            options={[
              { value: "log", label: t.logScale },
              { value: "linear", label: t.linearScale },
            ]}
          />
        </div>
        <Select
          label={t.waveform}
          value={wave}
          onChange={(v) => setWave(v as OscillatorType)}
          containerClassName="w-40"
          options={[
            { value: "sine", label: t.sine },
            { value: "square", label: t.square },
            { value: "sawtooth", label: t.sawtooth },
            { value: "triangle", label: t.triangle },
          ]}
        />
        </MoreOptions>
        <div className="flex w-full flex-wrap gap-1.5">
          {[
            [20, 20000],
            [20, 200],
            [200, 2000],
            [2000, 20000],
            [8000, 20000],
            [20000, 20],
          ].map(([a, b]) => (
            <Button key={`${a}-${b}`} size="sm" variant={a === from && b === to ? "primary" : "ghost"} onClick={() => (setFrom(a), setTo(b))}>
              <span dir="ltr">
                {a >= 1000 ? `${a / 1000}k` : a} → {b >= 1000 ? `${b / 1000}k` : b} Hz
              </span>
            </Button>
          ))}
        </div>
      </div>
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Button size="lg" variant="primary" className="gap-2" onClick={live.toggle}>
            {live.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {live.playing ? t.stop : t.play}
          </Button>
          {now && (
            <span className="text-2xl font-semibold tabular-nums text-text-primary" dir="ltr">
              {Math.round(now.f)} Hz
            </span>
          )}
        </div>
        {now && <ProgressBar value={now.p} />}
        <p className="text-xs text-text-tertiary">{t.safety}</p>
      </div>
      <ExportPanel t={t} c={c} build={build} name={`sweep-${f0}-${f1}hz`} fixedDur={d} />
    </div>
  );
}
