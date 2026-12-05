"use client";
import { useRef, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, fmt, type ToolProps } from "./kit";
import { AspectPicker } from "./_media/ui";
import { VideoJob, VideoSource, VideoSplit, encodeArgs, mimeOf, useVideoFile, type VideoMeta } from "./_media/video";

const RATIOS = ["9:16", "1:1", "4:5", "16:9", "4:3", "3:4", "2:3", "21:9", "custom"];
const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

type Rect = { w: number; h: number; x: number; y: number };

function rectFor(m: VideoMeta, ratio: string, zoom: number, px: number, py: number, cw: number | null, ch: number | null): Rect {
  let w: number, h: number;
  if (ratio === "custom") {
    w = Math.min(m.width, cw ?? m.width);
    h = Math.min(m.height, ch ?? m.height);
  } else {
    const [a, b] = ratio.split(":").map(Number);
    const r = a / b;
    w = Math.min(m.width, m.height * r);
    h = w / r;
    w *= zoom / 100;
    h *= zoom / 100;
  }
  w = even(w);
  h = even(h);
  return {
    w,
    h,
    x: Math.round((m.width - w) * px),
    y: Math.round((m.height - h) * py),
  };
}

export default function VideoCrop({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [ratio, setRatio] = useState("9:16");
  const [zoom, setZoom] = useState(100);
  const [px, setPx] = useState(0.5);
  const [py, setPy] = useState(0.5);
  const [cw, setCw] = useState<number | null>(720);
  const [ch, setCh] = useState<number | null>(720);
  const [outH, setOutH] = useState("keep");
  const drag = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
    W: number;
    H: number;
  } | null>(null);
  const m = v.meta;
  const r = m ? rectFor(m, ratio, zoom, px, py, cw, ch) : null;

  const overlay =
    m && r ? (
      <div className="pointer-events-none absolute inset-0" dir="ltr">
        <div
          role="slider"
          tabIndex={0}
          aria-label={t.position}
          aria-valuetext={`${r.x}, ${r.y}`}
          className="pointer-events-auto absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] outline-none focus-visible:border-brand-primary"
          style={{
            left: `${(r.x / m.width) * 100}%`,
            top: `${(r.y / m.height) * 100}%`,
            width: `${(r.w / m.width) * 100}%`,
            height: `${(r.h / m.height) * 100}%`,
          }}
          onPointerDown={(e) => {
            const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              px,
              py,
              W: box.width,
              H: box.height,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const freeX = (1 - r.w / m.width) * d.W;
            const freeY = (1 - r.h / m.height) * d.H;
            if (freeX > 0) setPx(Math.max(0, Math.min(1, d.px + (e.clientX - d.x) / freeX)));
            if (freeY > 0) setPy(Math.max(0, Math.min(1, d.py + (e.clientY - d.y) / freeY)));
          }}
          onPointerUp={() => (drag.current = null)}
          onKeyDown={(e) => {
            const s = e.shiftKey ? 0.1 : 0.02;
            const k: Record<string, [number, number]> = {
              ArrowLeft: [-s, 0],
              ArrowRight: [s, 0],
              ArrowUp: [0, -s],
              ArrowDown: [0, s],
            };
            const mv = k[e.key];
            if (!mv) return;
            e.preventDefault();
            setPx((x) => Math.max(0, Math.min(1, x + mv[0])));
            setPy((y) => Math.max(0, Math.min(1, y + mv[1])));
          }}
        >
          <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="border border-white/25" />
            ))}
          </div>
        </div>
      </div>
    ) : null;

  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} overlay={overlay} />}>
      <div className="panel flex flex-wrap items-end gap-4">
        <AspectPicker label={t.ratio} value={ratio} onChange={setRatio} options={RATIOS} customLabel={t.custom} />
        {ratio === "custom" ? (
          <>
            <div className="w-32">
              <NumberField label={t.width} value={cw} onChange={setCw} min={16} max={m?.width ?? 7680} suffix="px" />
            </div>
            <div className="w-32">
              <NumberField label={t.height} value={ch} onChange={setCh} min={16} max={m?.height ?? 4320} suffix="px" />
            </div>
          </>
        ) : (
          <div className="min-w-52 flex-1">
            <Slider label={t.zoom} value={zoom} onChange={setZoom} min={20} max={100} showValue formatValue={(x) => `${x}%`} thumbLabel={t.zoom} />
          </div>
        )}
        <p className="w-full text-xs text-text-tertiary">
          {t.dragHint} {r && <span dir="ltr" className="tabular-nums">{`${r.w}×${r.h} @ ${r.x},${r.y}`}</span>}
        </p>
        <MoreOptions c={c} className="w-full">
          <Select
            label={t.outSize}
            value={outH}
            onChange={setOutH}
            containerClassName="w-40"
            options={[
              { value: "keep", label: t.keep },
              ...["1920", "1080", "720", "480"].map((x) => ({
                value: x,
                label: fmt(t.longSide, { n: x }),
              })),
            ]}
          />
        </MoreOptions>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.crop}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          if (!r) return t.needSize;
          const f = [`crop=${r.w}:${r.h}:${r.x}:${r.y}`];
          if (outH !== "keep") {
            const L = +outH;
            f.push(r.w >= r.h ? `scale=${L}:-2:flags=lanczos` : `scale=-2:${L}:flags=lanczos`);
          }
          f.push("setsar=1");
          return {
            args: ["-i", "@input", "-vf", f.join(","), ...encodeArgs("mp4", 20)],
            ext: "mp4",
            mime: mimeOf("mp4"),
            suffix: `-${ratio === "custom" ? `${r.w}x${r.h}` : ratio.replace(":", "x")}`,
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} overlay={overlay} />
  );
}
