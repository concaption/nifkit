"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { ChipGroup, MoreOptions, Segmented, baseName, fmt, useUrlState, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { runFfmpeg } from "./_media/ffmpeg";
import { EVEN, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";
import { forwardPiece, join, reversedPieces } from "./_tk-video/chunks";
import { Job, copyExt } from "./_tk-video/job";

type Mode = "repeat" | "boomerang";
type Enc = "fast" | "mp4";
const COUNTS = [2, 3, 4, 5, 10];

export default function LoopVideo({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [n, setN] = useState(3);
  const [mode, setMode] = useState<Mode>("repeat");
  const [enc, setEnc] = useState<Enc>("fast");
  useUrlState({
    n: { value: n, set: (x) => setN(Math.max(2, Math.min(100, Math.round(x)))), default: 3 },
    mode: { value: mode, set: (x) => (x === "boomerang" || x === "repeat") && setMode(x), default: "repeat" },
  });
  const dur = v.meta?.duration;
  // A boomerang plays forward then backward: one pass is twice as long.
  const total = dur ? dur * n * (mode === "boomerang" ? 2 : 1) : null;

  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel space-y-4">
        <div>
          <span className="label">{t.mode}</span>
          <Segmented
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "repeat", label: t.repeat },
              { value: "boomerang", label: t.boomerang },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <ChipGroup label={t.times} showLabel value={COUNTS.includes(n) ? n : null} onChange={setN} options={COUNTS.map((x) => ({ value: x, label: `${x}×`, dir: "ltr" as const }))} />
          <NumberField label={t.custom} value={n} onChange={(x) => x != null && setN(Math.max(2, Math.min(100, Math.round(x))))} min={2} max={100} step={1} suffix="×" className="w-28" />
        </div>
        {total != null && (
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.newLength, { d: fmtTime(total) })}
          </p>
        )}
        {mode === "boomerang" && <p className="text-xs text-text-tertiary">{t.boomerangNote}</p>}
        {mode === "repeat" && (
          <MoreOptions c={c}>
            <div>
              <span className="label">{t.outFormat}</span>
              <Segmented
                label={t.outFormat}
                value={enc}
                onChange={setEnc}
                options={[
                  { value: "fast", label: t.keepFormat },
                  { value: "mp4", label: t.reencodeMp4 },
                ]}
              />
            </div>
            <p className="w-full text-xs text-text-tertiary">{enc === "fast" ? t.copyNote : t.mp4Note}</p>
          </MoreOptions>
        )}
      </div>
      <Job
        t={t}
        c={c}
        before={v.file.size}
        resetKey={[v.file, n, mode, enc].join("|") + v.file.name}
        startLabel={t.loopIt}
        run={async (ctx) => {
          const file = v.file!;
          const inExt = extOf(file.name);
          const inName = `input.${inExt}`;
          const common = { inputs: [{ name: inName, data: file }], onStatus: ctx.onStatus, onProgress: ctx.onProgress, duration: total ?? undefined };
          let args: string[];
          let ext: string;
          if (mode === "boomerang") {
            // Forward copy plus a reversed copy (encoded in short pieces to stay within memory), joined n times
            // by stream copy. Video only: reversed sound is rarely wanted in a boomerang.
            const d = dur ?? 0;
            if (!d) return t.noDuration;
            const fwd = await forwardPiece(file, d, 21, ctx, 0, 0.35);
            const rev = await reversedPieces(file, d, 21, ctx, 0.35, 0.6);
            const pieces = [fwd, ...rev];
            const order = Array.from({ length: n }, () => pieces.map((_, i) => i)).flat();
            const blob = await join(pieces, order, null, ctx);
            return { blob, name: `${baseName(file.name)}-boomerang-${n}x.mp4` };
          } else if (enc === "fast") {
            ext = copyExt(inExt);
            args = ["-stream_loop", String(n - 1), "-i", `@in/${inName}`, "-map", "0:v?", "-map", "0:a?", "-c", "copy", ...(ext === "mp4" || ext === "mov" ? ["-movflags", "+faststart"] : [])];
          } else {
            ext = "mp4";
            args = ["-stream_loop", String(n - 1), "-i", `@in/${inName}`, "-vf", EVEN, ...encodeArgs("mp4", 21, 128)];
          }
          const blob = await runFfmpeg({ ...common, args, output: `output.${ext}`, mime: mimeOf(ext) });
          return { blob, name: `${baseName(file.name)}-loop-${n}x.${ext}` };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
