"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Play, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, Presets, Segmented, download, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { canEncode, closeBitmap, dims, encode, makeCanvas, outName, yieldUI, zipBlobs } from "./_image-3/img";
import { ImageDrop, Thumb } from "./_image-3/ui";

type Fmt = "image/jpeg" | "image/png" | "image/webp";
type Item = { id: number; file: File; out?: Blob; name?: string; size?: string; state: "wait" | "busy" | "done" | "error"; error?: string };

const HEIC_ACCEPT = ".heic,.heif,image/heic,image/heif,image/heic-sequence,image/heif-sequence";
let nextId = 1;

const isHeic = (f: File) => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/.test(f.type);

/** Decode with the browser when it can (Safari 17+ reads HEIC natively); otherwise libheif via heic2any. */
async function decodeHeic(file: File): Promise<ImageBitmap> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (b.width && b.height) return b;
  } catch {
    /* not natively supported: fall through */
  }
  const { default: heic2any } = await import("heic2any");
  const out = await heic2any({ blob: file, toType: "image/png" });
  const png = Array.isArray(out) ? out[0] : out;
  return createImageBitmap(png);
}

export default function HeicToJpg({ t, c }: ToolProps) {
  const [type, setType] = useState<Fmt>("image/jpeg");
  const [q, setQ] = useState(90);
  const [maxSide, setMaxSide] = useState("0");
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [webp, setWebp] = useState(true);
  const [skipped, setSkipped] = useState(0);
  const stop = useRef(false);
  const presets = usePresets(
    [
      { id: "full", label: t.pFull, hint: t.pFullHint, values: { type: "image/jpeg", q: 95, maxSide: "0" } },
      { id: "share", label: t.pShare, hint: t.pShareHint, values: { type: "image/jpeg", q: 85, maxSide: "2048" } },
      { id: "web", label: t.pWeb, hint: t.pWebHint, values: { type: "image/webp", q: 80, maxSide: "1600" } },
    ],
    { type: [type, setType], q: [q, setQ], maxSide: [maxSide, setMaxSide] },
  );
  useEffect(() => {
    canEncode("image/webp").then(setWebp);
  }, []);

  const add = useCallback((files: File[]) => {
    const ok = files.filter(isHeic);
    setSkipped(files.length - ok.length);
    if (ok.length) setItems((cur) => [...cur, ...ok.map((file) => ({ id: nextId++, file, state: "wait" as const }))]);
  }, []);

  // Settings changed: earlier results no longer match them.
  useEffect(() => {
    setItems((cur) => cur.map((i) => (i.state === "done" ? { ...i, state: "wait", out: undefined } : i)));
  }, [type, q, maxSide]);

  async function convertAll() {
    setRunning(true);
    stop.current = false;
    const queue = items.filter((i) => i.state !== "done");
    for (const it of queue) {
      if (stop.current) break;
      setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, state: "busy" } : x)));
      await yieldUI();
      try {
        const bmp = await decodeHeic(it.file);
        const { w, h } = dims(bmp);
        const cap = +maxSide;
        const s = cap && Math.max(w, h) > cap ? cap / Math.max(w, h) : 1;
        const cv = makeCanvas(w * s, h * s);
        const g = cv.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(bmp, 0, 0, cv.width, cv.height);
        closeBitmap(bmp);
        const blob = await encode(cv, type, q / 100);
        const res = { out: blob, name: outName(it.file.name, type, ""), size: `${cv.width}×${cv.height}`, state: "done" as const };
        setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, ...res } : x)));
      } catch {
        setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, state: "error", error: t.convertFailed } : x)));
      }
    }
    setRunning(false);
  }

  const done = items.filter((i) => i.out);
  const pending = items.filter((i) => i.state !== "done").length;
  const downloadAll = async () => {
    if (done.length === 1) return download(done[0].out!, done[0].name!);
    setZipping(true);
    try {
      download(await zipBlobs(done.map((i) => ({ name: i.name!, blob: i.out! }))), "converted-photos.zip");
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <Segmented
          label={t.convertTo}
          showLabel
          value={type}
          onChange={setType}
          options={[
            { value: "image/jpeg", label: "JPG" },
            { value: "image/png", label: "PNG" },
            ...(webp ? [{ value: "image/webp" as Fmt, label: "WebP" }] : []),
          ]}
        />
        {type !== "image/png" && (
          <div className="min-w-56 flex-1">
            <Slider label={t.quality} value={q} onChange={setQ} min={40} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
          </div>
        )}
        <MoreOptions c={c} className="basis-full">
          <Select
            label={t.maxSide}
            value={maxSide}
            onChange={setMaxSide}
            containerClassName="w-44"
            options={[{ value: "0", label: t.original }, ...[4032, 3000, 2048, 1600, 1280].map((v) => ({ value: String(v), label: `${v}px` }))]}
          />
        </MoreOptions>
      </Controls>
      {!items.length && <ImageDrop c={c} t={t} multiple accept={HEIC_ACCEPT} onFiles={add} hint={t.dropHint} />}
      {skipped > 0 && <ErrorText msg={fmt(t.skipped, { n: skipped })} />}
      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text-secondary" aria-live="polite">
              {fmt(t.status, { done: done.length, total: items.length })}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setItems([])} disabled={running}>
                {c.clear}
              </Button>
              {running ? (
                <Button size="sm" variant="ghost" onClick={() => (stop.current = true)}>
                  {t.stop}
                </Button>
              ) : (
                pending > 0 && (
                  <Button size="sm" variant="primary" className="gap-1.5" onClick={convertAll}>
                    <Play size={15} aria-hidden="true" />
                    {fmt(t.convert, { n: pending })}
                  </Button>
                )
              )}
              {done.length > 0 && (
                <Button size="sm" variant={pending ? "secondary" : "primary"} className="gap-1.5" disabled={running} isLoading={zipping} onClick={downloadAll}>
                  <Download size={15} aria-hidden="true" />
                  {done.length > 1 ? t.downloadZip : c.download}
                </Button>
              )}
            </div>
          </div>
          <ul className="panel divide-y divide-border overflow-hidden p-0">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-3">
                {i.out ? <Thumb file={i.out} /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-border bg-surface-section text-[11px] font-semibold text-text-tertiary">HEIC</span>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {i.name ?? i.file.name}
                  </div>
                  <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                    {formatBytes(i.file.size)}
                    {i.out && ` → ${formatBytes(i.out.size)} · ${i.size}`}
                  </div>
                  {i.state === "busy" && <div className="text-xs text-text-tertiary">{c.processing}</div>}
                  <ErrorText msg={i.error} className="mt-0 text-xs" />
                </div>
                <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, i.name!)}>
                  <Download aria-hidden="true" />
                </IconButton>
                <IconButton label={c.remove} variant="ghost" size="sm" disabled={running} onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}>
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <ImageDrop c={c} t={t} multiple compact accept={HEIC_ACCEPT} onFiles={add} />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
