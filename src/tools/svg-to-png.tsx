"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, DownloadButton, ErrorText, FileDrop, PaneHeader, Presets, download, formatBytes, fmt, usePresets, type ToolProps } from "./kit";
import { CHECKER, ColorField, canvasBlob, svgToCanvas, useObjectUrl } from "./_design/ui";
import { SAMPLE_SVG, parseSvg, previewable, svgSize } from "./_design/b-svg";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export default function SvgToPng({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE_SVG);
  const [name, setName] = useState("image");
  const [w, setW] = useState(512);
  const [h, setH] = useState(512);
  const [lock, setLock] = useState(true);
  const [type, setType] = useState("image/png");
  const [q, setQ] = useState(92);
  const [useBg, setUseBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const prev = useMemo(() => previewable(src), [src]);
  const ratio = useMemo(() => {
    const p = parseSvg(src);
    if (!p) return 1;
    const s = svgSize(p.svg);
    return s.w / s.h || 1;
  }, [src]);
  const url = useObjectUrl(out);

  useEffect(() => {
    if (lock) setH(Math.max(1, Math.round(w / ratio)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratio]);
  const presets = usePresets(
    [
      { id: "favicon", label: t.pFavicon, hint: t.pFaviconHint, values: { w: 32, type: "image/png" } },
      { id: "app-icon", label: t.pAppIcon, hint: t.pAppIconHint, values: { w: 512, type: "image/png" } },
      { id: "social", label: t.pSocial, hint: t.pSocialHint, values: { w: 1200, type: "image/jpeg", q: 90 } },
      { id: "retina", label: t.pRetina, hint: t.pRetinaHint, values: { extra: true, type: "image/png" } },
    ],
    {
      // Width keeps the SVG's aspect ratio when the lock is on, like the size buttons.
      w: [w, (n: number) => { setW(n); if (lock) setH(Math.max(1, Math.round(n / ratio))); }],
      type: [type, setType],
      q: [q, setQ],
      extra: [extra, setExtra],
    },
  );
  const big = w * h > 16_777_216;
  const seq = useRef(0);

  const opaque = type === "image/jpeg" || useBg;
  const render = async (scale = 1) => {
    if (!prev) throw new Error(t.invalid);
    const W = Math.round(w * scale), H = Math.round(h * scale);
    if (W * H > 268_000_000 || W > 16384 || H > 16384) throw new Error(t.tooBig);
    const cv = await svgToCanvas(prev, W, H, opaque ? (useBg ? bg : "#ffffff") : undefined);
    return canvasBlob(cv, type, q / 100);
  };
  const convert = async () => {
    const id = ++seq.current;
    setBusy(true);
    setErr(null);
    try {
      const b = await render();
      if (id === seq.current) setOut(b);
    } catch (e) {
      if (id === seq.current) setErr(e instanceof Error && e.message !== "load" ? e.message : t.renderFail);
    } finally {
      if (id === seq.current) setBusy(false);
    }
  };
  // Live render for normal sizes; very large sizes wait for the Convert button.
  useEffect(() => {
    setOut(null);
    seq.current++;
    if (!prev || big) return setBusy(false);
    const id = setTimeout(convert, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prev, w, h, type, q, useBg, bg]);
  const zipAll = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const s of [1, 2, 3]) zip.file(`${name}${s > 1 ? `@${s}x` : ""}.${EXT[type]}`, await render(s));
      const blob = await zip.generateAsync({ type: "blob" });
      download(blob, `${name}-${EXT[type]}.zip`);
    } catch (e) {
      setErr(e instanceof Error && e.message !== "load" ? e.message : t.renderFail);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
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
        <NumberField className="w-40" label={t.width} value={w} min={1} max={16384} suffix="px" onChange={(v) => { const n = v ?? 1; setW(n); if (lock) setH(Math.max(1, Math.round(n / ratio))); }} />
        <NumberField className="w-40" label={t.height} value={h} min={1} max={16384} suffix="px" onChange={(v) => { const n = v ?? 1; setH(n); if (lock) setW(Math.max(1, Math.round(n * ratio))); }} />
        <Check label={t.lock} v={lock} set={setLock} />
        <div className="flex flex-wrap gap-1.5">
          {[64, 128, 256, 512, 1024, 2048].map((s) => (
            <Button key={s} type="button" size="sm" variant={w === s ? "primary" : "secondary"} onClick={() => { setW(s); setH(lock ? Math.max(1, Math.round(s / ratio)) : h); }}>
              {s}
            </Button>
          ))}
        </div>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Select label={t.format} value={type} onChange={setType} containerClassName="w-36" options={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPG" }, { value: "image/webp", label: "WebP" }]} />
        {type !== "image/png" && (
          <div className="min-w-48 flex-1">
            <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
          </div>
        )}
        <Check label={t.fillBg} v={useBg} set={setUseBg} />
        {useBg && <ColorField className="w-56" label={t.bgColor} value={bg} onChange={setBg} />}
        <Check label={t.retina} v={extra} set={setExtra} />
      </div>
      <div className="flex flex-wrap gap-2">
        {big && !out && (
          <Button type="button" onClick={convert} isLoading={busy} disabled={!prev}>
            {t.convert}
          </Button>
        )}
        {extra && (
          <Button type="button" variant="secondary" onClick={zipAll} disabled={!prev || busy}>
            {t.zip}
          </Button>
        )}
        {(out || !big) && <DownloadButton size="md" variant="primary" disabled={!out} data={out} filename={`${name}.${EXT[type]}`} c={c} label={out ? fmt(t.downloadAs, { f: EXT[type].toUpperCase(), size: formatBytes(out.size) }) : undefined} />}
      </div>
      <ErrorText msg={err ?? (src.trim() && !prev ? t.invalid : null)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.source} htmlFor="s2p-src">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="s2p-src" className="code-field min-h-72" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.result} />
          <div className="flex min-h-72 items-center justify-center overflow-auto rounded-2xl border border-border p-4" style={CHECKER}>
            {url ? <img src={url} alt={t.result} className="max-h-64 max-w-full object-contain" /> : <span className="rounded-lg bg-surface-card px-3 py-1.5 text-sm text-text-tertiary">{big ? fmt(t.hint, { w, h }) : busy ? c.processing : "-"}</span>}
          </div>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.limit}</p>
    </div>
  );
}
