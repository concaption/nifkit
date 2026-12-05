"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RangeSlider } from "@/components/ui/Slider";
import { fmt, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { Presets, TimeInput } from "./_media/ui";
import { EVEN, VideoJob, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";

export default function VideoTrim({ t, c }: ToolProps) {
  const v = useVideoFile();
  const ref = useRef<HTMLVideoElement>(null);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [mode, setMode] = useState<"fast" | "exact">("fast");
  const dur = v.meta?.duration ?? 0;
  useEffect(() => {
    if (v.meta) setRange([0, v.meta.duration]);
  }, [v.meta]);
  const now = () => ref.current?.currentTime ?? 0;
  const preview = () => {
    const el = ref.current;
    if (!el) return;
    el.currentTime = range[0];
    void el.play();
    const stopAt = () => {
      if (el.currentTime >= range[1]) {
        el.pause();
        el.removeEventListener("timeupdate", stopAt);
      }
    };
    el.addEventListener("timeupdate", stopAt);
  };
  const len = Math.max(0, range[1] - range[0]);
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} videoRef={ref} />}>
      <div className="panel space-y-4">
        {dur > 0 && (
          <RangeSlider
            label={fmt(t.clip, { d: fmtTime(len) })}
            value={range}
            onChange={(r) => {
              setRange(r);
              if (ref.current) ref.current.currentTime = r[0] !== range[0] ? r[0] : r[1];
            }}
            min={0}
            max={dur}
            step={0.01}
            showValue
            formatValue={(x) => fmtTime(x, 1)}
            thumbLabels={[t.start, t.end]}
          />
        )}
        <div className="flex flex-wrap items-end gap-3">
          <TimeInput label={t.start} value={range[0]} max={dur || undefined} onChange={(x) => setRange([Math.min(x, range[1]), range[1]])} />
          <TimeInput label={t.end} value={range[1]} max={dur || undefined} onChange={(x) => setRange([range[0], Math.max(x, range[0])])} />
          <Button size="sm" variant="secondary" onClick={() => setRange([Math.min(now(), range[1]), range[1]])}>
            {t.setStart}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setRange([range[0], Math.max(now(), range[0])])}>
            {t.setEnd}
          </Button>
          <Button size="sm" variant="ghost" onClick={preview}>
            {t.preview}
          </Button>
        </div>
        <div className="space-y-2">
          <Presets
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "fast", label: t.fast, hint: t.fastHint },
              { value: "exact", label: t.exact, hint: t.exactHint },
            ]}
          />
          <p className="text-xs text-text-tertiary">{mode === "fast" ? t.fastNote : t.exactNote}</p>
        </div>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.trim}
        spec={() => {
          if (dur && len < 0.05) return t.tooShort;
          const ss = range[0].toFixed(3);
          const tt = len.toFixed(3);
          if (mode === "fast") {
            const ext = extOf(v.file!.name);
            return {
              args: ["-ss", ss, "-i", "@input", "-t", tt, "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-avoid_negative_ts", "make_zero"],
              ext,
              mime: mimeOf(ext),
              duration: len,
              suffix: "-trimmed",
            };
          }
          const ext = extOf(v.file!.name) === "webm" ? "webm" : "mp4";
          return {
            args: ["-ss", ss, "-i", "@input", "-t", tt, "-vf", EVEN, ...encodeArgs(ext, 20)],
            ext,
            mime: mimeOf(ext),
            duration: len,
            suffix: "-trimmed",
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} videoRef={ref} />
  );
}
