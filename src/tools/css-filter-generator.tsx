"use client";
import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, ErrorText, FileDrop, MoreOptions, Panel, Segmented, baseName, download, type ToolProps } from "./kit";
import { CodeOut, ColorField, Sl } from "./_design-2/ui";

type F = {
  blur: number;
  brightness: number;
  contrast: number;
  grayscale: number;
  hue: number;
  invert: number;
  opacity: number;
  saturate: number;
  sepia: number;
  shadow: boolean;
  sx: number;
  sy: number;
  sb: number;
  sc: string;
};
const DEF: F = { blur: 0, brightness: 100, contrast: 100, grayscale: 0, hue: 0, invert: 0, opacity: 100, saturate: 100, sepia: 0, shadow: false, sx: 4, sy: 6, sb: 10, sc: "#00000080" };

const PRESETS: Record<string, Partial<F>> = {
  vintage: { sepia: 50, contrast: 110, brightness: 105, saturate: 85 },
  noir: { grayscale: 100, contrast: 130, brightness: 95 },
  warm: { sepia: 25, saturate: 130, hue: -10 },
  cool: { saturate: 110, hue: 190, sepia: 0, brightness: 102 },
  vivid: { saturate: 170, contrast: 115 },
  faded: { contrast: 80, brightness: 115, saturate: 70 },
  dreamy: { blur: 1.5, brightness: 110, saturate: 120 },
  negative: { invert: 100 },
};

/** CSS filter function list for the settings (defaults left out). */
function filterValue(f: F) {
  const p: string[] = [];
  if (f.blur) p.push(`blur(${f.blur}px)`);
  if (f.brightness !== 100) p.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) p.push(`contrast(${f.contrast}%)`);
  if (f.grayscale) p.push(`grayscale(${f.grayscale}%)`);
  if (f.hue) p.push(`hue-rotate(${f.hue}deg)`);
  if (f.invert) p.push(`invert(${f.invert}%)`);
  if (f.opacity !== 100) p.push(`opacity(${f.opacity}%)`);
  if (f.saturate !== 100) p.push(`saturate(${f.saturate}%)`);
  if (f.sepia) p.push(`sepia(${f.sepia}%)`);
  if (f.shadow) p.push(`drop-shadow(${f.sx}px ${f.sy}px ${f.sb}px ${f.sc})`);
  return p.join(" ") || "none";
}

/** A generated landscape so the tool works before the user picks a photo. */
const SAMPLE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#fde68a"/></linearGradient></defs><rect width="800" height="500" fill="url(#s)"/><circle cx="600" cy="140" r="60" fill="#fb923c"/><path d="M0 330 L170 190 L310 320 L450 170 L640 330 L800 230 L800 500 L0 500Z" fill="#16a34a"/><path d="M0 400 Q200 340 400 400 T800 390 L800 500 L0 500Z" fill="#15803d"/><rect x="120" y="360" width="90" height="70" fill="#dc2626"/><path d="M110 362 L165 320 L220 362Z" fill="#7f1d1d"/></svg>`,
  );

export default function CssFilterGenerator({ t, c }: ToolProps) {
  const [f, setF] = useState<F>(DEF);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState(SAMPLE);
  const [view, setView] = useState<"after" | "before" | "split">("after");
  const [backdrop, setBackdrop] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!file) return setUrl(SAMPLE);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const value = filterValue(f);
  const set = (p: Partial<F>) => setF((o) => ({ ...o, ...p }));
  const prop = backdrop ? "backdrop-filter" : "filter";
  const css = useMemo(() => (backdrop ? `-webkit-backdrop-filter: ${value};\nbackdrop-filter: ${value};` : `filter: ${value};`), [backdrop, value]);
  const tw = value === "none" ? "" : `[${prop}:${value.replace(/\s+/g, "_")}]`;

  async function save() {
    setErr("");
    setBusy(true);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const pad = f.shadow ? Math.ceil(Math.abs(f.sx) + Math.abs(f.sy) + f.sb * 2) : Math.ceil(f.blur * 2);
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth + pad * 2;
      cv.height = img.naturalHeight + pad * 2;
      const ctx = cv.getContext("2d")!;
      if (!("filter" in ctx)) throw new Error(t.noCanvasFilter);
      ctx.filter = value;
      ctx.drawImage(img, pad, pad);
      const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
      if (!blob) throw new Error(c.error);
      download(blob, `${file ? baseName(file.name) : "sample"}-filtered.png`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const img = (style: React.CSSProperties) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={t.previewAlt} className="max-h-[420px] w-auto max-w-full select-none object-contain" style={style} draggable={false} />
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-4">
        <div className="flex min-h-72 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-6">
          {view === "split" ? (
            <div className="grid w-full grid-cols-2 gap-2">
              <figure className="flex flex-col items-center gap-1">
                {img({})}
                <figcaption className="text-xs text-text-tertiary">{t.before}</figcaption>
              </figure>
              <figure className="flex flex-col items-center gap-1">
                {img({ filter: value })}
                <figcaption className="text-xs text-text-tertiary">{t.after}</figcaption>
              </figure>
            </div>
          ) : (
            img(view === "after" ? { filter: value } : {})
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t.view}
            value={view}
            onChange={setView}
            options={[
              { value: "after", label: t.after },
              { value: "before", label: t.before },
              { value: "split", label: t.split },
            ]}
          />
          <Button size="sm" variant="secondary" onClick={save} isLoading={busy}>
            {t.savePng}
          </Button>
        </div>
        <ErrorText msg={err} />
        <FileDrop accept="image/*" onFiles={(fs) => setFile(fs[0])} c={c} compact hint={t.dropHint} />
        <div className="flex flex-wrap gap-2">
          {Object.keys(PRESETS).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setF({ ...DEF, ...PRESETS[k] })}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-card px-2 py-1.5 text-[13px] font-medium text-text-primary shadow-xs hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-6 w-8 rounded-sm object-cover" style={{ filter: filterValue({ ...DEF, ...PRESETS[k] }) }} />
              {t[k] ?? k}
            </button>
          ))}
        </div>
        <CodeOut code={css} c={c} label="CSS" />
        {tw && <CodeOut code={tw} c={c} label={t.tailwind} />}
      </div>
      <Panel className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.adjust}</h3>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setF(DEF)}>
            <RotateCcw size={14} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        <Sl label={t.blur} v={f.blur} set={(blur) => set({ blur })} min={0} max={20} step={0.5} unit="px" />
        <Sl label={t.brightness} v={f.brightness} set={(brightness) => set({ brightness })} min={0} max={300} unit="%" />
        <Sl label={t.contrast} v={f.contrast} set={(contrast) => set({ contrast })} min={0} max={300} unit="%" />
        <Sl label={t.grayscale} v={f.grayscale} set={(grayscale) => set({ grayscale })} min={0} max={100} unit="%" />
        <Sl label={t.hue} v={f.hue} set={(hue) => set({ hue })} min={-180} max={180} unit="°" />
        <Sl label={t.invert} v={f.invert} set={(invert) => set({ invert })} min={0} max={100} unit="%" />
        <Sl label={t.opacity} v={f.opacity} set={(opacity) => set({ opacity })} min={0} max={100} unit="%" />
        <Sl label={t.saturate} v={f.saturate} set={(saturate) => set({ saturate })} min={0} max={300} unit="%" />
        <Sl label={t.sepia} v={f.sepia} set={(sepia) => set({ sepia })} min={0} max={100} unit="%" />
        <Check label={t.dropShadow} v={f.shadow} set={(shadow) => set({ shadow })} />
        {f.shadow && (
          <div className="space-y-4 border-s-2 border-border ps-3">
            <Sl label={t.offsetX} v={f.sx} set={(sx) => set({ sx })} min={-50} max={50} unit="px" />
            <Sl label={t.offsetY} v={f.sy} set={(sy) => set({ sy })} min={-50} max={50} unit="px" />
            <Sl label={t.shadowBlur} v={f.sb} set={(sb) => set({ sb })} min={0} max={60} unit="px" />
            <ColorField label={t.shadowColor} value={f.sc} onChange={(sc) => set({ sc })} />
          </div>
        )}
        <MoreOptions c={c}>
          <Check label={t.backdrop} v={backdrop} set={setBackdrop} />
          <p className="text-xs text-text-tertiary">{t.backdropHint}</p>
        </MoreOptions>
      </Panel>
    </div>
  );
}
