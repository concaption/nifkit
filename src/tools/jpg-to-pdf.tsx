"use client";
// JPG to PDF: drop or snap photos, reorder (drag or arrows), rotate, then one PDF with a live page
// preview. Page size, orientation, margins, 1-9 photos per page (ID card front and back on one page),
// fit or fill, quality (to keep the file small) and grey scans in a settings sidebar.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, ImagePlus, RotateCw, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ErrorText, FileDrop, FileResult, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps, useRecordFiles } from "./kit";
import { sampleImages } from "./_pdf/sample";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { buildPdfs, layoutPages, thumbOf, type Fit, type PageSize, type Photo, type Quality } from "./_pdf-3/photos";

type Settings = { size: PageSize; orient: "auto" | "portrait" | "landscape"; margin: string; perPage: string; fit: Fit; quality: Quality; gray: boolean; split: boolean };
const DEFAULTS: Settings = { size: "a4", orient: "auto", margin: "small", perPage: "1", fit: "contain", quality: "high", gray: false, split: false };
const MARGIN: Record<string, number> = { none: 0, small: 18, large: 42 };
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif";
let ids = 0;

export default function JpgToPdf({ t, c }: ToolProps) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [s, set, reset, changed] = useStoredSettings("jpg-to-pdf", DEFAULTS);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ blob: Blob; filename: string; count: number } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const more = useRef<HTMLInputElement>(null);
  const live = useRef(photos);
  live.current = photos;
  useEffect(() => () => live.current.forEach((p) => URL.revokeObjectURL(p.thumb)), []);
  const camera = useRef<HTMLInputElement>(null);
  // Camera shots are recorded like dropped photos; the FileDrop below restores them after a reload.
  const record = useRecordFiles();

  const opts = useMemo(() => ({ size: s.size, orient: s.orient, margin: MARGIN[s.margin] ?? 18, perPage: +s.perPage, fit: s.fit, quality: s.quality, gray: s.gray }), [s]);
  const pages = useMemo(() => (photos.length ? layoutPages(photos, opts) : []), [photos, opts]);
  // Any change makes the last PDF stale.
  useEffect(() => setResult(null), [photos, opts, s.split, name]);

  const add = async (files: File[]) => {
    setErr("");
    const imgs = files.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name));
    if (!imgs.length) return setErr(t.notImages);
    const added: Photo[] = [];
    for (const [k, file] of imgs.entries()) {
      setBusy(fmt(t.reading, { n: k + 1, total: imgs.length }));
      try {
        const th = await thumbOf(file, 0);
        added.push({ id: ++ids, file, w: th.w, h: th.h, rot: 0, thumb: th.url });
      } catch {
        setErr(fmt(t.cantRead, { name: file.name }));
      }
    }
    setBusy("");
    setPhotos((p) => [...p, ...added]);
    if (!name && imgs[0]) setName(imgs.length === 1 ? imgs[0].name.replace(/\.[^.]+$/, "") : "");
  };
  const rotate = async (id: number) => {
    const p = live.current.find((x) => x.id === id);
    if (!p) return;
    const rot = (p.rot + 90) % 360;
    const th = await thumbOf(p.file, rot);
    URL.revokeObjectURL(p.thumb);
    setPhotos((list) => list.map((x) => (x.id === id ? { ...x, rot, w: th.w, h: th.h, thumb: th.url } : x)));
  };
  const remove = (id: number) =>
    setPhotos((list) => {
      const p = list.find((x) => x.id === id);
      if (p) URL.revokeObjectURL(p.thumb);
      return list.filter((x) => x.id !== id);
    });
  const move = (from: number, to: number) =>
    setPhotos((list) => {
      if (to < 0 || to >= list.length || from === to) return list;
      const next = [...list];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  const sortByName = () => setPhotos((list) => [...list].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })));
  const clear = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.thumb));
    setPhotos([]);
    setName("");
  };

  const create = async () => {
    setErr("");
    try {
      const blobs = await buildPdfs(photos, opts, s.split, (n, total) => setBusy(fmt(t.adding, { n, total })));
      const base = (name.trim() || "photos").replace(/[\\/:*?"<>|]+/g, "-");
      if (blobs.length === 1) setResult({ blob: blobs[0], filename: `${base}.pdf`, count: 1 });
      else {
        setBusy(t.zipping);
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        blobs.forEach((b, i) => zip.file(`${base}-${String(i + 1).padStart(2, "0")}.pdf`, b));
        setResult({ blob: await zip.generateAsync({ type: "blob" }), filename: `${base}.zip`, count: blobs.length });
      }
    } catch {
      setErr(t.failed);
    }
    setBusy("");
  };

  const input = (
    <input
      ref={camera}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      onChange={(e) => {
        const f = record(e.target.files);
        e.target.value = "";
        if (f.length) void add(f);
      }}
    />
  );

  if (!photos.length)
    return (
      <div className="space-y-3">
        <FileDrop accept={ACCEPT} multiple onFiles={add} c={c} hint={t.hint} sample={() => sampleImages(4)} />
        <div className="flex justify-center sm:hidden">
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => camera.current?.click()}>
            <Camera size={16} aria-hidden="true" />
            {t.takePhoto}
          </Button>
        </div>
        {input}
        {busy && <p className="text-sm text-text-secondary" aria-live="polite">{busy}</p>}
        <ErrorText msg={err} />
      </div>
    );

  const totalBytes = photos.reduce((n, p) => n + p.file.size, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {/* Photos strip */}
        <section
          aria-label={t.photos}
          className="panel space-y-3"
          onDragOver={(e) => {
            if (drag === null && e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            if (drag !== null || !e.dataTransfer.files.length) return;
            e.preventDefault();
            void add([...e.dataTransfer.files]);
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{fmt(t.photosCount, { n: photos.length })}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={sortByName}>
                {t.sortName}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={clear}>
                {t.clear}
              </Button>
            </div>
          </div>
          <ol className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5">
            {photos.map((p, i) => (
              <li
                key={p.id}
                draggable
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onDragOver={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  setOver(i);
                }}
                onDragLeave={() => setOver((o) => (o === i ? null : o))}
                onDrop={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  move(drag, i);
                  setDrag(null);
                  setOver(null);
                }}
                onDragEnd={() => (setDrag(null), setOver(null))}
                className={cn(
                  "group relative cursor-grab overflow-hidden rounded-xl border bg-surface-section transition-[border-color,box-shadow,opacity] duration-150 active:cursor-grabbing",
                  over === i && drag !== i ? "border-brand-primary shadow-[0_0_0_2px_rgb(var(--fx-brand-primary)/0.25)]" : "border-border",
                  drag === i && "opacity-40",
                )}
              >
                <div className="flex aspect-square items-center justify-center p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumb} alt={p.file.name} className="max-h-full max-w-full rounded-md object-contain shadow-sm" draggable={false} />
                </div>
                <span className="absolute top-1.5 start-1.5 rounded-md bg-black/60 px-1.5 text-[11px] font-semibold text-white tabular-nums">{i + 1}</span>
                <div className="flex items-center justify-between gap-0.5 border-t border-border bg-surface-card px-1 py-0.5">
                  <IconButton label={t.moveEarlier} size="sm" onClick={() => move(i, i - 1)} disabled={i === 0}>
                    <ArrowLeft size={14} className="rtl:rotate-180" />
                  </IconButton>
                  <IconButton label={t.rotate} size="sm" onClick={() => rotate(p.id)}>
                    <RotateCw size={14} />
                  </IconButton>
                  <IconButton label={t.remove} size="sm" onClick={() => remove(p.id)}>
                    <X size={14} />
                  </IconButton>
                  <IconButton label={t.moveLater} size="sm" onClick={() => move(i, i + 1)} disabled={i === photos.length - 1}>
                    <ArrowRight size={14} className="rtl:rotate-180" />
                  </IconButton>
                </div>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => more.current?.click()}
                className="grid h-full min-h-32 w-full place-items-center rounded-xl border-2 border-dashed border-border p-3 text-sm text-text-secondary transition hover:border-brand-primary hover:text-brand-primary"
              >
                <span className="space-y-1.5 text-center">
                  <ImagePlus size={22} aria-hidden="true" className="mx-auto" />
                  <span className="block font-medium">{t.addPhotos}</span>
                </span>
              </button>
              <input
                ref={more}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                onChange={(e) => {
                  const f = record(e.target.files);
                  e.target.value = "";
                  if (f.length) void add(f);
                }}
              />
            </li>
          </ol>
          <div className="flex flex-wrap gap-2 sm:hidden">
            <Button type="button" variant="secondary" className="gap-1.5 sm:hidden" onClick={() => camera.current?.click()}>
              <Camera size={16} aria-hidden="true" />
              {t.takePhoto}
            </Button>
          </div>
          {input}
          <p className="text-xs text-text-tertiary">{t.dragHint}</p>
        </section>

        {/* Create */}
        <div className="panel flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-48">
            <Input label={t.fileName} value={name} placeholder="photos" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && create()} />
          </div>
          <Button type="button" variant="primary" onClick={create} isLoading={!!busy} disabled={!!busy}>
            {s.split ? fmt(t.createMany, { n: pages.length }) : t.create}
          </Button>
        </div>
        {busy && <p className="text-sm text-text-secondary" aria-live="polite">{busy}</p>}
        <ErrorText msg={err} />
        {result && <FileResult c={c} blob={result.blob} filename={result.filename} before={totalBytes} />}

        <Stats>
          <Stat label={t.photos} value={photos.length} />
          <Stat label={t.pages} value={pages.length} />
          <Stat label={t.imagesSize} value={formatBytes(totalBytes)} />
          <Stat label={t.pageSizeLabel} value={s.size === "fit" ? t.sizeFit : s.size.toUpperCase()} />
        </Stats>

        {/* Page preview */}
        <section aria-label={t.preview} className="space-y-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-section p-3 sm:grid-cols-3">
            {pages.slice(0, 24).map((pg, k) => (
              <figure key={k} className="space-y-1">
                <div className="relative w-full overflow-hidden rounded-sm bg-white shadow-card ring-1 ring-black/5" style={{ aspectRatio: `${pg.w} / ${pg.h}` }}>
                  {pg.items.map((it) => (
                    <div key={it.photo.id} className="absolute overflow-hidden" style={{ left: `${(it.cell.x / pg.w) * 100}%`, top: `${(it.cell.y / pg.h) * 100}%`, width: `${(it.cell.w / pg.w) * 100}%`, height: `${(it.cell.h / pg.h) * 100}%` }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={it.photo.thumb}
                        alt=""
                        className={cn("absolute max-w-none", s.gray && "grayscale")}
                        style={{ left: `${((it.img.x - it.cell.x) / it.cell.w) * 100}%`, top: `${((it.img.y - it.cell.y) / it.cell.h) * 100}%`, width: `${(it.img.w / it.cell.w) * 100}%`, height: `${(it.img.h / it.cell.h) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>
                <figcaption className="text-center text-xs text-text-tertiary">{fmt(t.pageN, { n: k + 1 })}</figcaption>
              </figure>
            ))}
          </div>
          {pages.length > 24 && <p className="text-xs text-text-tertiary">{fmt(t.morePages, { n: pages.length - 24 })}</p>}
        </section>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset}>
        <Group title={t.pageGroup}>
          <Select
            label={t.pageSizeLabel}
            value={s.size}
            onChange={(v) => set({ size: v as PageSize })}
            options={[
              { value: "a4", label: "A4", description: "210 x 297 mm" },
              { value: "letter", label: "Letter", description: "8.5 x 11 in" },
              { value: "legal", label: "Legal", description: "8.5 x 14 in" },
              { value: "a5", label: "A5", description: "148 x 210 mm" },
              { value: "fit", label: t.sizeFit, description: t.sizeFitHint },
            ]}
          />
          {s.size !== "fit" && (
            <div className="space-y-1.5">
              <span className="label">{t.orientation}</span>
              <Segmented
                label={t.orientation}
                value={s.orient}
                onChange={(v) => set({ orient: v })}
                options={[
                  { value: "auto", label: t.auto },
                  { value: "portrait", label: t.portrait },
                  { value: "landscape", label: t.landscape },
                ]}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <span className="label">{t.margin}</span>
            <Segmented
              label={t.margin}
              value={s.margin}
              onChange={(v) => set({ margin: v })}
              options={[
                { value: "none", label: t.marginNone },
                { value: "small", label: t.marginSmall },
                { value: "large", label: t.marginLarge },
              ]}
            />
          </div>
        </Group>
        <Group title={t.layoutGroup}>
          {s.size !== "fit" && (
            <div className="space-y-1.5">
              <span className="label">{t.perPage}</span>
              <Segmented label={t.perPage} value={s.perPage} onChange={(v) => set({ perPage: v })} options={["1", "2", "4", "6", "9"].map((v) => ({ value: v, label: v }))} />
              <p className="text-xs text-text-tertiary">{t.perPageHint}</p>
            </div>
          )}
          <div className="space-y-1.5">
            <span className="label">{t.fitLabel}</span>
            <Segmented
              label={t.fitLabel}
              value={s.fit}
              onChange={(v) => set({ fit: v })}
              options={[
                { value: "contain", label: t.fitWhole },
                { value: "cover", label: t.fitFill },
              ]}
            />
          </div>
        </Group>
        <Group title={t.fileGroup}>
          <Select
            label={t.quality}
            value={s.quality}
            onChange={(v) => set({ quality: v as Quality })}
            options={[
              { value: "original", label: t.qOriginal, description: t.qOriginalHint },
              { value: "high", label: t.qHigh, description: t.qHighHint },
              { value: "medium", label: t.qMedium, description: t.qMediumHint },
              { value: "small", label: t.qSmall, description: t.qSmallHint },
            ]}
          />
          <Toggle label={t.gray} hint={t.grayHint} v={s.gray} set={(v) => set({ gray: v })} />
          <Toggle label={t.split} hint={t.splitHint} v={s.split} set={(v) => set({ split: v })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
