"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { MoreOptions, type ToolProps } from "./kit";
import { AudioTool } from "./_media/ui";
import { resample, toMono, type Pcm } from "./_media/audio";

const RATES = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000];

export default function AudioConverter({ t, c }: ToolProps) {
  const [rate, setRate] = useState("keep");
  const [chs, setChs] = useState("keep");
  return (
    <AudioTool
      t={t}
      c={c}
      live
      defaultFormat="mp3-192"
      suffix=""
      deps={[rate, chs]}
      process={async (p0) => {
        let p: Pcm = p0;
        if (chs === "mono") p = { ch: [toMono(p)], rate: p.rate };
        else if (chs === "stereo") p = { ch: p.ch.length >= 2 ? p.ch.slice(0, 2) : [p.ch[0], p.ch[0]], rate: p.rate };
        if (rate !== "keep") p = await resample(p, +rate);
        return p;
      }}
      compactResult
      sourceExtra={() =>
        <MoreOptions c={c} className="w-full">
          <Select label={t.sampleRate} value={rate} onChange={setRate} containerClassName="w-44" options={[{ value: "keep", label: t.keep }, ...RATES.map((r) => ({ value: String(r), label: `${r} Hz` }))]} />
          <Select
            label={t.channels}
            value={chs}
            onChange={setChs}
            containerClassName="w-40"
            options={[
              { value: "keep", label: t.keep },
              { value: "mono", label: t.mono },
              { value: "stereo", label: t.stereo },
            ]}
          />
          <p className="w-full text-xs text-text-tertiary">{t.formatsNote}</p>
        </MoreOptions>
      }
    />
  );
}
