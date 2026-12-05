"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { fmt, type ToolProps } from "./kit";
import { ExportPanel, noise, useLive, useRestartOn, type Build } from "./_media/gen";
import { Presets } from "./_media/ui";

type Kind = "white" | "pink" | "brown" | "blue" | "violet";
const KINDS: Kind[] = ["white", "pink", "brown", "blue", "violet"];

export default function NoiseGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("pink");
  const [vol, setVol] = useState(40);
  const [tone, setTone] = useState(20000);
  const [timer, setTimer] = useState("0");
  const [left, setLeft] = useState<number | null>(null);
  const nodes = useRef<{ g: GainNode; lp: BiquadFilterNode } | null>(null);
  const cur = useRef({ kind, vol, tone });
  cur.current = { kind, vol, tone };

  const build: Build = (ctx, out, t0, dur) => {
    const s = cur.current;
    const len = ctx.sampleRate * 8;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    // Different noise per ear sounds wider and more natural than identical channels.
    buf.copyToChannel(noise(s.kind, len) as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(noise(s.kind, len) as Float32Array<ArrayBuffer>, 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = s.tone;
    const g = ctx.createGain();
    g.gain.value = s.vol / 100;
    src.connect(lp).connect(g).connect(out);
    src.start(t0);
    if (dur != null) src.stop(t0 + dur);
    if (ctx instanceof AudioContext) nodes.current = { g, lp };
    return () => {
      try {
        src.stop();
      } catch {
        /* stopped */
      }
    };
  };
  const live = useLive(build);
  useRestartOn(live, [kind]);

  useEffect(() => {
    const n = nodes.current;
    if (!n || !live.playing) return;
    const now = n.g.context.currentTime;
    n.g.gain.setTargetAtTime(vol / 100, now, 0.05);
    n.lp.frequency.setTargetAtTime(tone, now, 0.05);
  }, [vol, tone, live.playing]);

  // Sleep timer: fade out and stop.
  useEffect(() => {
    if (!live.playing || timer === "0") return setLeft(null);
    const end = Date.now() + +timer * 60_000;
    const id = setInterval(() => {
      const r = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(r);
      if (r <= 0) live.stop();
    }, 1000);
    setLeft(+timer * 60);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.playing, timer]);

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <Presets label={t.kind} value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t[k], hint: t[k + "Desc"] }))} />
        <div className="flex flex-wrap items-center gap-4">
          <Button size="lg" variant="primary" className="gap-2" onClick={live.toggle}>
            {live.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {live.playing ? t.stop : t.play}
          </Button>
          {left != null && <span className="text-sm text-text-secondary tabular-nums">{fmt(t.stopsIn, { m: Math.floor(left / 60), s: String(left % 60).padStart(2, "0") })}</span>}
        </div>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-52 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <div className="min-w-52 flex-1">
          <Slider label={t.softness} value={tone} onChange={setTone} min={300} max={20000} step={100} showValue formatValue={(v) => (v >= 20000 ? t.off : `${(v / 1000).toFixed(1)} kHz`)} thumbLabel={t.softness} />
        </div>
        <Select
          label={t.timer}
          value={timer}
          onChange={setTimer}
          containerClassName="w-44"
          options={[{ value: "0", label: t.noTimer }, ...[5, 15, 30, 45, 60, 90, 120, 480].map((m) => ({ value: String(m), label: m >= 60 ? fmt(t.hours, { n: m / 60 }) : fmt(t.minutes, { n: m }) }))]}
        />
      </div>
      <ExportPanel t={t} c={c} build={build} name={`${kind}-noise`} defaultDur={60} maxDur={900} />
    </div>
  );
}
