"use client";
// Editor parts for the image pack's photo tools on the design-kit inspector (2026-12-06, design-adopt):
// a fitted preview in an EditorLayout canvas, the FileDrop surface while no photo is open, effect parameters as
// ValueSlider / ChipGrid / HexField, "looks" thumbnails rendered from the user's own photo, and an Export section
// (format chips, quality, Download, Copy image). Used by EffectTool, image-filters, image-border, polaroid-frame.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Redo, RotateCcw, Undo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { currentTool, track } from "@/lib/analytics";
import { CanvasToolbar, Check, HeaderActions, HeaderButton, ChipGrid, ErrorText, FileDrop, formatBytes, HexField, InspectorSection, ToolbarButton, ToolbarDivider, useRecordFiles, ValueSlider, type Common, type UndoCtl } from "../kit";
import type { Param, Values } from "./effects";
import { IMAGE_ACCEPT, samples, type Loaded, type T } from "./ui";
import { fitSize, openImage, readPixels } from "./img";
import { sampleImage } from "./sample";
import { cn } from "@/lib/utils";

/** Measures its box and passes the largest w x h of the given ratio that fits. */
export function FitBox({ ratio, children, className }: { ratio: number; children: (box: { w: number; h: number }) => ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const w = Math.min(W, H * ratio);
      setBox({ w: Math.floor(w), h: Math.floor(w / ratio) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio]);
  return (
    <div ref={ref} className={cn("flex h-full w-full items-center justify-center", className)}>
      {box.w > 0 && children(box)}
    </div>
  );
}

/** The empty canvas: drop, browse, paste or try a sample. */
export function ImageSurface({ c, t, take, err, title, sampleSize }: { c: Common; t: T; take: (f: File[]) => void; err?: boolean; title?: string; sampleSize?: [number, number] }) {
  return (
    <div className="flex h-full w-full flex-col">
      <div className="min-h-0 flex-1">
        <FileDrop variant="surface" accept={IMAGE_ACCEPT} c={c} onFiles={take} title={title ?? t.dropTitle ?? c.dropFile} sample={samples(1, sampleSize?.[0], sampleSize?.[1])} />
      </div>
      {err && <ErrorText msg={t.badImage ?? c.error} className="mt-2 text-center" />}
    </div>
  );
}

/** The open photo: name, size, pixels, and a Change button (inspector top). */
export function ImageInfo({ c, loaded, take }: { c: Common; loaded: Loaded; take: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const record = useRecordFiles();
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium text-text-primary" title={loaded.file.name} dir="auto">
          {loaded.file.name}
        </p>
        <p className="font-mono text-xs text-text-tertiary tabular-nums" dir="ltr">
          {formatBytes(loaded.file.size)} · {loaded.w}×{loaded.h}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
        {c.change}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGE_ACCEPT}
        onChange={(e) => {
          if (e.target.files) take(record(e.target.files));
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Effect parameters on the inspector parts. `merge` keys let one drag be one undo step; `end` closes it. */
export function ParamInspector({ params, values, set, end, t }: { params: Param[]; values: Values; set: (k: string, v: number | string | boolean, merge?: string) => void; end?: () => void; t: T }) {
  return (
    <>
      {params.map((p) => {
        const label = t[p.key] ?? p.key;
        if (p.kind === "range")
          return (
            <ValueSlider
              key={p.key}
              label={label}
              value={Number(values[p.key])}
              onChange={(v) => set(p.key, v, p.key)}
              onChangeEnd={end}
              min={p.min}
              max={p.max}
              step={p.step ?? 1}
              unit={p.unit}
              defaultValue={p.def}
              origin={p.min < 0 && p.max > 0 ? 0 : undefined}
            />
          );
        if (p.kind === "color") return <HexField key={p.key} label={label} showLabel value={String(values[p.key])} onChange={(v) => set(p.key, v, p.key)} />;
        if (p.kind === "select")
          return (
            <ChipGrid
              key={p.key}
              label={label}
              showLabel
              value={String(values[p.key])}
              onChange={(v) => set(p.key, v)}
              columns={p.options.length > 4 ? 3 : undefined}
              options={p.options.map((o) => ({ value: o, label: t[`${p.key}_${o}`] ?? o }))}
            />
          );
        return <Check key={p.key} label={label} v={Boolean(values[p.key])} set={(b) => set(p.key, b)} />;
      })}
    </>
  );
}

/** Short name of a look from the strings the tool already has: "Dot size 6px · Angle 15°". */
export function lookLabel(params: Param[], look: Values, t: T) {
  const parts: string[] = [];
  for (const p of params) {
    if (!(p.key in look)) continue;
    const v = look[p.key];
    const name = t[p.key] ?? p.key;
    if (p.kind === "range") parts.push(`${name} ${v}${p.unit ?? ""}`);
    else if (p.kind === "select") parts.push(t[`${p.key}_${v}`] ?? String(v));
    else if (p.kind === "color") parts.push(`${name} ${v}`);
    else if (v) parts.push(name);
  }
  return parts.join(" · ");
}

/** ImageData to a data URL (for gallery thumbnails). */
export function dataUrlOf(d: ImageData) {
  const cv = document.createElement("canvas");
  cv.width = d.width;
  cv.height = d.height;
  cv.getContext("2d")!.putImageData(d, 0, 0);
  return cv.toDataURL("image/png");
}

let samplePixels: Promise<{ img: HTMLImageElement; w: number; h: number }> | null = null;
/**
 * Small pixels for gallery thumbnails: the open photo, or (before one is chosen) the built-in sample photo, so the
 * looks are visible from the start. Square crop from the centre, `side` px.
 */
export function useThumbSource(loaded: Loaded | null, side = 120) {
  const [sample, setSample] = useState<{ img: HTMLImageElement; w: number; h: number } | null>(null);
  useEffect(() => {
    if (loaded || sample) return;
    let live = true;
    samplePixels ??= sampleImage(0, 640, 427).then(openImage).then((img) => ({ img, w: img.naturalWidth, h: img.naturalHeight }));
    samplePixels.then((s) => live && setSample(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [loaded, sample]);
  const from = loaded ?? sample;
  return useMemo(() => {
    if (!from) return null;
    const m = Math.min(from.w, from.h);
    const cv = document.createElement("canvas");
    cv.width = side;
    cv.height = side;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(from.img, (from.w - m) / 2, (from.h - m) / 2, m, m, 0, 0, side, side);
    // `s` is the preview scale relative to the full image, so spatial params (dot size, radius) look the same.
    return { data: ctx.getImageData(0, 0, side, side), s: side / m };
  }, [from, side]);
}

/** Pixels of the open photo at preview size. */
export function usePreviewPixels(loaded: Loaded | null, side = 960) {
  return useMemo(() => {
    if (!loaded) return null;
    const p = fitSize(loaded.w, loaded.h, side);
    return { data: readPixels(loaded.img, p.w, p.h), s: p.s };
  }, [loaded, side]);
}

/** Undo, redo and reset in the canvas toolbar. */
export function EditToolbar({ c, u, onReset, label, children }: { c: Common; u: Pick<UndoCtl<unknown>, "undo" | "redo" | "canUndo" | "canRedo">; onReset: () => void; label: string; children?: ReactNode }) {
  return (
    <CanvasToolbar label={label}>
      {children}
      {children != null && <ToolbarDivider />}
      <ToolbarButton label={c.undo ?? "Undo"} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo ?? "Redo"} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.reset ?? "Reset"} onClick={onReset}>
        <RotateCcw />
      </ToolbarButton>
      <HeaderActions>
        <HeaderButton label={c.undo ?? "Undo"} disabled={!u.canUndo} onClick={u.undo}>
          <Undo />
        </HeaderButton>
        <HeaderButton label={c.redo ?? "Redo"} disabled={!u.canRedo} onClick={u.redo}>
          <Redo />
        </HeaderButton>
        <HeaderButton label={c.reset ?? "Reset"} onClick={onReset}>
          <RotateCcw />
        </HeaderButton>
      </HeaderActions>
    </CanvasToolbar>
  );
}

/**
 * Export section for photo tools: format chips (Same as original / PNG / JPG / WebP), quality for lossy formats, a
 * primary Download and Copy image. `render(type)` returns the final blob; `png()` the PNG for the clipboard.
 */
export function ImageExport({
  c,
  t,
  type,
  setType,
  quality,
  setQuality,
  keep = true,
  disabled,
  onDownload,
  png,
  note,
}: {
  c: Common;
  t: T;
  type: string;
  setType: (v: string) => void;
  quality: number;
  setQuality: (q: number) => void;
  keep?: boolean;
  disabled?: boolean;
  onDownload: () => Promise<void>;
  png?: () => Promise<Blob>;
  note?: ReactNode;
}) {
  const [busy, setBusy] = useState<"" | "dl" | "copy">("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const opts = [...(keep ? [{ value: "keep", label: t.keepFormat ?? "Original" }] : []), { value: "image/png", label: "PNG", dir: "ltr" as const }, { value: "image/jpeg", label: "JPG", dir: "ltr" as const }, { value: "image/webp", label: "WebP", dir: "ltr" as const }];
  const run = async () => {
    setErr("");
    setBusy("dl");
    try {
      await onDownload();
    } catch (e) {
      setErr(e instanceof Error && e.message === "unsupported" ? (t.unsupported ?? c.error) : c.error);
    }
    setBusy("");
  };
  const copy = async () => {
    if (!png) return;
    setErr("");
    setBusy("copy");
    try {
      // Safari wants the ClipboardItem created inside the click, with a promise for the data.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
      track("Result Copied", { tool: currentTool() });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setErr(c.copyImageFailed ?? c.error);
    }
    setBusy("");
  };
  return (
    <InspectorSection label={c.export ?? c.download}>
      <ChipGrid label={t.format ?? "Format"} value={type} onChange={setType} options={opts} columns={keep ? 2 : 3} size="compact" />
      {type !== "image/png" && <ValueSlider label={t.quality ?? "Quality"} value={quality} onChange={setQuality} min={10} max={100} unit="%" defaultValue={92} />}
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1 gap-1.5" disabled={disabled} isLoading={busy === "dl"} onClick={run}>
          <Download size={16} aria-hidden="true" />
          {c.download}
        </Button>
        {png && (
          <Button variant="secondary" disabled={disabled} isLoading={busy === "copy"} onClick={copy}>
            {copied ? c.copied : (c.copyImage ?? c.copy)}
          </Button>
        )}
      </div>
      {note}
      <ErrorText msg={err} className="mt-0" />
    </InspectorSection>
  );
}
