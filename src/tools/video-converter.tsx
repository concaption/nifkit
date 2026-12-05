"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { Presets } from "./_media/ui";
import { EVEN, VideoJob, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";

const TARGETS = ["mp4", "webm", "mov", "mkv", "avi", "mp3"] as const;
type Target = (typeof TARGETS)[number];

export default function VideoConverter({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [to, setTo] = useState<Target>("mp4");
  const [crf, setCrf] = useState(22);
  const [remux, setRemux] = useState(false);
  const src = v.file ? extOf(v.file.name) : "";
  const canRemux = to === "mp4" || to === "mov" || to === "mkv";
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel space-y-4">
        <Presets
          label={t.convertTo}
          value={to}
          onChange={setTo}
          options={TARGETS.map((x) => ({
            value: x,
            label: x.toUpperCase(),
            // "MP4 (H.264 + AAC)" -> the codec part as the hint
            hint: /[(（](.+)[)）]/.exec(t["to_" + x])?.[1] ?? t["to_" + x],
          }))}
        />
        <p className="text-xs text-text-tertiary">{remux && canRemux ? t.remuxNote : t["note_" + to]}</p>
        {canRemux && <Check label={t.remux} v={remux} set={setRemux} />}
        {to !== "mp3" && !(remux && canRemux) && (
          <MoreOptions c={c}>
            <div className="min-w-60 flex-1">
              <Slider label={t.quality} value={crf} onChange={setCrf} min={18} max={34} step={1} showValue formatValue={(x) => (x <= 20 ? t.qHigh : x <= 26 ? t.qGood : t.qSmall)} thumbLabel={t.quality} />
            </div>
          </MoreOptions>
        )}
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.convert}
        note={!(remux && canRemux) && to !== "mp3" ? <p className="text-xs text-text-tertiary">{t.slowNote}</p> : undefined}
        spec={() => {
          if (to === "mp3")
            return {
              args: ["-i", "@input", "-vn", "-c:a", "libmp3lame", "-b:a", "192k"],
              ext: "mp3",
              mime: "audio/mpeg",
              suffix: "",
            };
          if (remux && canRemux)
            return {
              args: ["-i", "@input", "-map", "0:v:0", "-map", "0:a?", "-c", "copy", ...(to === "mp4" || to === "mov" ? ["-movflags", "+faststart"] : [])],
              ext: to,
              mime: mimeOf(to),
              suffix: src === to ? "-remux" : "",
            };
          return {
            args: ["-i", "@input", "-vf", EVEN, ...encodeArgs(to, crf)],
            ext: to,
            mime: mimeOf(to),
            suffix: src === to ? "-converted" : "",
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
