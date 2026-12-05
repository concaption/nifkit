"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Segmented, fmt, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { EVEN, VideoJob, VideoSource, VideoSplit, encodeArgs, useVideoFile } from "./_media/video";

/** atempo only accepts 0.5..2 per stage (older builds), so chain stages. */
function atempo(f: number) {
  const parts: string[] = [];
  let r = f;
  while (r > 2) (parts.push("atempo=2"), (r /= 2));
  while (r < 0.5) (parts.push("atempo=0.5"), (r /= 0.5));
  parts.push(`atempo=${r.toFixed(5)}`);
  return parts.join(",");
}

type Audio = "keep" | "tape" | "mute";

export default function VideoSpeed({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [f, setF] = useState(2);
  const [audio, setAudio] = useState<Audio>("keep");
  const dur = v.meta?.duration;
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-64 flex-1">
          <Slider label={t.speed} value={f} onChange={setF} min={0.25} max={4} step={0.05} showValue formatValue={(x) => `${x.toFixed(2)}×`} thumbLabel={t.speed} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4].map((p) => (
            <Button key={p} size="sm" variant={p === f ? "primary" : "secondary"} onClick={() => setF(p)}>
              {p}×
            </Button>
          ))}
        </div>
        <div>
          <span className="label">{t.audio}</span>
          <Segmented
            label={t.audio}
            value={audio}
            onChange={setAudio}
            options={[
              { value: "keep", label: t.keepPitch },
              { value: "tape", label: t.tape },
              { value: "mute", label: t.mute },
            ]}
          />
        </div>
        {dur != null && <p className="w-full text-sm text-text-secondary">{fmt(t.newLength, { d: fmtTime(dur / f) })}</p>}
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          if (f === 1) return t.nothing;
          const vf = `setpts=PTS/${f},${EVEN}`;
          const af = audio === "keep" ? atempo(f) : audio === "tape" ? `aresample=48000,asetrate=${Math.round(48000 * f)},aresample=48000` : null;
          return {
            args: ["-i", "@input", "-vf", vf, ...(af ? ["-af", af] : []), ...encodeArgs("mp4", 21, af ? 128 : null)],
            ext: "mp4",
            mime: "video/mp4",
            duration: dur ? dur / f : undefined,
            suffix: `-${f}x`,
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
