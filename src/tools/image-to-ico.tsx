"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, FileDrop, Segmented, baseName, download, formatBytes, type ToolProps } from "./kit";
import { CHECKER, ctx2d, encode, loadImg, newCanvas, roundRect, toCanvas } from "./_image-2/canvas";
import { ColorField } from "./_image-2/ui";
import { sampleFile } from "./_image-2/sample";

const SIZES = [16, 24, 32, 48, 64, 128, 256];

/** Build a .ico container holding one PNG per size (supported since Windows Vista and by all browsers). */
function buildIco(pngs: { size: number; data: Uint8Array }[]) {
  const head = 6 + 16 * pngs.length;
  const total = head + pngs.reduce((a, p) => a + p.data.length, 0);
  const buf = new Uint8Array(total);
  const v = new DataView(buf.buffer);
  v.setUint16(0, 0, true);
  v.setUint16(2, 1, true);
  v.setUint16(4, pngs.length, true);
  let off = head;
  pngs.forEach((p, i) => {
    const e = 6 + 16 * i;
    buf[e] = p.size >= 256 ? 0 : p.size;
    buf[e + 1] = p.size >= 256 ? 0 : p.size;
    buf[e + 2] = 0;
    buf[e + 3] = 0;
    v.setUint16(e + 4, 1, true);
    v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, p.data.length, true);
    v.setUint32(e + 12, off, true);
    buf.set(p.data, off);
    off += p.data.length;
  });
  return new Blob([buf], { type: "image/x-icon" });
}

function render(src: HTMLCanvasElement, size: number, o: { fit: "contain" | "cover"; pad: boolean; bg: string | null; round: boolean }) {
  const cv = newCanvas(size, size);
  const x = ctx2d(cv);
  x.imageSmoothingQuality = "high";
  if (o.round) {
    roundRect(x, 0, 0, size, size, size * 0.2);
    x.clip();
  }
  if (o.bg) {
    x.fillStyle = o.bg;
    x.fillRect(0, 0, size, size);
  }
  const inner = o.pad ? size * 0.875 : size;
  const s = o.fit === "cover" ? Math.max(inner / src.width, inner / src.height) : Math.min(inner / src.width, inner / src.height);
  const w = src.width * s,
    h = src.height * s;
  // Downscale in halving steps for crisp small icons.
  let step: HTMLCanvasElement = src;
  while (step.width / 2 > w * 1.01 && step.height / 2 > h * 1.01) {
    const n = newCanvas(step.width / 2, step.height / 2);
    const nx = ctx2d(n);
    nx.imageSmoothingQuality = "high";
    nx.drawImage(step, 0, 0, n.width, n.height);
    step = n;
  }
  x.drawImage(step, (size - w) / 2, (size - h) / 2, w, h);
  return cv;
}

function Preview({ cv }: { cv: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = ref.current!;
    v.width = cv.width;
    v.height = cv.height;
    ctx2d(v).drawImage(cv, 0, 0);
  }, [cv]);
  return <canvas ref={ref} style={{ ...CHECKER, width: Math.max(cv.width, 16), height: Math.max(cv.height, 16), imageRendering: cv.width < 64 ? "pixelated" : "auto" }} />;
}

export default function ImageToIco({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const [sizes, setSizes] = useState<number[]>([16, 32, 48, 256]);
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const [pad, setPad] = useState(false);
  const [round, setRound] = useState(false);
  const [bgOn, setBgOn] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<Blob | null>(null);
  const opts = useMemo(() => ({ fit, pad, round, bg: bgOn ? bg : null }), [fit, pad, round, bgOn, bg]);
  const previews = useMemo(() => (src ? sizes.map((s) => ({ s, cv: render(src, s, opts) })) : []), [src, sizes, opts]);

  async function open(f?: File) {
    if (!f) return;
    try {
      const img = await loadImg(f);
      // Rasterise large enough for 256px (SVGs get a crisp 1024px raster).
      const isSvg = f.type === "image/svg+xml";
      if (isSvg) {
        const r = Math.max(img.naturalWidth || 512, img.naturalHeight || 512);
        const k = 1024 / r;
        const cv = newCanvas((img.naturalWidth || 512) * k, (img.naturalHeight || 512) * k);
        ctx2d(cv).drawImage(img, 0, 0, cv.width, cv.height);
        setSrc(cv);
      } else setSrc(toCanvas(img));
      setFile(f);
      setMade(null);
      setErr(null);
    } catch {
      setErr(c.error);
    }
  }

  async function make() {
    if (!src || !file || !sizes.length) return;
    setBusy(true);
    try {
      const pngs = [];
      for (const s of [...sizes].sort((a, b) => a - b)) {
        const blob = await encode(render(src, s, opts), "image/png");
        pngs.push({ size: s, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const ico = buildIco(pngs);
      setMade(ico);
      download(ico, `${baseName(file.name)}.ico`);
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  const toggle = (s: number) => (v: boolean) => (setSizes((cur) => (v ? [...cur, s].sort((a, b) => a - b) : cur.filter((x) => x !== s))), setMade(null));

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/png,image/jpeg,image/svg+xml,image/webp" onFiles={(f) => open(f[0])} compact={!!src} hint={file ? `${file.name} · ${formatBytes(file.size)}` : undefined} sample={src ? undefined : async () => [await sampleFile("logo")]} sampleLabel={t.sample} />
      {src && (
        <>
          <Controls>
            <div className="w-full">
              <span className="label">{t.sizes}</span>
              <div className="flex flex-wrap gap-x-4">
                {SIZES.map((s) => (
                  <Check key={s} label={`${s}×${s}`} v={sizes.includes(s)} set={toggle(s)} />
                ))}
              </div>
            </div>
            <div>
              <span className="label">{t.fit}</span>
              <Segmented label={t.fit} value={fit} onChange={setFit} options={[{ value: "contain", label: t.fitWhole }, { value: "cover", label: t.fill }]} />
            </div>
            <Check label={t.padding} v={pad} set={setPad} />
            <Check label={t.rounded} v={round} set={setRound} />
            <Check label={t.background} v={bgOn} set={setBgOn} />
            {bgOn && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
          </Controls>
          <div className="panel flex flex-wrap items-end gap-5">
            {previews.map(({ s, cv }) => (
              <figure key={s} className="flex flex-col items-center gap-1.5">
                <Preview cv={cv} />
                <figcaption className="text-xs text-text-tertiary tabular-nums">{s}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!sizes.length} onClick={make}>
              <Download size={15} aria-hidden="true" />
              {t.downloadIco}
            </Button>
            {made && <span className="text-sm text-text-secondary tabular-nums">{formatBytes(made.size)}</span>}
          </div>
        </>
      )}
      <ErrorText msg={err} />
    </div>
  );
}
