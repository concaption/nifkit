"use client";
// Shared shell for the mockup tools: image slots, live preview (downscaled) and a 2x PNG export.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ClipboardCopy, Download, ImagePlus, Trash2 } from "@/components/icons";
import { Controls, ErrorText, FileDrop, baseName, download, fmt, type Common } from "../kit";
import { encodePng, loadImage, type Img } from "./canvas";
import { sampleFile, type SampleKind } from "./sample";

export const IMG_ACCEPT = "image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp,image/svg+xml";

export type Slot = { label: string; optional?: boolean; sample: SampleKind };
export type Render = (imgs: (Img | null)[], s: number) => HTMLCanvasElement;

export const CHECKER = { backgroundImage: "repeating-conic-gradient(#e4e4e7 0 25%, #ffffff 0 50%)", backgroundSize: "16px 16px" };

export function MockupShell({
  t,
  c,
  slots,
  base,
  render,
  deps,
  controls,
  below,
  suffix,
  exportScale = 2,
}: {
  t: Record<string, string>;
  c: Common;
  slots: Slot[];
  /** Design size in units for the current images and options. */
  base: (imgs: (Img | null)[]) => [number, number];
  render: Render;
  deps: unknown[];
  controls: ReactNode;
  below?: ReactNode;
  suffix: string;
  exportScale?: number;
}) {
  const [imgs, setImgs] = useState<(Img | null)[]>(() => slots.map(() => null));
  const [names, setNames] = useState<string[]>(() => slots.map(() => ""));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const pickers = useRef<(HTMLInputElement | null)[]>([]);

  const open = async (i: number, f: File | undefined) => {
    if (!f) return;
    setErr(null);
    try {
      const img = await loadImage(f);
      setImgs((cur) => cur.map((x, k) => (k === i ? img : x)));
      setNames((cur) => cur.map((x, k) => (k === i ? f.name : x)));
    } catch {
      setErr(t.badImage);
    }
  };
  const loadSamples = async () => [await sampleFile(slots[0].sample)];

  const ready = imgs[0] !== null;
  const [bw, bh] = ready ? base(imgs) : [0, 0];

  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => {
      try {
        const s = Math.min(1, 1500 / Math.max(bw, bh));
        const out = render(imgs, s);
        const v = view.current;
        if (!v) return;
        v.width = out.width;
        v.height = out.height;
        const x = v.getContext("2d")!;
        x.clearRect(0, 0, v.width, v.height);
        x.drawImage(out, 0, 0);
        setErr(null);
      } catch (e) {
        setErr(e instanceof Error && e.message ? e.message : c.error);
      }
    }, 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgs, ready, bw, bh, ...deps]);

  const full = async () => {
    await new Promise((r) => setTimeout(r, 20));
    return encodePng(render(imgs, exportScale));
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      download(await full(), `${baseName(names[0] || "mockup")}-${suffix}.png`);
    } catch {
      setErr(t.tooBig);
    }
    setBusy(false);
  };

  const copy = async () => {
    setErr(null);
    try {
      const blob = await full();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    } catch {
      setErr(t.noClipboard);
    }
  };

  return (
    <div className="space-y-4">
      {!ready ? (
        <FileDrop c={c} accept={IMG_ACCEPT} onFiles={(f) => open(0, f[0])} sample={loadSamples} sampleLabel={t.sample} hint={slots[0].label} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="panel space-y-3 lg:sticky lg:top-20">
            <div className="grid place-items-center overflow-auto rounded-xl border border-border bg-surface-section p-3">
              <canvas ref={view} className="block h-auto max-h-[68vh] max-w-full rounded-sm object-contain" style={CHECKER} role="img" aria-label={t.preview} />
            </div>
            <p className="text-xs text-text-secondary tabular-nums" dir="ltr">
              {fmt(t.outputSize, { w: Math.round(bw * exportScale), h: Math.round(bh * exportScale) })}
            </p>
            {below}
          </div>
          <div className="space-y-4">
            <Controls>
              <div className="w-full space-y-2">
                {slots.map((sl, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-xl border border-border p-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-text-secondary">{sl.label}</p>
                      <p className="truncate text-sm text-text-primary">{names[i] || (imgs[i] ? t.sampleName : t.none)}</p>
                    </div>
                    {i > 0 && !imgs[i] && (
                      <Button size="sm" variant="ghost" onClick={async () => open(i, await sampleFile(sl.sample))}>
                        {t.sampleShort}
                      </Button>
                    )}
                    <IconButton size="sm" variant="secondary" label={imgs[i] ? c.change : t.addImage} onClick={() => pickers.current[i]?.click()}>
                      <ImagePlus size={15} />
                    </IconButton>
                    {i > 0 && imgs[i] && (
                      <IconButton size="sm" label={c.remove} onClick={() => (setImgs((cur) => cur.map((x, k) => (k === i ? null : x))), setNames((cur) => cur.map((x, k) => (k === i ? "" : x))))}>
                        <Trash2 size={15} />
                      </IconButton>
                    )}
                    <input ref={(el) => void (pickers.current[i] = el)} type="file" accept={IMG_ACCEPT} hidden onChange={(e) => (open(i, e.target.files?.[0]), (e.target.value = ""))} />
                  </div>
                ))}
              </div>
            </Controls>
            <Controls>{controls}</Controls>
            <Controls>
              <div className="flex w-full flex-wrap gap-2">
                <Button variant="primary" className="flex-1 gap-1.5" isLoading={busy} onClick={save}>
                  <Download size={15} aria-hidden="true" />
                  {t.downloadPng}
                </Button>
                {typeof ClipboardItem !== "undefined" && (
                  <Button variant="secondary" className="gap-1.5" onClick={copy}>
                    <ClipboardCopy size={15} aria-hidden="true" />
                    {t.copyImage}
                  </Button>
                )}
              </div>
            </Controls>
          </div>
        </div>
      )}
      <ErrorText msg={err} />
    </div>
  );
}
