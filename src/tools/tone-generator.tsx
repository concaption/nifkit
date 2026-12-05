"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { MoreOptions, Segmented, type ToolProps } from "./kit";
import { ExportPanel, logFreq, logPos, noteName, useLive, type Build } from "./_media/gen";

type Wave = OscillatorType;
const LO = 20;
const HI = 20000;
const PRESETS = [50, 100, 200, 440, 1000, 2000, 5000, 10000, 15000];

export default function ToneGenerator({ t, c }: ToolProps) {
  const [freq, setFreq] = useState(440);
  const [wave, setWave] = useState<Wave>("sine");
  const [vol, setVol] = useState(25);
  const [pan, setPan] = useState(0);
  const nodes = useRef<{ osc: OscillatorNode; g: GainNode; p: StereoPannerNode } | null>(null);
  const cur = useRef({ freq, wave, vol, pan });
  cur.current = { freq, wave, vol, pan };

  const build: Build = (ctx, out, t0, dur) => {
    const s = cur.current;
    const osc = ctx.createOscillator();
    osc.type = s.wave;
    osc.frequency.value = s.freq;
    const g = ctx.createGain();
    // Square and saw waves are much louder than sine at the same amplitude.
    g.gain.value = (s.vol / 100) * (s.wave === "sine" || s.wave === "triangle" ? 1 : 0.5);
    const p = ctx.createStereoPanner();
    p.pan.value = s.pan / 100;
    osc.connect(g).connect(p).connect(out);
    osc.start(t0);
    if (dur != null) osc.stop(t0 + dur);
    if (ctx instanceof AudioContext) nodes.current = { osc, g, p };
    return () => {
      try {
        osc.stop();
      } catch {
        /* stopped */
      }
    };
  };
  const live = useLive(build);

  useEffect(() => {
    const n = nodes.current;
    if (!n || !live.playing) return;
    const now = n.osc.context.currentTime;
    n.osc.type = wave;
    n.osc.frequency.setTargetAtTime(freq, now, 0.01);
    n.g.gain.setTargetAtTime((vol / 100) * (wave === "sine" || wave === "triangle" ? 1 : 0.5), now, 0.01);
    n.p.pan.setTargetAtTime(pan / 100, now, 0.01);
  }, [freq, wave, vol, pan, live.playing]);

  const setF = (v: number) => setFreq(Math.max(1, Math.min(22000, Math.round(v * 100) / 100)));
  return (
    <div className="space-y-4">
      <div className="panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-4xl font-semibold tabular-nums text-text-primary" dir="ltr">
              {freq} Hz
            </div>
            <div className="text-sm text-text-secondary" dir="ltr">
              {noteName(freq)}
            </div>
          </div>
          <Button size="lg" variant="primary" className="gap-2" onClick={live.toggle}>
            {live.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {live.playing ? t.stop : t.play}
          </Button>
        </div>
        <Slider label={t.frequency} value={logPos(freq, LO, HI)} onChange={(p) => setF(Math.round(logFreq(p, LO, HI)))} min={0} max={1000} step={1} showValue formatValue={(p) => `${Math.round(logFreq(p, LO, HI))} Hz`} thumbLabel={t.frequency} />
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button key={p} size="sm" variant={p === freq ? "primary" : "ghost"} onClick={() => setF(p)}>
              {p >= 1000 ? `${p / 1000} kHz` : `${p} Hz`}
            </Button>
          ))}
        </div>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <div>
          <span className="label">{t.waveform}</span>
          <Segmented
            label={t.waveform}
            value={wave}
            onChange={setWave}
            options={[
              { value: "sine", label: t.sine },
              { value: "square", label: t.square },
              { value: "sawtooth", label: t.sawtooth },
              { value: "triangle", label: t.triangle },
            ]}
          />
        </div>
        <div className="min-w-52 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <MoreOptions c={c} className="w-full">
        <div className="flex w-full flex-wrap items-end gap-3">
          <div className="w-40">
            <NumberField label={t.exact} value={freq} onChange={(v) => v != null && setF(v)} min={1} max={22000} step={0.01} suffix="Hz" />
          </div>
          <Button size="sm" variant="secondary" onClick={() => setF(freq / 2)}>
            {t.octaveDown}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setF(freq * Math.pow(2, -1 / 12))}>
            {t.semiDown}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setF(freq * Math.pow(2, 1 / 12))}>
            {t.semiUp}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setF(freq * 2)}>
            {t.octaveUp}
          </Button>
        </div>
        <div className="min-w-52 flex-1">
          <Slider label={t.balance} value={pan} onChange={setPan} min={-100} max={100} showValue formatValue={(v) => (v === 0 ? t.center : v < 0 ? `${t.leftShort} ${-v}%` : `${t.rightShort} ${v}%`)} thumbLabel={t.balance} />
        </div>
        </MoreOptions>
        <p className="w-full text-xs text-text-tertiary">{t.safety}</p>
      </div>
      <ExportPanel t={t} c={c} build={build} name={`tone-${freq}hz-${wave}`} />
    </div>
  );
}
