"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download, Sparkles } from "@/components/icons";
import { sampleIcon } from "./_developer-3/sample";
import { Check, Controls, ErrorText, Field, FileDrop, Output, Panel, Segmented, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";

type Shape = "square" | "rounded" | "circle";
type Opts = { pad: number; bg: string | null; shape: Shape; fit: "contain" | "cover"; inner?: number };

const IOS: [string, number, number][] = [
  // idiom, point size, scale
  ["iphone", 20, 2], ["iphone", 20, 3], ["iphone", 29, 2], ["iphone", 29, 3], ["iphone", 40, 2], ["iphone", 40, 3], ["iphone", 60, 2], ["iphone", 60, 3],
  ["ipad", 20, 1], ["ipad", 20, 2], ["ipad", 29, 1], ["ipad", 29, 2], ["ipad", 40, 1], ["ipad", 40, 2], ["ipad", 76, 1], ["ipad", 76, 2], ["ipad", 83.5, 2],
  ["ios-marketing", 1024, 1],
];
const ANDROID: [string, number][] = [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]];

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error("load"));
    };
    img.src = url;
  });
}

function render(img: HTMLImageElement, size: number, o: Opts): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.save();
  if (o.shape !== "square") {
    ctx.beginPath();
    if (o.shape === "circle") ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, size, size, size * 0.18);
    ctx.clip();
  }
  if (o.bg) {
    ctx.fillStyle = o.bg;
    ctx.fillRect(0, 0, size, size);
  }
  const area = size * (o.inner ?? 1) * (1 - (2 * o.pad) / 100);
  const iw = img.naturalWidth || 512;
  const ih = img.naturalHeight || 512;
  const s = o.fit === "contain" ? Math.min(area / iw, area / ih) : Math.max(area / iw, area / ih);
  const w = iw * s;
  const h = ih * s;
  if (o.fit === "cover") {
    ctx.beginPath();
    ctx.rect((size - area) / 2, (size - area) / 2, area, area);
    ctx.clip();
  }
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  ctx.restore();
  return cv;
}

const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error("png"))), "image/png"));

async function ico(img: HTMLImageElement, o: Opts) {
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(sizes.map(async (s) => new Uint8Array(await (await toBlob(render(img, s, o))).arrayBuffer())));
  const head = new DataView(new ArrayBuffer(6 + 16 * sizes.length));
  head.setUint16(2, 1, true);
  head.setUint16(4, sizes.length, true);
  let off = head.byteLength;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    head.setUint8(e, s);
    head.setUint8(e + 1, s);
    head.setUint16(e + 4, 1, true);
    head.setUint16(e + 6, 32, true);
    head.setUint32(e + 8, pngs[i].length, true);
    head.setUint32(e + 12, off, true);
    off += pngs[i].length;
  });
  return new Blob([head.buffer, ...pngs.map((p) => p.slice().buffer)], { type: "image/x-icon" });
}

const HEAD_SNIPPET = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;

export default function AppIconGenerator({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ios, setIos] = useState(true);
  const [android, setAndroid] = useState(true);
  const [web, setWeb] = useState(true);
  const [color, setColor] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [pad, setPad] = useState(0);
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const [busy, setBusy] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(
    () => () => {
      if (img) URL.revokeObjectURL(img.src);
    },
    [img],
  );

  const bg = transparent ? null : color;
  const base: Opts = { pad, bg, shape: "square", fit };

  useEffect(() => {
    if (!img) return setPreviews([]);
    const urls = [
      render(img, 180, { ...base, bg: color, shape: "rounded" }),
      render(img, 192, { ...base, shape: "circle" }),
      render(img, 192, { ...base, shape: "rounded" }),
      render(img, 64, base),
    ].map((cv) => cv.toDataURL("image/png"));
    setPreviews(urls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, pad, color, transparent, fit]);

  const open = async (f: File) => {
    setErr(null);
    try {
      const im = await loadImage(f);
      setFile(f);
      setImg(im);
    } catch {
      setErr(t.badImage);
    }
  };

  const small = img && Math.min(img.naturalWidth, img.naturalHeight) < 1024;
  const square = img && Math.abs(img.naturalWidth - img.naturalHeight) <= 2;

  const build = async () => {
    if (!img || !file) return;
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const png = async (size: number, o: Opts) => toBlob(render(img, size, o));
      if (ios) {
        const dir = zip.folder("ios/AppIcon.appiconset")!;
        const done = new Set<number>();
        const images = [];
        for (const [idiom, pt, scale] of IOS) {
          const px = Math.round(pt * scale);
          const filename = `Icon-${px}.png`;
          if (!done.has(px)) {
            dir.file(filename, await png(px, { ...base, bg: color })); // iOS icons must be opaque
            done.add(px);
          }
          images.push({ filename, idiom, scale: `${scale}x`, size: `${pt}x${pt}` });
        }
        dir.file("Contents.json", JSON.stringify({ images, info: { author: "xcode", version: 1 } }, null, 2));
      }
      if (android) {
        const res = zip.folder("android/res")!;
        for (const [d, px] of ANDROID) {
          res.file(`mipmap-${d}/ic_launcher.png`, await png(px, { ...base, shape: "rounded" }));
          res.file(`mipmap-${d}/ic_launcher_round.png`, await png(px, { ...base, shape: "circle" }));
          // Adaptive icon foreground: 108dp canvas, artwork inside the 72dp visible area.
          res.file(`mipmap-${d}/ic_launcher_foreground.png`, await png(Math.round((px * 108) / 48), { ...base, bg: null, inner: 72 / 108 }));
        }
        const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
        res.file("mipmap-anydpi-v26/ic_launcher.xml", adaptive);
        res.file("mipmap-anydpi-v26/ic_launcher_round.xml", adaptive);
        res.file("values/ic_launcher_background.xml", `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${color.toUpperCase()}</color>\n</resources>\n`);
        zip.file("android/playstore-icon.png", await png(512, { ...base, bg: color }));
      }
      if (web) {
        const w = zip.folder("web")!;
        w.file("favicon.ico", await ico(img, base));
        w.file("favicon-16x16.png", await png(16, base));
        w.file("favicon-32x32.png", await png(32, base));
        w.file("apple-touch-icon.png", await png(180, { ...base, bg: color }));
        w.file("android-chrome-192x192.png", await png(192, base));
        w.file("android-chrome-512x512.png", await png(512, base));
        w.file("maskable-icon-512x512.png", await png(512, { ...base, bg: color, inner: 0.8 }));
        w.file(
          "site.webmanifest",
          JSON.stringify(
            {
              name: "",
              short_name: "",
              icons: [
                { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
                { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
                { src: "/maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
              ],
              theme_color: color,
              background_color: color,
              display: "standalone",
            },
            null,
            2,
          ),
        );
        w.file("head.html", HEAD_SNIPPET + "\n");
      }
      download(await zip.generateAsync({ type: "blob" }), `${baseName(file.name)}-app-icons.zip`, "application/zip");
    } catch {
      setErr(c.error);
    } finally {
      setBusy(false);
    }
  };

  const count = (ios ? new Set(IOS.map(([, p, s]) => Math.round(p * s))).size : 0) + (android ? ANDROID.length * 3 + 1 : 0) + (web ? 7 : 0);

  return (
    <div className="space-y-4">
      {!img ? (
        <>
          <FileDrop accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/avif" onFiles={(f) => f[0] && open(f[0])} c={c} hint={t.dropHint} />
          <div className="flex justify-center">
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={async () => open(await sampleIcon())}>
              <Sparkles size={15} aria-hidden="true" />
              {t.trySample}
            </Button>
          </div>
        </>
      ) : (
        <Panel className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.src} alt="" className="h-14 w-14 rounded-lg border border-border object-contain" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-text-primary">{file?.name}</div>
            <div className="text-xs text-text-tertiary">
              {img.naturalWidth}×{img.naturalHeight} · {formatBytes(file?.size ?? 0)}
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setImg(null)}>
            {c.change}
          </Button>
        </Panel>
      )}
      <ErrorText msg={err} />
      {img && small && <p className="text-sm text-semantic-warning">{fmt(t.small, { px: Math.min(img.naturalWidth, img.naturalHeight) })}</p>}
      {img && !square && <p className="text-sm text-text-secondary">{t.notSquare}</p>}

      <Controls>
        <Check label="iOS" v={ios} set={setIos} />
        <Check label="Android" v={android} set={setAndroid} />
        <Check label={t.web} v={web} set={setWeb} />
        <div className="w-full" />
        <Field label={t.background}>
          <input type="color" className="color-input w-16" value={color} onChange={(e) => setColor(e.target.value)} aria-label={t.background} />
        </Field>
        <Check label={t.transparent} v={transparent} set={setTransparent} />
        <div className="w-full sm:w-64">
          <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
        </div>
        <Field label={t.fit}>
          <Segmented
            value={fit}
            onChange={setFit}
            label={t.fit}
            options={[
              { value: "contain", label: t.contain },
              { value: "cover", label: t.cover },
            ]}
          />
        </Field>
      </Controls>
      {transparent && <p className="text-xs text-text-tertiary">{t.opaqueNote}</p>}

      {previews.length > 0 && (
        <Panel>
          <div className="flex flex-wrap items-end gap-6">
            {[
              [t.pvIos, previews[0], "h-24 w-24 rounded-[22%]"],
              [t.pvRound, previews[1], "h-20 w-20"],
              [t.pvLegacy, previews[2], "h-20 w-20"],
              [t.pvFavicon, previews[3], "h-8 w-8"],
            ].map(([label, src, cls]) => (
              <figure key={label} className="flex flex-col items-center gap-2">
                <div className="grid place-items-center rounded-xl bg-[repeating-conic-gradient(#e5e7eb_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={label} className={cls} />
                </div>
                <figcaption className="text-xs text-text-secondary">{label}</figcaption>
              </figure>
            ))}
          </div>
        </Panel>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-text-secondary">{fmt(t.willCreate, { n: count })}</span>
        <Button className="gap-1.5" onClick={build} isLoading={busy} disabled={!img || !(ios || android || web)}>
          <Download size={16} aria-hidden="true" />
          {t.downloadZip}
        </Button>
      </div>
      {web && <Output value={HEAD_SNIPPET} c={c} label={t.headSnippet} rows={6} />}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
