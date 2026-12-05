"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, FileResult, MoreOptions, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { ProgressBar } from "./_media/ui";
import { IMG_EXT, VideoSource, canvasOf, frameVideo, seek, toBlob, useVideoFile } from "./_media/video";

export default function VideoThumbnails({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [cols, setCols] = useState("4");
  const [rows, setRows] = useState("4");
  const [width, setWidth] = useState("1600");
  const [gap, setGap] = useState(8);
  const [bg, setBg] = useState("#111111");
  const [stamps, setStamps] = useState(true);
  const [header, setHeader] = useState(true);
  const [type, setType] = useState("image/jpeg");
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [out, setOut] = useState<{ blob: Blob; url: string; w: number; h: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  useEffect(() => setOut(null), [v.file]);
  // Build the sheet as soon as the video is ready, so the result shows without a click.
  useEffect(() => {
    if (v.meta) void make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.meta]);

  async function make() {
    if (!v.url || !v.meta || !v.file) return;
    setBusy(true);
    setErr(null);
    try {
      const el = await frameVideo(v.url);
      const C = +cols;
      const R = +rows;
      const n = C * R;
      const W = +width;
      const tw = (W - gap * (C + 1)) / C;
      const th = (tw * el.videoHeight) / el.videoWidth;
      const head = header ? Math.round(Math.max(56, W * 0.045)) : 0;
      const cv = canvasOf(W, head + gap * (R + 1) + th * R);
      const x = cv.getContext("2d")!;
      x.fillStyle = bg;
      x.fillRect(0, 0, cv.width, cv.height);
      const light = parseInt(bg.slice(1, 3), 16) + parseInt(bg.slice(3, 5), 16) + parseInt(bg.slice(5, 7), 16) > 384;
      x.fillStyle = light ? "#111" : "#f5f5f5";
      if (header) {
        const fs = Math.round(head * 0.3);
        x.font = `600 ${fs}px system-ui, sans-serif`;
        x.textBaseline = "middle";
        x.fillText(v.file.name, gap + 4, head * 0.32, W - gap * 2);
        x.font = `${Math.round(fs * 0.8)}px system-ui, sans-serif`;
        x.globalAlpha = 0.75;
        x.fillText(`${fmtTime(v.meta.duration, 0)}  ·  ${el.videoWidth}×${el.videoHeight}  ·  ${formatBytes(v.file.size)}`, gap + 4, head * 0.72, W - gap * 2);
        x.globalAlpha = 1;
      }
      for (let i = 0; i < n; i++) {
        const at = (v.meta.duration * (i + 0.5)) / n;
        await seek(el, at);
        const cx = gap + (i % C) * (tw + gap);
        const cy = head + gap + Math.floor(i / C) * (th + gap);
        x.drawImage(el, cx, cy, tw, th);
        if (stamps) {
          const fs = Math.max(11, Math.round(tw * 0.07));
          x.font = `600 ${fs}px ui-monospace, monospace`;
          const label = fmtTime(at, 0);
          const lw = x.measureText(label).width + fs * 0.6;
          x.fillStyle = "rgba(0,0,0,.6)";
          x.fillRect(cx + tw - lw - 4, cy + th - fs * 1.5 - 4, lw, fs * 1.5);
          x.fillStyle = "#fff";
          x.textBaseline = "middle";
          x.fillText(label, cx + tw - lw - 4 + fs * 0.3, cy + th - fs * 0.75 - 4);
        }
        setProg((i + 1) / n);
      }
      el.removeAttribute("src");
      el.load();
      const blob = await toBlob(cv, type, 0.9);
      setOut({ blob, url: URL.createObjectURL(blob), w: cv.width, h: cv.height });
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  const grid = (n: number) => Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
  return (
    <div className="space-y-4">
      <VideoSource v={v} t={t} c={c} />
      {v.meta && (
        <div className="panel flex flex-wrap items-end gap-4">
          <Select label={t.columns} value={cols} onChange={setCols} containerClassName="w-28" options={grid(10)} />
          <Select label={t.rows} value={rows} onChange={setRows} containerClassName="w-28" options={grid(12)} />
          <Check label={t.timestamps} v={stamps} set={setStamps} />
          <MoreOptions c={c} className="w-full">
          <div className="min-w-44 flex-1">
            <Slider label={t.gap} value={gap} onChange={setGap} min={0} max={40} showValue formatValue={(x) => `${x}px`} thumbLabel={t.gap} />
          </div>
          <label className="label">
            {t.background}
            <input type="color" className="color-input mt-1.5 block" value={bg} onChange={(e) => setBg(e.target.value)} aria-label={t.background} />
          </label>
          <Select
            label={t.imageFormat}
            value={type}
            onChange={setType}
            containerClassName="w-28"
            options={[
              { value: "image/jpeg", label: "JPG" },
              { value: "image/png", label: "PNG" },
              { value: "image/webp", label: "WebP" },
            ]}
          />
          <Select label={t.sheetWidth} value={width} onChange={setWidth} containerClassName="w-36" options={["800", "1200", "1600", "2400", "3200"].map((x) => ({ value: x, label: `${x}px` }))} />
          <Check label={t.header} v={header} set={setHeader} />
          </MoreOptions>
          <div className="w-full">
            <Button variant="primary" isLoading={busy} onClick={make}>
              {fmt(t.make, { n: +cols * +rows })}
            </Button>
          </div>
          {busy && (
            <div className="w-full">
              <ProgressBar value={prog} />
            </div>
          )}
          <ErrorText msg={err} />
        </div>
      )}
      {out && (
        <div className="space-y-3">
          <img src={out.url} alt={t.result} className="block h-auto w-full rounded-xl border border-border" />
          <FileResult
            c={c}
            blob={out.blob}
            filename={`${baseName(v.file!.name)}-thumbnails.${IMG_EXT[type]}`}
            extra={
              <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                {out.w}×{out.h}
              </span>
            }
          />
        </div>
      )}
    </div>
  );
}
