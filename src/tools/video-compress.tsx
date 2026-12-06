"use client";
import { useRef, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, Presets as UseCases, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { Presets } from "./_media/ui";
import { VideoJob, VideoSource, VideoSplit, useVideoFile } from "./_media/video";

type Mode = "quality" | "size";
type Preset = "small" | "balanced" | "high" | "size";
// One choice covers what most people want; the fine controls stay under More options.
const PRESETS: Record<Exclude<Preset, "size">, { crf: number; maxH: string }> = {
  small: { crf: 32, maxH: "480" },
  balanced: { crf: 28, maxH: "720" },
  high: { crf: 23, maxH: "1080" },
};

export default function VideoCompress({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [preset, setPreset] = useState<Preset>("balanced");
  const mode: Mode = preset === "size" ? "size" : "quality";
  const [crf, setCrf] = useState(28);
  const [target, setTarget] = useState<number | null>(25);
  const [maxH, setMaxH] = useState("720");
  const [fps, setFps] = useState("keep");
  const [abr, setAbr] = useState("96");
  const [speed, setSpeed] = useState("veryfast");
  // Use cases (?preset=email): a size cap for where the file is going, on top of the quality cards below.
  const uses = usePresets<{ preset: Preset; target: number | null; maxH: string; crf: number }>(
    [
      { id: "email", label: t.uEmail, hint: t.uEmailHint, values: { preset: "size" as Preset, target: 25, maxH: "720" } },
      { id: "discord", label: "Discord", hint: t.uDiscordHint, values: { preset: "size" as Preset, target: 10, maxH: "720" } },
      { id: "chat", label: t.uChat, hint: t.uChatHint, values: { preset: "size" as Preset, target: 16, maxH: "720" } },
      { id: "web", label: t.uWeb, hint: t.uWebHint, values: { preset: "high" as Preset, crf: 23, maxH: "1080" } },
    ],
    { preset: [preset, setPreset], target: [target, setTarget], maxH: [maxH, setMaxH], crf: [crf, setCrf] },
  );
  const dur = v.meta?.duration;
  const level = crf <= 23 ? t.levelLight : crf <= 29 ? t.levelBalanced : t.levelStrong;
  // The quality card to return to when switching back from Target size.
  const lastQ = useRef<Exclude<Preset, "size">>("balanced");
  if (preset !== "size") lastQ.current = preset;
  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== "size") {
      setCrf(PRESETS[p].crf);
      setMaxH(PRESETS[p].maxH);
    }
  };

  const scale = () => {
    if (maxH === "keep") return "scale=trunc(iw/2)*2:trunc(ih/2)*2";
    // Limit the short side, never upscale, keep even sizes.
    const H = +maxH;
    return `scale='if(gt(iw,ih),-2,min(${H},trunc(iw/2)*2))':'if(gt(iw,ih),min(${H},trunc(ih/2)*2),-2)':flags=bicubic`;
  };
  const videoKbps = () => {
    if (!dur || !target) return null;
    const total = (target * 8 * 1024 * 1024) / dur / 1000; // kbps for the whole file
    const audio = abr === "none" ? 0 : +abr;
    return Math.max(50, Math.floor(total * 0.97 - audio));
  };
  return (
    <div className="space-y-4">
      <UseCases ctl={uses} c={c} />
      {v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel space-y-4">
        {/* First row (design-adopt 2026-12-06): Target size or Quality, then the matching controls. */}
        <Segmented
          label={t.compressBy ?? t.mode}
          showLabel
          className="w-full"
          value={mode}
          onChange={(m) => pick(m === "size" ? "size" : lastQ.current)}
          options={[
            { value: "size" as Mode, label: t.bySize },
            { value: "quality" as Mode, label: t.byQuality ?? t.compression },
          ]}
        />
        {mode === "quality" && (
          <Presets
            label={t.mode}
            value={preset}
            onChange={pick}
            options={[
              { value: "small", label: t.pSmall, hint: t.pSmallHint },
              { value: "balanced", label: t.pBalanced, hint: t.pBalancedHint },
              { value: "high", label: t.pHigh, hint: t.pHighHint },
            ]}
          />
        )}
        {mode === "size" && (
          <div className="space-y-2">
            <div className="w-40">
              <NumberField label={t.targetSize} value={target} onChange={setTarget} min={1} max={4000} suffix="MB" />
            </div>
            <p className="text-xs text-text-tertiary">
              {dur
                ? fmt(t.sizeNote, {
                    kbps: videoKbps() ?? 0,
                    orig: formatBytes(v.file.size),
                  })
                : t.needDuration}
            </p>
          </div>
        )}
        <MoreOptions c={c}>
          {mode === "quality" && (
            <div className="min-w-64 flex-1">
              <Slider label={t.compression} value={crf} onChange={setCrf} min={18} max={38} step={1} showValue formatValue={(x) => `${level} (CRF ${x})`} thumbLabel={t.compression} />
            </div>
          )}
          <Select
            label={t.maxRes}
            value={maxH}
            onChange={setMaxH}
            containerClassName="w-40"
            options={[
              { value: "keep", label: t.keep },
              ...["1080", "720", "540", "480", "360"].map((x) => ({
                value: x,
                label: `${x}p`,
              })),
            ]}
          />
          <Select
            label={t.frameRate}
            value={fps}
            onChange={setFps}
            containerClassName="w-40"
            options={[
              { value: "keep", label: t.keep },
              ...["30", "24", "15"].map((x) => ({
                value: x,
                label: `${x} fps`,
              })),
            ]}
          />
          <Select
            label={t.audio}
            value={abr}
            onChange={setAbr}
            containerClassName="w-40"
            options={[
              { value: "128", label: "128 kbps" },
              { value: "96", label: "96 kbps" },
              { value: "64", label: "64 kbps" },
              { value: "none", label: t.noAudio },
            ]}
          />
          <Select
            label={t.encoderSpeed}
            value={speed}
            onChange={setSpeed}
            containerClassName="w-56"
            options={[
              { value: "ultrafast", label: t.speedFastest },
              { value: "veryfast", label: t.speedFast },
              { value: "medium", label: t.speedSmallest },
            ]}
          />
        </MoreOptions>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.compress}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          const vf = [scale(), ...(fps === "keep" ? [] : [`fps=${fps}`])].join(",");
          const rate: string[] = [];
          if (mode === "quality") rate.push("-crf", String(crf));
          else {
            const k = videoKbps();
            if (!k) return t.needDuration;
            rate.push("-b:v", `${k}k`, "-maxrate", `${Math.round(k * 1.5)}k`, "-bufsize", `${k * 2}k`);
          }
          return {
            args: ["-i", "@input", "-vf", vf, "-c:v", "libx264", "-preset", speed, ...rate, "-pix_fmt", "yuv420p", ...(abr === "none" ? ["-an"] : ["-c:a", "aac", "-b:a", `${abr}k`, "-ac", "2"]), "-movflags", "+faststart"],
            ext: "mp4",
            mime: "video/mp4",
            suffix: "-compressed",
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
      )}
    </div>
  );
}
