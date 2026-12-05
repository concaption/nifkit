"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Headphones, Pause, Play } from "@/components/icons";
import { MoreOptions, fmt, type ToolProps } from "./kit";
import { ExportPanel, noise, useLive, type Build } from "./_media/gen";

const PRESETS = [
  { id: "delta", beat: 2, carrier: 150 },
  { id: "theta", beat: 6, carrier: 200 },
  { id: "alpha", beat: 10, carrier: 200 },
  { id: "beta", beat: 18, carrier: 250 },
  { id: "gamma", beat: 40, carrier: 300 },
];

export default function BinauralBeats({ t, c }: ToolProps) {
  const [carrier, setCarrier] = useState(200);
  const [beat, setBeat] = useState(10);
  const [vol, setVol] = useState(30);
  const [bg, setBg] = useState(0);
  const [timer, setTimer] = useState("0");
  const [left, setLeft] = useState<number | null>(null);
  const nodes = useRef<{ l: OscillatorNode; r: OscillatorNode; g: GainNode; n: GainNode } | null>(null);
  const cur = useRef({ carrier, beat, vol, bg });
  cur.current = { carrier, beat, vol, bg };

  const build: Build = (ctx, out, t0, dur) => {
    const s = cur.current;
    const merger = ctx.createChannelMerger(2);
    const l = ctx.createOscillator();
    const r = ctx.createOscillator();
    l.frequency.value = s.carrier - s.beat / 2;
    r.frequency.value = s.carrier + s.beat / 2;
    l.connect(merger, 0, 0);
    r.connect(merger, 0, 1);
    const g = ctx.createGain();
    g.gain.value = s.vol / 100;
    merger.connect(g).connect(out);
    const len = ctx.sampleRate * 8;
    const nb = ctx.createBuffer(2, len, ctx.sampleRate);
    nb.copyToChannel(noise("pink", len) as Float32Array<ArrayBuffer>, 0);
    nb.copyToChannel(noise("pink", len) as Float32Array<ArrayBuffer>, 1);
    const ns = ctx.createBufferSource();
    ns.buffer = nb;
    ns.loop = true;
    const n = ctx.createGain();
    n.gain.value = s.bg / 100;
    ns.connect(n).connect(out);
    for (const o of [l, r, ns]) {
      o.start(t0);
      if (dur != null) o.stop(t0 + dur);
    }
    if (ctx instanceof AudioContext) nodes.current = { l, r, g, n };
    return () => {
      for (const o of [l, r, ns])
        try {
          o.stop();
        } catch {
          /* stopped */
        }
    };
  };
  const live = useLive(build);

  useEffect(() => {
    const x = nodes.current;
    if (!x || !live.playing) return;
    const now = x.g.context.currentTime;
    x.l.frequency.setTargetAtTime(carrier - beat / 2, now, 0.05);
    x.r.frequency.setTargetAtTime(carrier + beat / 2, now, 0.05);
    x.g.gain.setTargetAtTime(vol / 100, now, 0.05);
    x.n.gain.setTargetAtTime(bg / 100, now, 0.05);
  }, [carrier, beat, vol, bg, live.playing]);

  useEffect(() => {
    if (!live.playing || timer === "0") return setLeft(null);
    const end = Date.now() + +timer * 60_000;
    setLeft(+timer * 60);
    const id = setInterval(() => {
      const r = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(r);
      if (r <= 0) live.stop();
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.playing, timer]);

  const band = beat < 4 ? "delta" : beat < 8 ? "theta" : beat < 13 ? "alpha" : beat < 30 ? "beta" : "gamma";
  return (
    <div className="space-y-4">
      <div className="panel flex items-start gap-3">
        <Headphones size={18} className="mt-0.5 shrink-0 text-brand-primary" aria-hidden="true" />
        <p className="text-sm text-text-secondary">{t.headphones}</p>
      </div>
      <div className="panel space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={band === p.id}
              onClick={() => (setBeat(p.beat), setCarrier(p.carrier))}
              className={`rounded-xl border px-3 py-3 text-start transition-colors ${band === p.id ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover"}`}
            >
              <div className="text-sm font-medium text-text-primary">{t[p.id]}</div>
              <div className="mt-0.5 text-xs text-text-tertiary">{t[p.id + "Desc"]}</div>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button size="lg" variant="primary" className="gap-2" onClick={live.toggle}>
            {live.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {live.playing ? t.stop : t.play}
          </Button>
          {left != null && <span className="text-sm text-text-secondary tabular-nums">{fmt(t.stopsIn, { m: Math.floor(left / 60), s: String(left % 60).padStart(2, "0") })}</span>}
        </div>
        <p className="text-sm text-text-secondary tabular-nums" aria-live="polite">
          {t.leftEar} <span dir="ltr" className="font-medium text-text-primary">{(carrier - beat / 2).toFixed(2)} Hz</span>
          <span className="mx-2 text-text-tertiary">·</span>
          {t.rightEar} <span dir="ltr" className="font-medium text-text-primary">{(carrier + beat / 2).toFixed(2)} Hz</span>
          <span className="mx-2 text-text-tertiary">·</span>
          {t.beat} <span dir="ltr" className="font-medium text-text-primary">{beat} Hz</span>
        </p>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-44 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <div className="min-w-44 flex-1">
          <Slider label={t.background} value={bg} onChange={setBg} min={0} max={100} showValue formatValue={(v) => (v ? `${v}%` : t.off)} thumbLabel={t.background} />
        </div>
        <Select
          label={t.timer}
          value={timer}
          onChange={setTimer}
          containerClassName="w-44"
          options={[{ value: "0", label: t.noTimer }, ...[5, 10, 15, 20, 30, 45, 60, 90].map((m) => ({ value: String(m), label: fmt(t.minutes, { n: m }) }))]}
        />
        <MoreOptions c={c} className="w-full">
        <div className="min-w-52 flex-1">
          <Slider label={t.beatFreq} value={beat} onChange={setBeat} min={0.5} max={45} step={0.5} showValue formatValue={(v) => `${v} Hz`} thumbLabel={t.beatFreq} />
        </div>
        <div className="min-w-52 flex-1">
          <Slider label={t.carrier} value={carrier} onChange={setCarrier} min={60} max={1000} step={1} showValue formatValue={(v) => `${v} Hz`} thumbLabel={t.carrier} />
        </div>
        </MoreOptions>
        <p className="w-full text-xs text-text-tertiary">{t.disclaimer}</p>
      </div>
      <ExportPanel t={t} c={c} build={build} name={`binaural-${beat}hz`} defaultDur={300} maxDur={900} />
    </div>
  );
}
