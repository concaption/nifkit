"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, fmt, type ToolProps } from "./kit";
import { ChipGroup } from "./_media/ui";
import { VideoJob, VideoSource, VideoSplit, encodeArgs, mimeOf, useVideoFile } from "./_media/video";

type Mode = "preset" | "percent" | "custom";
type Fit = "stretch" | "pad" | "crop";
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export default function VideoResize({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [mode, setMode] = useState<Mode>("preset");
  const [h, setH] = useState("720");
  const [pct, setPct] = useState(50);
  const [cw, setCw] = useState<number | null>(1280);
  const [ch, setCh] = useState<number | null>(720);
  const [keep, setKeep] = useState(true);
  const [fit, setFit] = useState<Fit>("pad");
  const [fmtOut, setFmtOut] = useState("mp4");
  const m = v.meta;

  /** Output size and the -vf chain. */
  const plan = (): { w: number; h: number; vf: string } | null => {
    if (!m) return null;
    const ar = m.width / m.height;
    if (mode === "preset") {
      const H = +h;
      // "720p" means the short side is 720, so portrait videos keep their orientation.
      const portrait = m.height > m.width;
      const w = portrait ? even(H) : even(H * ar);
      const hh = portrait ? even(H / ar) : even(H);
      return { w, h: hh, vf: `scale=${w}:${hh}:flags=lanczos` };
    }
    if (mode === "percent") {
      const w = even((m.width * pct) / 100);
      const hh = even((m.height * pct) / 100);
      return { w, h: hh, vf: `scale=${w}:${hh}:flags=lanczos` };
    }
    let W = cw ?? 0;
    let H = ch ?? 0;
    if (keep) {
      if (W && !H) H = W / ar;
      else if (H && !W) W = H * ar;
      else if (W && H) H = W / ar;
    }
    if (!W || !H) return null;
    W = even(W);
    H = even(H);
    if (keep || fit === "stretch") return { w: W, h: H, vf: `scale=${W}:${H}:flags=lanczos,setsar=1` };
    if (fit === "pad")
      return {
        w: W,
        h: H,
        vf: `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`,
      };
    return {
      w: W,
      h: H,
      vf: `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`,
    };
  };
  const p = plan();
  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      <div className="panel flex flex-wrap items-end gap-4">
        <div>
          <span className="label">{t.sizeBy}</span>
          <Segmented
            label={t.sizeBy}
            value={mode}
            onChange={setMode}
            options={[
              { value: "preset", label: t.preset },
              { value: "percent", label: t.percent },
              { value: "custom", label: t.custom },
            ]}
          />
        </div>
        {mode === "preset" && <ChipGroup label={t.resolution} value={h} onChange={setH} className="w-full" options={["2160", "1440", "1080", "720", "540", "480", "360", "240"].map((x) => ({ value: x, label: x === "2160" ? "4K" : `${x}p` }))} />}
        {mode === "percent" && (
          <div className="min-w-56 flex-1">
            <Slider label={t.scale} value={pct} onChange={setPct} min={10} max={200} step={5} showValue formatValue={(x) => `${x}%`} thumbLabel={t.scale} />
          </div>
        )}
        {mode === "custom" && (
          <>
            <div className="w-32">
              <NumberField label={t.width} value={cw} onChange={setCw} min={16} max={7680} allowEmpty suffix="px" />
            </div>
            <div className="w-32">
              <NumberField label={t.height} value={keep ? (p?.h ?? ch) : ch} onChange={setCh} min={16} max={4320} allowEmpty suffix="px" disabled={keep} />
            </div>
            <Check label={t.keepAspect} v={keep} set={setKeep} />
            {!keep && (
              <Select
                label={t.fit}
                value={fit}
                onChange={(x) => setFit(x as Fit)}
                containerClassName="w-48"
                options={[
                  { value: "pad", label: t.fitPad },
                  { value: "crop", label: t.fitCrop },
                  { value: "stretch", label: t.fitStretch },
                ]}
              />
            )}
          </>
        )}
        {p && m && (
          <p className="w-full text-sm text-text-secondary tabular-nums" dir="auto" aria-live="polite">
            {fmt(t.newSize, {
              from: `${m.width}×${m.height}`,
              to: `${p.w}×${p.h}`,
            })}
          </p>
        )}
        <MoreOptions c={c} className="w-full">
          <Select
            label={t.outFormat}
            value={fmtOut}
            onChange={setFmtOut}
            containerClassName="w-32"
            options={[
              { value: "mp4", label: "MP4" },
              { value: "webm", label: "WebM" },
            ]}
          />
        </MoreOptions>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.resize}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          const q = plan();
          if (!q) return t.needSize;
          return {
            args: ["-i", "@input", "-vf", q.vf, ...encodeArgs(fmtOut, 21)],
            ext: fmtOut,
            mime: mimeOf(fmtOut),
            suffix: `-${q.w}x${q.h}`,
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
