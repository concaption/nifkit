"use client";
import { useMemo, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import { AudioTool, Presets, useAudioFile } from "./_media/ui";
import { dbToGain, gain, gainToDb, loudness, peak, type Pcm } from "./_media/audio";

type Mode = "peak" | "lufs";

function removeDc(p: Pcm): Pcm {
  return {
    rate: p.rate,
    ch: p.ch.map((c) => {
      let m = 0;
      for (let i = 0; i < c.length; i++) m += c[i];
      m /= c.length || 1;
      const o = new Float32Array(c.length);
      for (let i = 0; i < c.length; i++) o[i] = c[i] - m;
      return o;
    }),
  };
}

const db = (v: number) => (isFinite(v) ? v.toFixed(1) : "-∞");

export default function NormalizeAudio({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [mode, setMode] = useState<Mode>("peak");
  const [peakDb, setPeakDb] = useState(-1);
  const [lufs, setLufs] = useState(-14);
  const [perCh, setPerCh] = useState(false);
  const [dc, setDc] = useState(true);
  const src = useMemo(() => (a.pcm ? { peak: gainToDb(peak(a.pcm)), lufs: loudness(a.pcm) } : null), [a.pcm]);
  return (
    <AudioTool
      t={t}
      c={c}
      a={a}
      live
      suffix="-normalized"
      deps={[mode, peakDb, lufs, perCh, dc]}
      process={(p0) => {
        const p = dc ? removeDc(p0) : p0;
        if (mode === "peak") {
          if (perCh) return { rate: p.rate, ch: p.ch.map((ch) => gain({ ch: [ch], rate: p.rate }, dbToGain(peakDb) / Math.max(1e-9, peak({ ch: [ch], rate: p.rate }))).ch[0]) };
          return gain(p, dbToGain(peakDb) / Math.max(1e-9, peak(p)));
        }
        const L = loudness(p);
        if (!isFinite(L)) return p;
        return gain(p, dbToGain(lufs - L), true);
      }}
      sourceExtra={() =>
        src && (
          <p className="text-sm text-text-secondary tabular-nums">
            {t.currentPeak} <span dir="ltr" className="font-medium text-text-primary">{db(src.peak)} dBFS</span>
            <span className="mx-2 text-text-tertiary">·</span>
            {t.currentLoudness} <span dir="ltr" className="font-medium text-text-primary">{db(src.lufs)} LUFS</span>
          </p>
        )
      }
      controls={
        <>
          <div>
            <span className="label">{t.mode}</span>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "peak", label: t.modePeak },
                { value: "lufs", label: t.modeLoudness },
              ]}
            />
          </div>
          {mode === "peak" ? (
            <>
              <div className="min-w-56 flex-1">
                <Slider label={t.targetPeak} value={peakDb} onChange={setPeakDb} min={-20} max={0} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} dBFS`} thumbLabel={t.targetPeak} />
              </div>
            </>
          ) : (
            <>
              <Presets
                label={t.preset}
                value={[-14, -16, -23, -11].includes(lufs) ? String(lufs) : ""}
                onChange={(v) => setLufs(+v)}
                options={[
                  ["-14", t.presetStreaming],
                  ["-16", t.presetPodcast],
                  ["-23", t.presetBroadcast],
                  ["-11", t.presetLoud],
                ].map(([value, s]) => {
                  // "Podcast and voice (-16 LUFS)" -> title + "-16 LUFS" as the hint
                  const m = /^(.*?)\s*[(（](.+)[)）]\s*$/.exec(s);
                  return { value, label: m ? m[1] : s, hint: m?.[2] };
                })}
              />
              <div className="min-w-56 flex-1">
                <Slider label={t.targetLoudness} value={lufs} onChange={setLufs} min={-30} max={-6} step={0.5} showValue formatValue={(v) => `${v.toFixed(1)} LUFS`} thumbLabel={t.targetLoudness} />
              </div>
            </>
          )}
          <MoreOptions c={c} className="w-full">
            {mode === "peak" && <Check label={t.perChannel} v={perCh} set={setPerCh} />}
            <Check label={t.removeDc} v={dc} set={setDc} />
          </MoreOptions>
        </>
      }
      resultExtra={(out) => (
        <div className="w-full">
          <p className="text-sm text-text-secondary tabular-nums">
            {t.newPeak} <span dir="ltr" className="font-medium text-text-primary">{db(gainToDb(peak(out)))} dBFS</span>
            <span className="mx-2 text-text-tertiary">·</span>
            {t.newLoudness} <span dir="ltr" className="font-medium text-text-primary">{db(loudness(out))} LUFS</span>
          </p>
          {mode === "lufs" && <p className="mt-1 text-xs text-text-tertiary">{t.limiterNote}</p>}
        </div>
      )}
    />
  );
}
