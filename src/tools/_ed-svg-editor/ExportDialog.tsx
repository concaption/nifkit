"use client";
// The export dialog: format, area (page or selection), SVG cleaning options, raster scale / custom width /
// background / quality, PDF resolution, plus copy as SVG code, data URI or JSX.
import { useEffect, useMemo, useState } from "react";
import { Copy, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, baseName, copyText, download, fmt, formatBytes } from "../kit";
import { areaSize, canvasBlob, clampSize, exportMarkup, makePdf, renderCanvas, type Area } from "./export";
import { dataUri, toJsx } from "./svgdoc";
import type { Editor } from "./store";
import { ColorField, Modal, Num } from "./ui";

type Fmt = "svg" | "png" | "jpg" | "webp" | "pdf";
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export function ExportDialog({ ed, t, c, onClose, initial = "svg" }: { ed: Editor; t: Record<string, string>; c: Record<string, string>; onClose: () => void; initial?: Fmt }) {
  const [format, setFormat] = useState<Fmt>(initial);
  const [area, setArea] = useState<Area>(ed.sel.length ? "selection" : "page");
  const [minify, setMinify] = useState(false);
  const [precision, setPrecision] = useState(3);
  const [stripEd, setStripEd] = useState(true);
  const [scaleKey, setScaleKey] = useState<"1" | "2" | "4" | "custom">("2");
  const [customW, setCustomW] = useState<number>(0);
  const [transparent, setTransparent] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [quality, setQuality] = useState(92);
  const [name, setName] = useState(baseName(ed.name) || "drawing");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  const size = areaSize(ed, area);
  useEffect(() => setCustomW(Math.round(size.w * 2)), [size.w]);
  const scale = scaleKey === "custom" ? (customW > 0 ? customW / size.w : 1) : Number(scaleKey);
  const px = clampSize(size.w * scale, size.h * scale);
  const opts = useMemo(() => ({ pretty: !minify, minify, precision: minify ? Math.min(precision, 2) : precision, stripEditor: stripEd || minify }), [minify, precision, stripEd]);
  const markup = useMemo(() => {
    try {
      return exportMarkup(ed, area, opts);
    } catch {
      return "";
    }
  }, [ed, area, opts]);

  const flash = (s: string) => {
    setDone(s);
    setTimeout(() => setDone(""), 1800);
  };

  async function run() {
    setErr("");
    setBusy(true);
    try {
      const clean = exportMarkup(ed, area, { precision: 4, stripEditor: true });
      if (format === "svg") {
        download(markup, `${name}.svg`, "image/svg+xml;charset=utf-8");
        if (area === "page") {
          ed.dirty = false;
          ed.emit();
        }
      } else if (format === "pdf") {
        download(await makePdf(clean, size.w, size.h, Math.max(1, scale)), `${name}.pdf`);
      } else {
        const solid = format === "jpg" || !transparent;
        const cv = await renderCanvas(clean, px.w, px.h, solid ? bg : null);
        download(await canvasBlob(cv, MIME[format], format === "png" ? undefined : quality / 100), `${name}.${format}`);
      }
      flash(c.download);
    } catch (e) {
      setErr(fmt(t.exportFailed, { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  }

  const raster = format === "png" || format === "jpg" || format === "webp";
  return (
    <Modal
      title={t.export}
      closeLabel={t.close}
      onClose={onClose}
      wide
      footer={
        <>
          <span className="me-auto text-[12px] text-text-tertiary" aria-live="polite">
            {done || (format === "svg" ? formatBytes(new Blob([markup]).size) : raster || format === "pdf" ? `${px.w} x ${px.h} px` : "")}
          </span>
          <Button variant="secondary" size="sm" onClick={async () => (await copyText(markup), flash(c.copied))}>
            <Copy size={15} aria-hidden="true" className="me-1.5" />
            {t.copySvg}
          </Button>
          <Button variant="primary" size="sm" isLoading={busy} onClick={run}>
            <Download size={15} aria-hidden="true" className="me-1.5" />
            {c.download}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0">
            <span className="label">{t.format}</span>
            <div className="max-w-full overflow-x-auto">
              <Segmented label={t.format} value={format} onChange={setFormat} options={[{ value: "svg", label: "SVG" }, { value: "png", label: "PNG" }, { value: "jpg", label: "JPG" }, { value: "webp", label: "WebP" }, { value: "pdf", label: "PDF" }]} />
            </div>
          </div>
          <div className="min-w-0">
            <span className="label">{t.area}</span>
            <Segmented label={t.area} value={area} onChange={setArea} options={[{ value: "page", label: t.areaPage }, ...(ed.sel.length ? [{ value: "selection" as Area, label: t.areaSelection }] : [])]} />
          </div>
        </div>
        <label className="block">
          <span className="label">{t.fileName}</span>
          <div className="flex items-center gap-2">
            <input className="field" dir="auto" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
            <span className="text-sm text-text-tertiary" dir="ltr">
              .{format}
            </span>
          </div>
        </label>

        {format === "svg" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Check label={t.minify} v={minify} set={setMinify} />
              <Check label={t.stripEditor} v={stripEd || minify} set={setStripEd} disabled={minify} />
            </div>
            <Slider label={t.precision} value={precision} min={0} max={6} onChange={setPrecision} formatValue={(v) => fmt(t.decimals, { n: v })} />
            <pre className="max-h-40 overflow-auto rounded-xl border border-border bg-surface-section p-3 text-[11px] leading-relaxed text-text-secondary" dir="ltr">
              {markup.slice(0, 4000)}
              {markup.length > 4000 ? "\n..." : ""}
            </pre>
          </div>
        )}

        {(raster || format === "pdf") && (
          <div className="space-y-3">
            <div>
              <span className="label">{format === "pdf" ? t.pdfResolution : t.scale}</span>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented label={t.scale} value={scaleKey} onChange={setScaleKey} options={[{ value: "1", label: "1x" }, { value: "2", label: "2x" }, { value: "4", label: "4x" }, ...(raster ? [{ value: "custom" as const, label: t.custom }] : [])]} />
                {scaleKey === "custom" && raster && <Num label={t.widthPx} value={customW} min={1} max={16384} digits={0} onChange={(v) => setCustomW(Math.round(v))} className="w-36" />}
              </div>
              {px.clamped && <p className="mt-1 text-[12px] text-semantic-warning">{t.sizeClamped}</p>}
            </div>
            {raster && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {format !== "jpg" && <Check label={t.transparent} v={transparent} set={setTransparent} />}
                {(format === "jpg" || !transparent) && (
                  <div className="w-48">
                    <ColorField label={t.background} pickLabel={t.pickScreen} value={bg} onChange={setBg} />
                  </div>
                )}
              </div>
            )}
            {(format === "jpg" || format === "webp") && <Slider label={t.quality} value={quality} min={40} max={100} onChange={setQuality} formatValue={(v) => `${v}%`} />}
            {format === "pdf" && <p className="text-[12px] text-text-tertiary">{t.pdfNote}</p>}
          </div>
        )}

        <div className="border-t border-border pt-3">
          <span className="label">{t.copyAs}</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={async () => (await copyText(dataUri(exportMarkup(ed, area, { precision: 3, minify: true }))), flash(c.copied))}>
              {t.copyDataUri}
            </Button>
            <Button size="sm" variant="secondary" onClick={async () => (await copyText(dataUri(exportMarkup(ed, area, { precision: 3, minify: true }), true)), flash(c.copied))}>
              {t.copyBase64}
            </Button>
            <Button size="sm" variant="secondary" onClick={async () => (await copyText(toJsx(exportMarkup(ed, area, { precision: 3, stripEditor: true }), jsxName(name))), flash(c.copied))}>
              {t.copyJsx}
            </Button>
          </div>
        </div>
        <ErrorText msg={err} />
      </div>
    </Modal>
  );
}

export const jsxName = (s: string) => {
  const n = s.replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : "")).replace(/^[^A-Za-z]+/, "");
  return n ? n[0].toUpperCase() + n.slice(1) : "Graphic";
};
