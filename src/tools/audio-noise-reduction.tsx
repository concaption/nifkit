"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { fmt, type ToolProps } from "./kit";
import { AudioTool, MediaDrop, AUDIO_ACCEPT, useAudioFile } from "./_media/ui";
import { encodeWav } from "./_media/encode";
import { rms, type Pcm } from "./_media/audio";
import { RNNOISE_MB, denoise } from "./_media-device/denoise";
import { noisySpeechPcm } from "./_media-device/noisysample";

const dbfs = (x: number) => (x > 0 ? `${(20 * Math.log10(x)).toFixed(1)} dBFS` : "-∞");

/** Level of the quietest 10% of 50 ms blocks: a simple estimate of the background noise floor. */
function floor(p: Pcm) {
  const ch = p.ch[0];
  const block = Math.round(p.rate * 0.05);
  const levels: number[] = [];
  for (let o = 0; o + block <= ch.length; o += block) {
    let s = 0;
    for (let i = o; i < o + block; i++) s += ch[i] * ch[i];
    levels.push(Math.sqrt(s / block));
  }
  levels.sort((a, b) => a - b);
  return levels.length ? levels[Math.floor(levels.length * 0.1)] : 0;
}

export default function AudioNoiseReduction({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [strength, setStrength] = useState(100);
  const [loading, setLoading] = useState(false);

  if (!a.file)
    return (
      <MediaDrop
        accept={AUDIO_ACCEPT}
        onFiles={(f) => a.load(f[0])}
        c={c}
        hint={t.audioHint}
        make={() => new File([encodeWav(noisySpeechPcm(), 16)], "noisy-voice-sample.wav", { type: "audio/wav" })}
        label={c.trySample}
      />
    );

  return (
    <div className="space-y-3">
      <AudioTool
        t={t}
        c={c}
        a={a}
        suffix="-denoised"
        deps={[strength]}
        process={async (p, onProgress) => {
          setLoading(true);
          try {
            return await denoise(p, strength / 100, (f) => {
              setLoading(false);
              onProgress(f);
            });
          } catch (e) {
            throw new Error(e instanceof Error && /fetch|import|load|network/i.test(e.message) ? t.loadFailed : t.failed);
          } finally {
            setLoading(false);
          }
        }}
        controls={
          <>
            <div className="min-w-56 flex-1">
              <Slider label={t.strength} value={strength} onChange={setStrength} min={10} max={100} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.strength} />
            </div>
            <p className="w-full text-xs text-text-tertiary">{strength < 100 ? t.strengthHint : t.fullHint}</p>
            {loading && <p className="w-full text-xs text-text-secondary">{fmt(t.loadingModel, { mb: RNNOISE_MB })}</p>}
          </>
        }
        resultExtra={(out, src) => (
          <p className="text-sm text-text-secondary">
            {fmt(t.floorChange, { before: dbfs(floor(src)), after: dbfs(floor(out)) })} · {fmt(t.levelChange, { before: dbfs(rms(src)), after: dbfs(rms(out)) })}
          </p>
        )}
      />
      <p className="text-xs text-text-tertiary">{fmt(t.note, { mb: RNNOISE_MB })}</p>
    </div>
  );
}
