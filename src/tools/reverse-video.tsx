"use client";
import { useState } from "react";
import { Segmented, baseName, fmt, useUrlState, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { VideoSource, VideoSplit, useVideoFile } from "./_media/video";
import { CHUNK_S, audioTrack, join, reversedPieces } from "./_tk-video/chunks";
import { Job } from "./_tk-video/job";

type Sound = "reverse" | "forward" | "mute";
type Q = "high" | "normal" | "small";
const CRF: Record<Q, number> = { high: 18, normal: 22, small: 28 };

export default function ReverseVideo({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [sound, setSound] = useState<Sound>("reverse");
  const [q, setQ] = useState<Q>("normal");
  useUrlState({ sound: { value: sound, set: (x) => ["reverse", "forward", "mute"].includes(x) && setSound(x as Sound), default: "reverse" } });
  const dur = v.meta?.duration;
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel space-y-4">
        <div>
          <span className="label">{t.audio}</span>
          <Segmented
            label={t.audio}
            value={sound}
            onChange={setSound}
            options={[
              { value: "reverse", label: t.soundReverse },
              { value: "forward", label: t.soundForward },
              { value: "mute", label: t.soundMute },
            ]}
          />
        </div>
        <div>
          <span className="label">{t.quality}</span>
          <Segmented
            label={t.quality}
            value={q}
            onChange={setQ}
            options={[
              { value: "high", label: t.qHigh },
              { value: "normal", label: t.qNormal },
              { value: "small", label: t.qSmall },
            ]}
          />
        </div>
        {dur != null && isFinite(dur) && <p className="text-sm text-text-secondary">{fmt(t.pieces, { n: Math.max(1, Math.ceil(dur / CHUNK_S)), d: fmtTime(dur) })}</p>}
      </div>
      <Job
        t={t}
        c={c}
        before={v.file.size}
        resetKey={[v.file.name, v.file.size, sound, q].join("|")}
        startLabel={t.reverseIt}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        run={async (ctx) => {
          const file = v.file!;
          if (!dur || !isFinite(dur)) return t.noDuration;
          const pieces = await reversedPieces(file, dur, CRF[q], ctx, 0, 0.9);
          const snd = sound === "mute" ? null : await audioTrack(file, sound === "reverse", ctx);
          ctx.onProgress(0.95);
          const blob = await join(pieces, pieces.map((_, i) => i), snd, ctx);
          return { blob, name: `${baseName(file.name)}-reversed.mp4` };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
