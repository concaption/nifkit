"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { ArrowDown, ArrowUp, Trash2 } from "@/components/icons";
import { Check, ErrorText, FileDrop, FileResult, MoreOptions, Segmented, fmt, type ToolProps } from "./kit";
import { ProgressBar } from "./_media/ui";
import { sampleFrames } from "./_media/sample";
import { canvasOf } from "./_media/video";

type Item = { id: number; name: string; url: string; img: HTMLImageElement; delay: number | null };
let nid = 1;
const load = (f: File) =>
  new Promise<Item>((res, rej) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => res({ id: nid++, name: f.name, url, img, delay: null });
    img.onerror = () => (URL.revokeObjectURL(url), rej(new Error("img")));
    img.src = url;
  });

export default function GifMakerMedia({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [delay, setDelay] = useState(500);
  const [width, setWidth] = useState("480");
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const [bg, setBg] = useState("#ffffff");
  const [fade, setFade] = useState(0);
  const [colors, setColors] = useState("256");
  const [loop, setLoop] = useState("0");
  const [boomerang, setBoomerang] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; url: string; w: number; h: number } | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url)), []);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);

  async function add(files: File[]) {
    setErr(null);
    const got: Item[] = [];
    for (const f of files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
      try {
        got.push(await load(f));
      } catch {
        setErr(fmt(t.badImage, { name: f.name }));
      }
    setItems((l) => [...l, ...got]);
  }
  const move = (i: number, d: number) =>
    setItems((l) => {
      const n = [...l];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const setItemDelay = (id: number, d: number | null) => setItems((l) => l.map((x) => (x.id === id ? { ...x, delay: d } : x)));

  async function make() {
    if (!items.length) return;
    setBusy(true);
    setErr(null);
    setProg(0);
    try {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
      const first = items[0].img;
      const W = width === "0" ? first.naturalWidth : Math.min(+width, 4096);
      const H = Math.max(1, Math.round((W * first.naturalHeight) / first.naturalWidth));
      const seq = boomerang && items.length > 2 ? [...items, ...items.slice(1, -1).reverse()] : items;
      const cv = canvasOf(W, H);
      const x = cv.getContext("2d", { willReadFrequently: true })!;
      x.imageSmoothingQuality = "high";
      const draw = (img: HTMLImageElement, alpha = 1) => {
        const s = fit === "cover" ? Math.max(W / img.naturalWidth, H / img.naturalHeight) : Math.min(W / img.naturalWidth, H / img.naturalHeight);
        const dw = img.naturalWidth * s;
        const dh = img.naturalHeight * s;
        x.globalAlpha = alpha;
        if (alpha === 1) {
          x.fillStyle = bg;
          x.fillRect(0, 0, W, H);
        }
        x.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        x.globalAlpha = 1;
      };
      const gif = GIFEncoder();
      const repeat = loop === "0" ? 0 : -1;
      const frame = (d: number) => {
        const data = x.getImageData(0, 0, W, H).data;
        const palette = quantize(data, +colors);
        gif.writeFrame(applyPalette(data, palette), W, H, { palette, delay: Math.max(20, Math.round(d)), repeat });
      };
      const steps = fade > 0 ? Math.max(2, Math.round(fade / 50)) : 0;
      for (let i = 0; i < seq.length; i++) {
        const it = seq[i];
        const d = it.delay ?? delay;
        draw(it.img);
        frame(d);
        const next = seq[i + 1] ?? (loop === "0" ? seq[0] : null);
        if (steps && next && seq.length > 1) {
          for (let s = 1; s < steps; s++) {
            draw(it.img);
            draw(next.img, s / steps);
            frame(fade / steps);
          }
        }
        setProg((i + 1) / seq.length);
        await new Promise((r) => setTimeout(r, 0));
      }
      gif.finish();
      const blob = new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
      setOut({ blob, url: URL.createObjectURL(blob), w: W, h: H });
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <FileDrop accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" multiple onFiles={add} c={c} hint={t.imagesHint} compact={items.length > 0} sample={items.length ? undefined : () => sampleFrames()} />
      {items.length > 0 && (
        <ul className="panel divide-y divide-border p-0">
          {items.map((it, i) => (
            <li key={it.id} className="flex items-center gap-3 px-3 py-2">
              <img src={it.url} alt="" className="h-12 w-16 shrink-0 rounded-md border border-border object-cover" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-text-primary" dir="auto">
                  {it.name}
                </div>
                <div className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                  {it.img.naturalWidth}×{it.img.naturalHeight}
                </div>
              </div>
              <div className="w-28">
                <NumberField aria-label={t.frameDelay} value={it.delay} onChange={(d) => setItemDelay(it.id, d)} min={20} max={60000} step={10} allowEmpty placeholder={String(delay)} suffix="ms" />
              </div>
              <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={15} />
              </IconButton>
              <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={15} />
              </IconButton>
              <IconButton label={c.remove} size="sm" variant="danger" onClick={() => (URL.revokeObjectURL(it.url), setItems((l) => l.filter((x) => x.id !== it.id)))}>
                <Trash2 size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <div className="panel flex flex-wrap items-end gap-4">
          <div className="min-w-52 flex-1">
            <Slider label={t.delay} value={delay} onChange={setDelay} min={20} max={5000} step={10} showValue formatValue={(x) => `${x} ms`} thumbLabel={t.delay} />
          </div>
          <div className="min-w-44 flex-1">
            <Slider label={t.crossfade} value={fade} onChange={setFade} min={0} max={1500} step={50} showValue formatValue={(x) => (x ? `${x} ms` : t.off)} thumbLabel={t.crossfade} />
          </div>
          <Select label={t.width} value={width} onChange={setWidth} containerClassName="w-36" options={[{ value: "0", label: t.firstImage }, ...["1080", "800", "640", "480", "320", "240"].map((x) => ({ value: x, label: `${x}px` }))]} />
          <Check label={t.boomerang} v={boomerang} set={setBoomerang} />
          <MoreOptions c={c} className="w-full">
              <div>
                <span className="label">{t.fit}</span>
                <Segmented
                  label={t.fit}
                  value={fit}
                  onChange={setFit}
                  options={[
                    { value: "contain", label: t.fitWhole },
                    { value: "cover", label: t.fill },
                  ]}
                />
              </div>
              <label className="label">
                {t.background}
                <input type="color" className="color-input mt-1.5 block" value={bg} onChange={(e) => setBg(e.target.value)} aria-label={t.background} />
              </label>
              <Select label={t.colors} value={colors} onChange={setColors} containerClassName="w-28" options={["256", "128", "64", "32", "16"].map((x) => ({ value: x, label: x }))} />
              <Select
                label={t.loop}
                value={loop}
                onChange={setLoop}
                containerClassName="w-36"
                options={[
                  { value: "0", label: t.loopForever },
                  { value: "once", label: t.loopOnce },
                ]}
              />
          </MoreOptions>
          <div className="flex w-full flex-wrap items-center gap-3">
            <Button variant="primary" isLoading={busy} onClick={make}>
              {t.make}
            </Button>
            <span className="text-xs text-text-tertiary">{t.perFrameHint}</span>
          </div>
          {busy && (
            <div className="w-full">
              <ProgressBar value={prog} />
            </div>
          )}
        </div>
      )}
      <ErrorText msg={err} />
      {out && (
        <div className="panel space-y-3">
          <div className="grid place-items-center overflow-auto rounded-xl border border-border bg-surface-section p-3">
            <img src={out.url} alt={t.result} className="block h-auto max-h-[60vh] max-w-full" />
          </div>
        </div>
      )}
      {out && (
        <FileResult
          c={c}
          blob={out.blob}
          filename="animation.gif"
          extra={
            <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {out.w}×{out.h}
            </span>
          }
        />
      )}
    </div>
  );
}
