"use client";
import { useState } from "react";
import { MoreOptions, Segmented, type ToolProps } from "./kit";
import { EVEN, VideoJob, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";

export default function MuteVideo({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [mode, setMode] = useState<"copy" | "mp4">("copy");
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel space-y-3">
        <p className="text-sm text-text-secondary">{mode === "copy" ? t.copyNote : t.mp4Note}</p>
        <MoreOptions c={c}>
          <div>
            <span className="label">{t.outFormat}</span>
            <Segmented
              label={t.outFormat}
              value={mode}
              onChange={setMode}
              options={[
                { value: "copy", label: t.keepFormat },
                { value: "mp4", label: t.reencodeMp4 },
              ]}
            />
          </div>
        </MoreOptions>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.removeAudio}
        spec={() => {
          if (mode === "mp4")
            return {
              args: ["-i", "@input", "-vf", EVEN, ...encodeArgs("mp4", 20, null)],
              ext: "mp4",
              mime: "video/mp4",
              suffix: "-muted",
            };
          const ext = extOf(v.file!.name);
          return {
            args: ["-i", "@input", "-map", "0:v", "-c", "copy", "-an"],
            ext,
            mime: mimeOf(ext),
            suffix: "-muted",
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
