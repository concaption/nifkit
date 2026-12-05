"use client";
import { useEffect, useRef, useState } from "react";
import { Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, FileDrop, FileResult, MoreOptions, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { CHECKER, ctx2d, newCanvas } from "./_image-2/canvas";
import { sampleGif } from "./_image-2/sample";
import { Chips, Grow } from "./_image-2/ui";
import { decodeGif, encodeGif, type GifFrame } from "./_image-4/gif";
import { outName } from "./_image-4/img";

type Decoded = { w: number; h: number; frames: GifFrame[] };
type Result = { blob: Blob; url: string; w: number; h: number; frames: number; key: string };

/** Keep every `n`th frame (adding the skipped frames' time to the kept one) and scale to `scale` %. */
function prepare(d: Decoded, scale: number, n: number): Decoded {
  const w = Math.max(1, Math.round((d.w * scale) / 100)),
    h = Math.max(1, Math.round((d.h * scale) / 100));
  const groups: GifFrame[][] = [];
  d.frames.forEach((f, i) => (i % n ? groups[groups.length - 1].push(f) : groups.push([f])));
  const src = newCanvas(d.w, d.h),
    sx = ctx2d(src);
  const dst = newCanvas(w, h),
    dx = ctx2d(dst);
  dx.imageSmoothingQuality = "high";
  const frames = groups.map((g) => {
    const delay = g.reduce((a, f) => a + f.delay, 0);
    if (scale === 100) return { data: g[0].data, delay };
    sx.putImageData(new ImageData(new Uint8ClampedArray(g[0].data), d.w, d.h), 0, 0);
    dx.clearRect(0, 0, w, h);
    dx.drawImage(src, 0, 0, w, h);
    const data = dx.getImageData(0, 0, w, h).data;
    // Scaling blurs edges into half-transparent pixels; snap alpha so GIF's 1-bit transparency stays clean.
    for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 128 ? 0 : 255;
    return { data, delay };
  });
  return { w, h, frames };
}

export default function GifCompressor({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [srcUrl, setSrcUrl] = useState("");
  const [dec, setDec] = useState<Decoded | null>(null);
  const [scale, setScale] = useState("100");
  const [colors, setColors] = useState("128");
  const [every, setEvery] = useState("1");
  const [reuse, setReuse] = useState(true);
  const [tol, setTol] = useState(3);
  const [dither, setDither] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);
  const key = JSON.stringify([scale, colors, every, reuse, tol, dither]);

  useEffect(() => () => {
    if (res?.url) URL.revokeObjectURL(res.url);
  }, [res]);
  useEffect(() => () => {
    if (srcUrl) URL.revokeObjectURL(srcUrl);
  }, [srcUrl]);

  async function open(f: File) {
    const id = ++run.current;
    setFile(f);
    setSrcUrl(URL.createObjectURL(f));
    setDec(null);
    setRes(null);
    setErr(null);
    setBusy(true);
    try {
      const d = await decodeGif(await f.arrayBuffer(), (p) => id === run.current && setProgress(p / 2));
      if (id !== run.current) return;
      setDec(d);
      await compress(d, f, id);
    } catch {
      if (id === run.current) setErr(t.readError);
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  async function compress(d = dec, f = file, id = ++run.current) {
    if (!d || !f) return;
    setBusy(true);
    setErr(null);
    setProgress(0);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const p = prepare(d, +scale, +every);
      const bytes = await encodeGif(p.frames, p.w, p.h, {
        colors: +colors,
        dither,
        keepAlpha: true,
        reuse: reuse ? Math.round((tol / 100) * 255) : -1,
        onProgress: (x) => id === run.current && setProgress(x),
      });
      if (id !== run.current) return;
      const blob = new Blob([bytes as BlobPart], { type: "image/gif" });
      setRes({ blob, url: URL.createObjectURL(blob), w: p.w, h: p.h, frames: p.frames.length, key });
    } catch {
      if (id === run.current) setErr(t.encodeError);
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  function clear() {
    run.current++;
    setFile(null);
    setSrcUrl("");
    setDec(null);
    setRes(null);
    setErr(null);
    setBusy(false);
  }

  const stale = !!res && res.key !== key;
  const saved = file && res ? Math.round((1 - res.blob.size / file.size) * 100) : 0;
  const ms = dec ? dec.frames.reduce((a, f) => a + f.delay, 0) : 0;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/gif" onFiles={(fs) => fs[0] && open(fs[0])} compact={!!file} sample={file ? undefined : async () => [await sampleGif()]} />
      {file && (
        <Controls>
          <Chips label={t.scale} value={scale} onChange={setScale} options={["100", "75", "50", "33"].map((v) => ({ value: v, label: `${v}%` }))} />
          <Chips label={t.colors} value={colors} onChange={setColors} options={["256", "128", "64", "32", "16"].map((v) => ({ value: v, label: v }))} />
          <Chips
            label={t.frames}
            value={every}
            onChange={setEvery}
            options={[
              { value: "1", label: t.allFrames },
              { value: "2", label: fmt(t.everyNth, { n: 2 }) },
              { value: "3", label: fmt(t.everyNth, { n: 3 }) },
              { value: "4", label: fmt(t.everyNth, { n: 4 }) },
            ]}
          />
          <MoreOptions c={c} className="w-full">
            <Check label={t.reuse} v={reuse} set={setReuse} />
            {reuse && (
              <Grow w="min-w-56">
                <Slider label={t.lossy} value={tol} onChange={setTol} min={0} max={15} showValue formatValue={(v) => `${v}%`} thumbLabel={t.lossy} />
              </Grow>
            )}
            <Check label={t.dither} v={dither} set={setDither} />
          </MoreOptions>
          <div className="flex w-full flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => compress()} isLoading={busy} disabled={!dec || busy || (!!res && !stale)}>
              {busy ? `${c.processing} ${Math.round(progress * 100)}%` : t.compress}
            </Button>
            {stale && !busy && <span className="text-xs text-text-tertiary">{t.stale}</span>}
          </div>
        </Controls>
      )}
      <ErrorText msg={err} />
      {file && dec && res && (
        <>
          <Stats>
            <Stat label={t.original} value={<span dir="ltr">{formatBytes(file.size)}</span>} hint={<span dir="ltr">{`${dec.w}×${dec.h} · ${dec.frames.length} ${t.framesUnit}`}</span>} />
            <Stat label={t.compressed} value={<span dir="ltr">{formatBytes(res.blob.size)}</span>} hint={<span dir="ltr">{`${res.w}×${res.h} · ${res.frames} ${t.framesUnit}`}</span>} live />
            <Stat label={t.saved} value={<span dir="ltr">{saved > 0 ? `${saved}%` : "0%"}</span>} hint={saved <= 0 ? t.noGain : undefined} />
            <Stat label={t.duration} value={<span dir="ltr">{(ms / 1000).toFixed(2)} s</span>} hint={t.durationHint} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            {[
              [t.original, srcUrl],
              [t.compressed, res.url],
            ].map(([label, url]) => (
              <figure key={label} className="space-y-2">
                <figcaption className="text-sm font-medium text-text-secondary">{label}</figcaption>
                <div className="grid place-items-center rounded-2xl border border-border bg-surface-section p-3">
                  <img src={url} alt={label} style={CHECKER} className="block max-h-[45vh] max-w-full rounded-sm object-contain" />
                </div>
              </figure>
            ))}
          </div>
          <FileResult
            c={c}
            blob={res.blob}
            filename={outName(file.name, "gif", "compressed")}
            before={file.size}
            extra={
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={clear}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
            }
          />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
