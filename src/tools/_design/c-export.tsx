"use client";
// Size picker + export buttons for SVG-based generators (group C).
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { download, type Common } from "../kit";
import { canvasBlob, svgToCanvas } from "./ui";
import { SIZE_PRESETS } from "./c-ui";

export function SizePicker({ t, w, h, setW, setH }: { t: Record<string, string>; w: number; h: number; setW: (n: number) => void; setH: (n: number) => void }) {
  const cur = SIZE_PRESETS.find((p) => p.w === w && p.h === h)?.id ?? "custom";
  return (
    <>
      <Select
        label={t.size}
        value={cur}
        onChange={(v) => {
          const p = SIZE_PRESETS.find((x) => x.id === v);
          if (p) (setW(p.w), setH(p.h));
        }}
        containerClassName="w-52"
        options={[{ value: "custom", label: t.custom }, ...SIZE_PRESETS.map((p) => ({ value: p.id, label: `${p.w} × ${p.h}${t["size_" + p.id] ? ` ${t["size_" + p.id]}` : ""}` }))]}
      />
      <NumberField label={t.width} value={w} onChange={(v) => setW(v ?? 1920)} min={16} max={8000} suffix="px" className="w-40" />
      <NumberField label={t.height} value={h} onChange={(v) => setH(v ?? 1080)} min={16} max={8000} suffix="px" className="w-40" />
    </>
  );
}

/** Exports an SVG string as SVG, PNG, JPG or WebP at its own size. */
export function ExportBar({ svg, w, h, name, c, t, jpgBg = "#ffffff" }: { svg: string; w: number; h: number; name: string; c: Common; t: Record<string, string>; jpgBg?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const raster = async (type: string, ext: string) => {
    setBusy(ext);
    setErr(null);
    try {
      const cv = await svgToCanvas(svg, w, h, type === "image/jpeg" ? jpgBg : undefined);
      download(await canvasBlob(cv, type, 0.92), `${name}-${w}x${h}.${ext}`);
    } catch {
      setErr(c.error);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" className="gap-1.5" isLoading={busy === "png"} onClick={() => raster("image/png", "png")}>
          <Download size={15} aria-hidden="true" /> PNG
        </Button>
        <Button variant="secondary" className="gap-1.5" isLoading={busy === "jpg"} onClick={() => raster("image/jpeg", "jpg")}>
          <Download size={15} aria-hidden="true" /> JPG
        </Button>
        <Button variant="secondary" className="gap-1.5" isLoading={busy === "webp"} onClick={() => raster("image/webp", "webp")}>
          <Download size={15} aria-hidden="true" /> WebP
        </Button>
        <Button variant="secondary" className="gap-1.5" onClick={() => download(svg, `${name}-${w}x${h}.svg`, "image/svg+xml")}>
          <Download size={15} aria-hidden="true" /> SVG
        </Button>
      </div>
      {t.exportNote && <p className="text-xs text-text-tertiary">{t.exportNote}</p>}
      {err && <p role="alert" className="text-sm text-semantic-error">{err}</p>}
    </div>
  );
}
