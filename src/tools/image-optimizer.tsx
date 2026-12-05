"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Output, Stat, Stats, baseName, download, formatBytes, type ToolProps } from "./kit";
import { drawFit, encode, zipBlobs } from "./_image/img";
import { ImageSlot, useSingleImage } from "./_image/ui";

const WIDTHS = [320, 480, 640, 960, 1280, 1600, 1920, 2560, 3840];
type Out = { w: number; h: number; type: string; blob: Blob; name: string };

export default function ImageOptimizer({ t, c }: ToolProps) {
  const img = useSingleImage();
  const [q, setQ] = useState(80);
  const [widths, setWidths] = useState<number[]>([640, 1280, 1920]);
  const [avif, setAvif] = useState(false);
  const [jpg, setJpg] = useState(true);
  const [alt, setAlt] = useState("");
  const [outs, setOuts] = useState<Out[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [avifOk, setAvifOk] = useState(true);

  const W = img.loaded?.w ?? 0,
    H = img.loaded?.h ?? 0;
  // Never upscale: widths above the original collapse to the original width.
  const sizes = Array.from(new Set(widths.map((w) => Math.min(w, W)))).filter((w) => w > 0).sort((a, b) => a - b);
  const base = img.loaded ? baseName(img.loaded.file.name).replace(/[^\w.-]+/g, "-") : "image";

  const run = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    const out: Out[] = [];
    let avifWorks = true;
    try {
      const types = ["image/webp", ...(avif ? ["image/avif"] : []), ...(jpg ? ["image/jpeg"] : [])];
      for (const w of sizes) {
        const h = Math.round((w * H) / W);
        const cv = drawFit(img.loaded.img, W, H, w, h);
        for (const type of types) {
          try {
            const blob = await encode(cv, type, q / 100);
            out.push({ w, h, type, blob, name: `${base}-${w}.${type.split("/")[1].replace("jpeg", "jpg")}` });
          } catch {
            if (type === "image/avif") avifWorks = false;
            else throw new Error("encode");
          }
        }
        await new Promise((r) => setTimeout(r, 0));
      }
      setOuts(out);
      setAvifOk(avifWorks);
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  };

  // One click: optimise as soon as an image arrives.
  useEffect(() => {
    if (img.loaded) run();
    else setOuts([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded]);

  const of = (type: string) => outs.filter((o) => o.type === type);
  const srcset = (type: string) => of(type).map((o) => `${o.name} ${o.w}w`).join(",\n          ");
  const largest = of("image/webp").at(-1);
  const fallback = of("image/jpeg").at(-1) ?? largest;
  const sizesAttr = `(max-width: ${largest?.w ?? 1280}px) 100vw, ${largest?.w ?? 1280}px`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const html = outs.length
    ? [
        "<picture>",
        ...(of("image/avif").length ? [`  <source type="image/avif"\n    srcset="${srcset("image/avif")}"\n    sizes="${sizesAttr}">`] : []),
        `  <source type="image/webp"\n    srcset="${srcset("image/webp")}"\n    sizes="${sizesAttr}">`,
        `  <img src="${fallback?.name}"${of("image/jpeg").length ? `\n    srcset="${srcset("image/jpeg")}"\n    sizes="${sizesAttr}"` : ""}\n    width="${largest?.w}" height="${largest?.h}"\n    alt="${esc(alt)}" loading="lazy" decoding="async">`,
        "</picture>",
      ].join("\n")
    : "";
  const bestWebp = largest?.blob.size ?? 0;
  const saved = img.loaded && bestWebp ? Math.round((1 - bestWebp / img.loaded.file.size) * 100) : 0;

  return (
    <div className="space-y-4">
      <ImageSlot c={c} t={t} {...img} />
      {img.loaded && (
        <>
          <Controls>
            <div className="min-w-52 flex-1">
              <Slider label={t.quality} thumbLabel={t.quality} value={q} onChange={setQ} min={30} max={100} formatValue={(v) => `${v}%`} />
            </div>
            <Check label={t.addAvif} v={avif} set={setAvif} />
            <Check label={t.addJpg} v={jpg} set={setJpg} />
            <div className="w-full">
              <span className="label">{t.widths}</span>
              <div className="flex flex-wrap gap-x-3">
                {WIDTHS.map((w) => (
                  <Check key={w} label={`${w}px`} v={widths.includes(w)} disabled={w > W * 1.0001 && !widths.includes(w)} set={(b) => setWidths(b ? [...widths, w] : widths.filter((x) => x !== w))} />
                ))}
              </div>
              <p className="mt-1 text-xs text-text-tertiary">{t.widthsHint}</p>
            </div>
            <Button variant={outs.length ? "secondary" : "primary"} isLoading={busy} onClick={run}>
              {t.optimize}
            </Button>
          </Controls>
          <ErrorText msg={err} />
          {avif && !avifOk && <p className="text-xs text-semantic-warning">{t.noAvif}</p>}
          {outs.length > 0 && (
            <>
              <Stats>
                <Stat label={t.original} value={formatBytes(img.loaded.file.size)} hint={`${W}×${H}`} />
                {largest && <Stat label={t.largestWebp} value={formatBytes(largest.blob.size)} hint={`${largest.w}×${largest.h}`} />}
                <Stat label={t.saved} value={`${Math.max(0, saved)}%`} />
                <Stat label={t.files} value={outs.length} />
              </Stats>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
                {outs.map((o) => (
                  <li key={o.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[13px] text-text-primary" dir="ltr">
                        {o.name}
                      </div>
                      <div className="text-xs text-text-secondary tabular-nums">
                        {o.w}×{o.h} · {formatBytes(o.blob.size)}
                      </div>
                    </div>
                    <IconButton label={c.download} variant="secondary" size="sm" onClick={() => download(o.blob, o.name)}>
                      <Download aria-hidden="true" />
                    </IconButton>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <Button variant="primary" className="gap-1.5" onClick={async () => download(await zipBlobs(outs.map((o) => ({ name: o.name, blob: o.blob }))), `${base}-optimized.zip`)}>
                  <Download size={16} aria-hidden="true" />
                  {t.downloadZip}
                </Button>
              </div>
              <div className="w-full sm:w-96">
                <Input label={t.alt} value={alt} onChange={(e) => setAlt(e.target.value)} dir="auto" />
              </div>
              <Output value={html} c={c} label={t.html} rows={10} filename={`${base}.html`} />
            </>
          )}
        </>
      )}
    </div>
  );
}
