"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, download, ErrorText, FileResult, fmt, formatBytes, MoreOptions, PresetCards, Presets, Segmented, usePresets, type ToolProps } from "./kit";
import { canEncode, closeBitmap, dims, encode, isImageFile, makeCanvas, openBitmap, outName, sampleLandscape, yieldUI, zipBlobs } from "./_image-3/img";
import { BeforeAfter, Chips, ImageDrop, Stage, Thumb, useObjectUrl } from "./_image-3/ui";

type Unit = "KB" | "MB";
type Fmt = "image/jpeg" | "image/webp" | "image/png";
type Res = { blob: Blob; name: string; w: number; h: number; quality: number | null; hit: boolean };
type Item = { id: number; file: File; res?: Res; error?: string };

// 1 KB = 1,000 bytes: a file under 100,000 bytes is under "100 KB" whichever way a form counts.
const UNIT_BYTES: Record<Unit, number> = { KB: 1000, MB: 1000 * 1000 };
const PRESETS = ["20", "50", "100", "200", "500", "1000", "2000"];

let nextId = 1;

/**
 * Hit a byte budget: binary-search the encoder quality, and when even the lowest acceptable quality
 * is too big, shrink the dimensions by the square root of the overshoot and search again.
 */
async function compressTo(file: File, target: number, type: Fmt, allowResize: boolean, minQ: number, cancelled: () => boolean): Promise<Res> {
  const src = await openBitmap(file);
  const { w: W, h: H } = dims(src);
  try {
    let scale = 1;
    type Try = { blob: Blob; q: number | null; w: number; h: number };
    let best = null as Try | null;
    let smallest = null as Try | null;
    for (let round = 0; round < 12; round++) {
      const w = Math.max(1, Math.round(W * scale));
      const h = Math.max(1, Math.round(H * scale));
      const cv = makeCanvas(w, h);
      const g = cv.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, w, h);
      const keep = (blob: Blob, q: number | null) => {
        if (!smallest || blob.size < smallest.blob.size) smallest = { blob, q, w, h };
        if (blob.size <= target && (!best || (best.w * best.h < w * h || (best.w * best.h === w * h && (best.q ?? 1) < (q ?? 1))))) best = { blob, q, w, h };
      };
      let floorSize: number;
      if (type === "image/png") {
        const b = await encode(cv, type);
        keep(b, null);
        floorSize = b.size;
        if (b.size <= target) break;
      } else {
        const lowQ = allowResize ? minQ : 0.02;
        const low = await encode(cv, type, lowQ);
        keep(low, lowQ);
        floorSize = low.size;
        if (low.size <= target) {
          // Highest quality that still fits.
          let lo = lowQ,
            hi = 0.98;
          const top = await encode(cv, type, hi);
          keep(top, hi);
          if (top.size > target) {
            for (let i = 0; i < 8 && hi - lo > 0.01; i++) {
              if (cancelled()) throw new Error("cancel");
              const mid = (lo + hi) / 2;
              const b = await encode(cv, type, mid);
              keep(b, mid);
              if (b.size <= target) lo = mid;
              else hi = mid;
              await yieldUI();
            }
          }
          break;
        }
      }
      if (!allowResize || cancelled()) break;
      if (w <= 16 || h <= 16) break;
      // Image bytes scale roughly with pixel count; aim a little under.
      scale *= Math.max(0.3, Math.min(0.95, Math.sqrt(target / floorSize) * 0.95));
      await yieldUI();
    }
    const pick = (best ?? smallest) as Try;
    return { blob: pick.blob, name: outName(file.name, type, "-compressed"), w: pick.w, h: pick.h, quality: pick.q, hit: !!best };
  } finally {
    closeBitmap(src);
  }
}

function Row({ it, t, c, onRemove }: { it: Item; t: ToolProps["t"]; c: ToolProps["c"]; onRemove: () => void }) {
  const r = it.res;
  return (
    <li className="flex items-center gap-3 p-3">
      <Thumb file={r?.blob ?? it.file} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-text-primary" dir="auto">
          {r?.name ?? it.file.name}
        </div>
        <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
          {formatBytes(it.file.size)}
          {r && ` → ${formatBytes(r.blob.size)} · ${r.w}×${r.h}`}
          {r?.quality != null && ` · ${Math.round(r.quality * 100)}%`}
        </div>
        {r && !r.hit && <div className="text-xs text-semantic-warning">{t.missed}</div>}
        <ErrorText msg={it.error} className="mt-0 text-xs" />
      </div>
      <IconButton label={c.download} variant="secondary" size="sm" disabled={!r} onClick={() => r && download(r.blob, r.name)}>
        <Download aria-hidden="true" />
      </IconButton>
      <IconButton label={c.remove} variant="ghost" size="sm" onClick={onRemove}>
        <X aria-hidden="true" />
      </IconButton>
    </li>
  );
}

export default function CompressImageToSize({ t, c }: ToolProps) {
  const [amount, setAmount] = useState<number | null>(100);
  const [unit, setUnit] = useState<Unit>("KB");
  const [type, setType] = useState<Fmt>("image/jpeg");
  const [allowResize, setAllowResize] = useState(true);
  const [minQ, setMinQ] = useState("0.4");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [webp, setWebp] = useState(true);
  const run = useRef(0);
  const presets = usePresets(
    [
      { id: "signature", label: t.pSignature, hint: t.pSignatureHint, values: { amount: 20, unit: "KB", type: "image/jpeg" } },
      { id: "passport", label: t.pPassport, hint: t.pPassportHint, values: { amount: 50, unit: "KB", type: "image/jpeg" } },
      { id: "form", label: t.pForm, hint: t.pFormHint, values: { amount: 100, unit: "KB", type: "image/jpeg" } },
      { id: "website", label: t.pWebsite, hint: t.pWebsiteHint, values: { amount: 200, unit: "KB", type: "image/webp" } },
      { id: "email", label: t.pEmail, hint: t.pEmailHint, values: { amount: 1, unit: "MB", type: "image/jpeg" } },
    ],
    { amount: [amount, setAmount], unit: [unit, setUnit], type: [type, setType] },
  );
  useEffect(() => {
    canEncode("image/webp").then(setWebp);
  }, []);

  const target = Math.round((amount ?? 0) * UNIT_BYTES[unit]);
  const add = useCallback((files: File[]) => {
    const list = files.filter(isImageFile);
    if (list.length) setItems((cur) => [...cur, ...list.map((file) => ({ id: nextId++, file }))]);
  }, []);

  const sig = items.map((i) => i.id).join(",");
  useEffect(() => {
    const id = ++run.current;
    if (!items.length || target < 1000) return setBusy(false);
    const cancelled = () => id !== run.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      const next: Item[] = [];
      for (const it of items) {
        try {
          next.push({ ...it, res: await compressTo(it.file, target, type, allowResize, +minQ, cancelled), error: undefined });
        } catch (e) {
          if (cancelled()) return;
          next.push({ ...it, res: undefined, error: e instanceof Error && e.message === "unsupported" ? t.unsupported : t.badImage });
        }
        if (cancelled()) return;
      }
      setItems(next);
      setBusy(false);
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, target, type, allowResize, minQ]);

  const one = items.length === 1 ? items[0] : null;
  const inUrl = useObjectUrl(one?.file);
  const outUrl = useObjectUrl(one?.res?.blob);
  const done = items.filter((i) => i.res);
  const unitLabel = unit === "KB" ? "KB" : "MB";
  const presetValue = unit === "KB" && amount != null && PRESETS.includes(String(amount)) ? String(amount) : unit === "MB" && amount != null && PRESETS.includes(String(amount * 1000)) ? String(amount * 1000) : null;

  const downloadAll = async () => {
    if (done.length === 1) return download(done[0].res!.blob, done[0].res!.name);
    setZipping(true);
    try {
      download(await zipBlobs(done.map((i) => ({ name: i.res!.name, blob: i.res!.blob }))), "compressed-images.zip");
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <div className="w-36">
          <NumberField label={t.target} value={amount} onChange={setAmount} min={unit === "KB" ? 5 : 0.01} max={unit === "KB" ? 100000 : 100} step={unit === "KB" ? 5 : 0.1} allowEmpty suffix={unitLabel} />
        </div>
        <Segmented
          label={t.unit}
          showLabel
          value={unit}
          onChange={(u) => {
            if (u === unit || amount == null) return setUnit(u);
            setAmount(u === "MB" ? Math.round((amount / 1000) * 100) / 100 : Math.round(amount * 1000));
            setUnit(u);
          }}
          options={[
            { value: "KB", label: "KB" },
            { value: "MB", label: "MB" },
          ]}
        />
        <Select
          label={t.format}
          value={type}
          onChange={(v) => setType(v as Fmt)}
          containerClassName="w-44"
          options={[
            { value: "image/jpeg", label: "JPG" },
            ...(webp ? [{ value: "image/webp", label: "WebP" }] : []),
            { value: "image/png", label: t.pngResize },
          ]}
        />
        <div className="basis-full">
          <Chips
            label={t.presets}
            value={presetValue}
            onChange={(v) => {
              const n = +v;
              if (n >= 1000) {
                setUnit("MB");
                setAmount(n / 1000);
              } else {
                setUnit("KB");
                setAmount(n);
              }
            }}
            options={PRESETS.map((p) => ({ value: p, label: +p >= 1000 ? `${+p / 1000} MB` : `${p} KB` }))}
          />
          <p className="mt-2 text-xs text-text-tertiary">{t.kbNote}</p>
        </div>
        <MoreOptions c={c} className="basis-full">
          <Check label={t.allowResize} v={allowResize} set={setAllowResize} />
          <Select
            label={t.minQuality}
            value={minQ}
            onChange={setMinQ}
            containerClassName="w-48"
            disabled={!allowResize || type === "image/png"}
            options={["0.2", "0.3", "0.4", "0.5", "0.6", "0.7"].map((q) => ({ value: q, label: `${Math.round(+q * 100)}%` }))}
          />
          <p className="basis-full text-xs text-text-tertiary">{t.minQualityHint}</p>
        </MoreOptions>
      </Controls>

      {!items.length && <ImageDrop c={c} t={t} multiple onFiles={add} sample={async () => [await sampleLandscape(0, 2400, 1600)]} />}

      {one && (
        <div className="space-y-3">
          <Stage className={cn("transition-opacity", busy && "opacity-70")}>
            {inUrl && outUrl ? (
              <BeforeAfter labels={[t.before, t.after]} before={<img src={inUrl} alt="" className="block h-auto max-h-[60vh] max-w-full" />} after={<img src={outUrl} alt={one.res?.name ?? ""} className="block h-auto max-h-[60vh] max-w-full" />} />
            ) : inUrl ? (
              <img src={inUrl} alt={one.file.name} className="block h-auto max-h-[60vh] max-w-full" />
            ) : null}
          </Stage>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary" aria-live="polite">
            <span className="tabular-nums" dir="ltr">
              {busy
                ? c.processing
                : one.res
                  ? [`${one.res.w}×${one.res.h}`, one.res.quality != null ? fmt(t.qualityUsed, { q: Math.round(one.res.quality * 100) }) : ""].filter(Boolean).join(" · ")
                  : ""}
            </span>
            <IconButton label={c.clear} variant="ghost" size="sm" onClick={() => setItems([])}>
              <X aria-hidden="true" />
            </IconButton>
          </div>
          {one.res && !one.res.hit && <p className="text-sm text-semantic-warning">{t.missed}</p>}
          {one.error ? <ErrorText variant="panel" msg={one.error} className="mt-0" /> : <FileResult c={c} blob={busy ? null : one.res?.blob} filename={one.res?.name ?? ""} before={one.file.size} />}
        </div>
      )}

      {items.length > 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text-secondary" aria-live="polite">
              {busy ? c.processing : fmt(t.fitCount, { n: done.filter((i) => i.res?.hit).length, total: items.length })}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setItems([])}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={busy || !done.length} isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {c.downloadAll}
              </Button>
            </div>
          </div>
          <ul className="panel divide-y divide-border overflow-hidden p-0">
            {items.map((it) => (
              <Row key={it.id} it={it} t={t} c={c} onRemove={() => setItems((cur) => cur.filter((x) => x.id !== it.id))} />
            ))}
          </ul>
        </div>
      )}
      {items.length > 0 && <ImageDrop c={c} t={t} multiple compact onFiles={add} />}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
