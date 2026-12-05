"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Wand2 } from "@/components/icons";
import { CopyButton, DownloadButton, ErrorText, FileDrop, PaneHeader, Segmented, Stat, Stats, formatBytes, fmt, type ToolProps } from "./kit";
import { CHECKER, useObjectUrl } from "./_design/ui";
import { SAMPLE_SVG, byteLen, inspectSvg, prettySvg, previewable, svgDataUri } from "./_design/b-svg";

type Bg = "checker" | "light" | "dark";

export default function SvgTools({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE_SVG);
  const [name, setName] = useState("image");
  const [bg, setBg] = useState<Bg>("checker");
  const [zoom, setZoom] = useState(100);
  const prev = useMemo(() => previewable(src), [src]);
  const info = useMemo(() => (prev ? inspectSvg(src) : null), [src, prev]);
  const blob = useMemo(() => (prev ? new Blob([prev], { type: "image/svg+xml" }) : null), [prev]);
  const url = useObjectUrl(blob);
  const bgStyle = bg === "checker" ? CHECKER : { background: bg === "light" ? "#ffffff" : "#111111" };
  const w = info ? Math.round(info.w * (zoom / 100)) : 0;
  const h = info ? Math.round(info.h * (zoom / 100)) : 0;
  const dataUri = prev ? svgDataUri(src) : "";
  const err = src.trim() && !prev ? t.invalid : null;

  return (
    <div className="space-y-4">
      <FileDrop
        compact
        accept=".svg,image/svg+xml"
        c={c}
        hint={t.dropHint}
        onFiles={async (f) => {
          setSrc(await f[0].text());
          setName(f[0].name.replace(/\.svg$/i, ""));
        }}
      />
      <div className="panel flex flex-wrap items-end gap-4">
        <div>
          <span className="label">{t.background}</span>
          <Segmented<Bg> label={t.background} value={bg} onChange={setBg} options={[{ value: "checker", label: t.checker }, { value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.zoom} value={zoom} onChange={setZoom} min={10} max={800} step={10} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" className="gap-1.5" disabled={!prev} onClick={() => setSrc(prettySvg(src))}>
            <Wand2 size={15} aria-hidden="true" />
            {t.format}
          </Button>
          <DownloadButton data={prev ? src : null} filename={`${name}.svg`} type="image/svg+xml" c={c} />
        </div>
      </div>
      {info && (
        <Stats>
          <Stat label={t.size} value={`${+info.w.toFixed(2)} x ${+info.h.toFixed(2)}`} />
          <Stat label="viewBox" value={info.viewBox ? info.viewBox.join(" ") : t.none} />
          <Stat label={t.elements} value={info.total} />
          <Stat label={t.fileSize} value={formatBytes(byteLen(src))} />
        </Stats>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.source} htmlFor="svg-src">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
            <CopyButton text={src} c={c} />
          </PaneHeader>
          <textarea id="svg-src" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
          <ErrorText msg={err} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          <div className="flex min-h-96 items-center justify-center overflow-auto rounded-2xl border border-border p-4" style={bgStyle}>
            {url && info ? <img src={url} alt={t.preview} width={w} height={h} style={{ width: w, height: h, maxWidth: "none" }} /> : <span className="text-sm text-text-tertiary">{t.empty}</span>}
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{fmt(t.rendered, { w, h })}</p>
        </div>
      </div>
      {prev && (
        <div className="panel space-y-3">
          <PaneHeader label={t.dataUri}>
            <CopyButton text={dataUri} c={c} />
          </PaneHeader>
          <code dir="ltr" className="block max-h-32 overflow-auto break-all rounded-xl bg-surface-section p-3 font-mono text-xs text-text-secondary">{dataUri}</code>
          <PaneHeader label={t.cssBg}>
            <CopyButton text={`background-image: url("${dataUri}");`} c={c} />
          </PaneHeader>
        </div>
      )}
    </div>
  );
}
