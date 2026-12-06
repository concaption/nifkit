"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Wand2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ColorField, DataTable, ErrorText, Field, MoreOptions, Panel, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { buildZip } from "./_files/archive";
import { dirOf, tick, type Entry } from "./_files/entries";
import { FolderDrop, Progress } from "./_files/ui";
import { sampleImages } from "./_files/sample";
import { decodeImage } from "./_files/image";

type Mode = "none" | "width" | "height" | "fit" | "exact" | "percent";
type Res = { blob: Blob; name: string; w: number; h: number; ow: number; oh: number } | { error: string };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

function toBlob(cv: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

export default function BatchImages({ t, c }: ToolProps) {
  const [items, setItems] = useState<Entry[]>([]);
  const [results, setResults] = useState<Res[]>([]);
  const [mode, setMode] = useState<Mode>("width");
  const [w, setW] = useState<number | null>(1920);
  const [h, setH] = useState<number | null>(1080);
  const [pct, setPct] = useState<number | null>(100);
  const [fit, setFit] = useState("contain");
  const [noUpscale, setNoUpscale] = useState(true);
  const [format, setFormat] = useState("keep");
  const [quality, setQuality] = useState(82);
  const [bg, setBg] = useState("#ffffff");
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [keepFolders, setKeepFolders] = useState(true);
  const [skipBigger, setSkipBigger] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [zipping, setZipping] = useState(false);
  const [avif, setAvif] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 2;
    cv.toBlob((b) => setAvif(b?.type === "image/avif"), "image/avif");
  }, []);
  useEffect(() => setResults([]), [mode, w, h, pct, fit, noUpscale, format, quality, bg, prefix, suffix, skipBigger]);

  const add = (list: Entry[]) => {
    const imgs = list.filter((e) => e.file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif|heic|svg|ico|tiff?)$/i.test(e.file.name));
    setItems((cur) => [...cur, ...imgs]);
    setResults([]);
  };

  const size = (ow: number, oh: number) => {
    let tw = ow,
      th = oh;
    const W = w ?? ow,
      H = h ?? oh;
    if (mode === "width") (tw = W), (th = (oh * W) / ow);
    else if (mode === "height") (th = H), (tw = (ow * H) / oh);
    else if (mode === "fit") {
      const s = Math.min(W / ow, H / oh);
      (tw = ow * s), (th = oh * s);
    } else if (mode === "exact") (tw = W), (th = H);
    else if (mode === "percent") (tw = (ow * (pct ?? 100)) / 100), (th = (oh * (pct ?? 100)) / 100);
    if (noUpscale && mode !== "exact" && (tw > ow || th > oh)) (tw = ow), (th = oh);
    return [Math.max(1, Math.round(tw)), Math.max(1, Math.round(th))];
  };

  const one = async (e: Entry): Promise<Res> => {
    let bmp: ImageBitmap;
    try {
      bmp = await decodeImage(e.file);
    } catch {
      return { error: t.cannotRead };
    }
    const ow = bmp.width,
      oh = bmp.height;
    const [tw, th] = size(ow, oh);
    const inType = EXT[e.file.type] ? e.file.type : "image/png";
    const type = format === "keep" ? inType : format;
    const cv = document.createElement("canvas");
    cv.width = tw;
    cv.height = th;
    const ctx = cv.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    if (type === "image/jpeg") {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, tw, th);
    }
    if (mode === "exact" && fit !== "stretch") {
      const s = fit === "cover" ? Math.max(tw / ow, th / oh) : Math.min(tw / ow, th / oh);
      const dw = ow * s,
        dh = oh * s;
      // Letterbox padding stays transparent for PNG/WebP/AVIF and uses the background colour for JPG.
      ctx.drawImage(bmp, (tw - dw) / 2, (th - dh) / 2, dw, dh);
    } else ctx.drawImage(bmp, 0, 0, tw, th);
    bmp.close();
    let blob = await toBlob(cv, type, quality / 100);
    let outType = blob.type || type;
    if (skipBigger && blob.size >= e.file.size && tw === ow && th === oh && outType === e.file.type) {
      blob = e.file;
      outType = e.file.type;
    }
    const folder = keepFolders ? dirOf(e.path) : "";
    const name = `${folder ? folder + "/" : ""}${prefix}${baseName(e.file.name)}${suffix}.${EXT[outType] ?? "png"}`;
    return { blob, name, w: tw, h: th, ow, oh };
  };

  const run = async () => {
    stop.current = false;
    setProgress(0);
    const out: Res[] = [];
    for (let i = 0; i < items.length; i++) {
      if (stop.current) break;
      out.push(await one(items[i]));
      setProgress(((i + 1) / items.length) * 100);
      if (i % 4 === 3) {
        setResults([...out]);
        await tick();
      }
    }
    setResults(out);
    setProgress(null);
  };

  const ok = results.filter((r): r is Extract<Res, { blob: Blob }> => "blob" in r);
  const before = items.slice(0, results.length).reduce((a, e, i) => a + ("blob" in (results[i] ?? {}) ? e.file.size : 0), 0);
  const after = ok.reduce((a, r) => a + r.blob.size, 0);
  const dupNames = useMemo(() => {
    const seen = new Map<string, number>();
    return ok.map((r) => {
      const n = seen.get(r.name) ?? 0;
      seen.set(r.name, n + 1);
      return n ? r.name.replace(/(\.[^.]+)$/, `-${n + 1}$1`) : r.name;
    });
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

  const zipAll = async () => {
    setZipping(true);
    try {
      download(await buildZip(ok.map((r, i) => ({ path: dupNames[i], data: r.blob })), { level: 0 }), "images.zip");
    } finally {
      setZipping(false);
    }
  };

  const fmtOptions = [
    { value: "keep", label: t.keepFormat },
    { value: "image/jpeg", label: "JPG" },
    { value: "image/png", label: "PNG" },
    { value: "image/webp", label: "WebP" },
    ...(avif ? [{ value: "image/avif", label: "AVIF" }] : []),
  ];
  const lossy = format === "image/jpeg" || format === "image/webp" || format === "image/avif" || (format === "keep" && items.some((e) => /jpe?g|webp|avif/.test(e.file.type)));

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleImages() }} c={c} onEntries={add} filesLabel={t.addImages} folderLabel={t.addFolder} accept="image/*" hint={t.dropHint} compact={items.length > 0} />

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.resize}
            value={mode}
            onChange={(v) => setMode(v as Mode)}
            containerClassName="w-52"
            options={[
              { value: "none", label: t.modeNone },
              { value: "width", label: t.modeWidth },
              { value: "height", label: t.modeHeight },
              { value: "fit", label: t.modeFit },
              { value: "exact", label: t.modeExact },
              { value: "percent", label: t.modePercent },
            ]}
          />
          {(mode === "width" || mode === "fit" || mode === "exact") && <NumberField label={t.width} value={w} onChange={setW} min={1} max={20000} suffix="px" className="w-44" />}
          {(mode === "height" || mode === "fit" || mode === "exact") && <NumberField label={t.height} value={h} onChange={setH} min={1} max={20000} suffix="px" className="w-44" />}
          {mode === "percent" && <NumberField label={t.scale} value={pct} onChange={setPct} min={1} max={1000} suffix="%" className="w-32" />}
          {mode === "exact" && (
            <Select
              label={t.fitLabel}
              value={fit}
              onChange={setFit}
              containerClassName="w-44"
              options={[
                { value: "contain", label: t.fitContain },
                { value: "cover", label: t.fitCover },
                { value: "stretch", label: t.fitStretch },
              ]}
            />
          )}
          {mode !== "none" && mode !== "exact" && <Check label={t.noUpscale} v={noUpscale} set={setNoUpscale} />}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Select label={t.format} value={format} onChange={setFormat} containerClassName="w-44" options={fmtOptions} />
          {lossy && (
            <div className="min-w-56 max-w-md flex-1">
              <Slider label={t.quality} value={quality} onChange={setQuality} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
            </div>
          )}
        </div>
        <MoreOptions c={c}>
          {(format === "image/jpeg" || (format === "keep" && items.some((e) => e.file.type === "image/jpeg"))) && (
            <ColorField label={t.background} value={bg} onChange={setBg} />
          )}
          <Field label={t.prefix} className="w-40">
            <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} aria-label={t.prefix} dir="auto" />
          </Field>
          <Field label={t.suffix} className="w-40">
            <Input value={suffix} onChange={(e) => setSuffix(e.target.value)} aria-label={t.suffix} dir="auto" placeholder="-min" />
          </Field>
          <Check label={t.keepFolders} v={keepFolders} set={setKeepFolders} />
          <Check label={t.skipBigger} v={skipBigger} set={setSkipBigger} />
        </MoreOptions>
        <div className="flex flex-wrap gap-2">
          <Button variant={ok.length && progress === null ? "secondary" : "primary"} className="gap-1.5" isLoading={progress !== null} disabled={!items.length || progress !== null} onClick={run}>
            <Wand2 size={15} aria-hidden="true" />
            {fmt(t.process, { n: items.length })}
          </Button>
          {progress !== null && (
            <Button variant="secondary" onClick={() => (stop.current = true)}>
              {t.cancel}
            </Button>
          )}
          <Button variant={ok.length && progress === null ? "primary" : "secondary"} className="gap-1.5" isLoading={zipping} disabled={!ok.length || progress !== null} onClick={zipAll}>
            <Download size={15} aria-hidden="true" />
            {t.downloadZip}
          </Button>
          {items.length > 0 && (
            <Button variant="ghost" onClick={() => (setItems([]), setResults([]))}>
              {c.clear}
            </Button>
          )}
        </div>
        {progress !== null && <Progress value={progress} label={`${Math.round(progress)}%`} />}
        {results.some((r) => "error" in r) && <ErrorText msg={t.someFailed} />}
      </Panel>

      {ok.length > 0 && (
        <Stats>
          <Stat label={t.done} value={`${ok.length} / ${items.length}`} />
          <Stat label={t.before} value={formatBytes(before)} />
          <Stat label={t.after} value={formatBytes(after)} />
          <Stat label={t.change} value={before ? `${after <= before ? "-" : "+"}${Math.abs(Math.round((1 - after / before) * 100))}%` : "-"} />
        </Stats>
      )}

      {items.length > 0 && (
        <DataTable
          dense
          hideHeader
          maxHeight="32rem"
          rows={items.slice(0, 1000)}
          columns={[
            {
              key: "file",
              header: "",
              className: "max-w-0 w-full",
              render: (e, i) => {
                const r = results[i];
                return (
                  <>
                    <div className="truncate font-medium" dir="auto" title={e.path}>
                      {r && "blob" in r ? r.name : e.path}
                    </div>
                    <div className="text-xs text-text-secondary tabular-nums">
                      {formatBytes(e.file.size)}
                      {r && "blob" in r && ` → ${formatBytes(r.blob.size)} · ${r.ow}×${r.oh} → ${r.w}×${r.h}`}
                      {r && "error" in r && <span className="text-semantic-error"> · {r.error}</span>}
                    </div>
                  </>
                );
              },
            },
            {
              key: "act",
              header: "",
              width: "6rem",
              className: "px-2",
              render: (_, i) => {
                const r = results[i];
                return (
                  <div className="flex justify-end gap-1">
                    <IconButton label={c.download} variant="secondary" size="sm" disabled={!r || !("blob" in r)} onClick={() => r && "blob" in r && download(r.blob, r.name.split("/").pop()!)}>
                      <Download aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} variant="danger" size="sm" disabled={progress !== null} onClick={() => (setItems(items.filter((_, j) => j !== i)), setResults([]))}>
                      <X aria-hidden="true" />
                    </IconButton>
                  </div>
                );
              },
            },
          ]}
        />
      )}
    </div>
  );
}
