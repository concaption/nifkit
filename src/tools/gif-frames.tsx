"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Controls, ErrorText, FileDrop, Stat, Stats, baseName, download, formatBytes, type ToolProps } from "./kit";
import { CHECKER, EXT, EncodeError, ctx2d, encode, flatten, newCanvas, tick, type OutType } from "./_image-2/canvas";
import { sampleGif } from "./_image-2/sample";

type Frame = { cv: HTMLCanvasElement; delay: number };

async function decodeGif(buf: ArrayBuffer, onProgress: (p: number) => void): Promise<{ frames: Frame[]; w: number; h: number }> {
  const { parseGIF, decompressFrames } = await import("gifuct-js");
  const gif = parseGIF(buf);
  const raw = decompressFrames(gif, true);
  const w = gif.lsd.width,
    h = gif.lsd.height;
  const main = newCanvas(w, h);
  const mx = ctx2d(main);
  const patch = newCanvas(1, 1);
  const frames: Frame[] = [];
  for (let i = 0; i < raw.length; i++) {
    const f = raw[i];
    const { width, height, top, left } = f.dims;
    const before = f.disposalType === 3 ? mx.getImageData(0, 0, w, h) : null;
    if (patch.width !== width || patch.height !== height) {
      patch.width = width;
      patch.height = height;
    }
    const px = ctx2d(patch);
    px.putImageData(new ImageData(new Uint8ClampedArray(f.patch), width, height), 0, 0);
    mx.drawImage(patch, left, top);
    const snap = newCanvas(w, h);
    ctx2d(snap).drawImage(main, 0, 0);
    frames.push({ cv: snap, delay: f.delay || 100 });
    if (f.disposalType === 2) mx.clearRect(left, top, width, height);
    else if (before) mx.putImageData(before, 0, 0);
    if (i % 10 === 9) {
      onProgress((i + 1) / raw.length);
      await tick();
    }
  }
  return { frames, w, h };
}

function Thumb({ cv }: { cv: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = ref.current!;
    const s = Math.min(1, 240 / Math.max(cv.width, cv.height));
    v.width = Math.max(1, Math.round(cv.width * s));
    v.height = Math.max(1, Math.round(cv.height * s));
    ctx2d(v).drawImage(cv, 0, 0, v.width, v.height);
  }, [cv]);
  return <canvas ref={ref} className="block h-auto max-h-40 w-full object-contain" style={CHECKER} />;
}

export default function GifFrames({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<{ frames: Frame[]; w: number; h: number } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [type, setType] = useState<OutType>("image/png");
  const [every, setEvery] = useState<number | null>(1);
  const [zipping, setZipping] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function open(f?: File) {
    if (!f) return;
    setErr(null);
    setData(null);
    setFile(f);
    setProgress(0);
    try {
      const d = await decodeGif(await f.arrayBuffer(), setProgress);
      if (!d.frames.length) throw new Error();
      setData(d);
    } catch {
      setErr(t.notGif);
    }
    setProgress(null);
  }

  const name = (i: number) => `${baseName(file?.name ?? "frame")}-${String(i + 1).padStart(3, "0")}.${EXT[type]}`;
  const enc = (cv: HTMLCanvasElement) => encode(type === "image/jpeg" ? flatten(cv, "#ffffff") : cv, type, 0.92);
  const picked = data ? data.frames.map((f, i) => ({ f, i })).filter(({ i }) => i % Math.max(1, every ?? 1) === 0) : [];

  async function one(i: number) {
    try {
      download(await enc(data!.frames[i].cv), name(i));
    } catch (e) {
      setErr(e instanceof EncodeError ? t.noEncode : c.error);
    }
  }

  async function all() {
    setZipping(true);
    setErr(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (const { f, i } of picked) {
        zip.file(name(i), await enc(f.cv));
        await tick();
      }
      download(await zip.generateAsync({ type: "blob" }), `${baseName(file!.name)}-frames.zip`);
    } catch (e) {
      setErr(e instanceof EncodeError ? t.noEncode : c.error);
    }
    setZipping(false);
  }

  const total = data ? data.frames.reduce((a, f) => a + f.delay, 0) : 0;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/gif" onFiles={(f) => open(f[0])} compact={!!data} hint={file ? `${file.name} · ${formatBytes(file.size)}` : undefined} sample={data || file ? undefined : async () => [await sampleGif()]} sampleLabel={t.sample} />
      {progress !== null && <p className="text-sm text-text-secondary tabular-nums">{c.processing} {Math.round(progress * 100)}%</p>}
      <ErrorText msg={err} />
      {data && (
        <>
          <Stats>
            <Stat label={t.frameCount} value={data.frames.length} />
            <Stat label={t.dimensions} value={<span dir="ltr">{`${data.w}×${data.h}`}</span>} />
            <Stat label={t.duration} value={`${(total / 1000).toFixed(2)} s`} />
            <Stat label={t.fps} value={(data.frames.length / Math.max(0.001, total / 1000)).toFixed(1)} />
          </Stats>
          <Controls>
            <Select
              label={t.format}
              value={type}
              onChange={(v) => setType(v as OutType)}
              containerClassName="w-32"
              options={[
                { value: "image/png", label: "PNG" },
                { value: "image/jpeg", label: "JPG" },
                { value: "image/webp", label: "WebP" },
              ]}
            />
            <div className="w-40">
              <NumberField label={t.everyNth} value={every} onChange={setEvery} min={1} max={Math.max(1, data.frames.length)} />
            </div>
            <Button variant="primary" className="ms-auto gap-1.5" isLoading={zipping} onClick={all}>
              <Download size={15} aria-hidden="true" />
              {`${c.downloadAll} (${picked.length}) .zip`}
            </Button>
          </Controls>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {picked.slice(0, 600).map(({ f, i }) => (
              <li key={i} className="rounded-2xl border border-border bg-surface-card p-2 shadow-xs">
                <Thumb cv={f.cv} />
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-text-secondary tabular-nums">
                  <span>
                    #{i + 1} · {f.delay} ms
                  </span>
                  <IconButton label={c.download} size="sm" variant="secondary" onClick={() => one(i)}>
                    <Download aria-hidden="true" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
          {picked.length > 600 && <p className="text-xs text-text-tertiary">{t.manyFrames}</p>}
        </>
      )}
    </div>
  );
}
