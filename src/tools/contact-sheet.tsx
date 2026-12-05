"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ErrorText, Field, Panel, download, fmt, type ToolProps, MoreOptions } from "./kit";
import { buildZip } from "./_files/archive";
import { tick, type Entry } from "./_files/entries";
import { FolderDrop, Progress } from "./_files/ui";
import { sampleImages } from "./_files/sample";
import { decodeImage } from "./_files/image";

type Thumb = { name: string; w: number; h: number; mtime: number; bmp: ImageBitmap | null };
const THUMB_MAX = 640;
const MAX_PIXELS = 16_000_000;

async function makeThumb(e: Entry): Promise<Thumb> {
  try {
    const src = await decodeImage(e.file);
    const w = src.width,
      h = src.height;
    const s = Math.min(1, THUMB_MAX / Math.max(w, h));
    if (s === 1) return { name: e.file.name, w, h, mtime: e.file.lastModified, bmp: src };
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w * s));
    cv.height = Math.max(1, Math.round(h * s));
    const ctx = cv.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
    src.close();
    return { name: e.file.name, w, h, mtime: e.file.lastModified, bmp: await createImageBitmap(cv) };
  } catch {
    return { name: e.file.name, w: 0, h: 0, mtime: e.file.lastModified, bmp: null };
  }
}

function ellipsize(ctx: CanvasRenderingContext2D, s: string, max: number) {
  if (ctx.measureText(s).width <= max) return s;
  let lo = 0,
    hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + "…").width <= max) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, lo) + "…";
}

export default function ContactSheet({ t, c }: ToolProps) {
  const [thumbs, setThumbs] = useState<Thumb[]>([]);
  const [loading, setLoading] = useState<number | null>(null);
  const [cols, setCols] = useState<number | null>(5);
  const [cell, setCell] = useState<number | null>(240);
  const [aspect, setAspect] = useState("1");
  const [fit, setFit] = useState("contain");
  const [gap, setGap] = useState<number | null>(12);
  const [pad, setPad] = useState<number | null>(32);
  const [bg, setBg] = useState("#ffffff");
  const [fg, setFg] = useState("#333333");
  const [caption, setCaption] = useState("name");
  const [fontSize, setFontSize] = useState<number | null>(13);
  const [title, setTitle] = useState("");
  const [perPage, setPerPage] = useState<number | null>(0);
  const [sort, setSort] = useState("added");
  const [format, setFormat] = useState("png");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);

  const live = useRef<Thumb[]>([]);
  live.current = thumbs;
  useEffect(() => () => live.current.forEach((x) => x.bmp?.close()), []);

  const add = async (list: Entry[]) => {
    const imgs = list.filter((e) => e.file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(e.file.name));
    if (!imgs.length) return;
    setLoading(0);
    const out: Thumb[] = [];
    for (let i = 0; i < imgs.length; i++) {
      out.push(await makeThumb(imgs[i]));
      setLoading(((i + 1) / imgs.length) * 100);
      if (i % 4 === 3) await tick();
    }
    setThumbs((cur) => [...cur, ...out]);
    setLoading(null);
  };

  const ordered = useMemo(() => {
    const list = thumbs.filter((x) => x.bmp);
    if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (sort === "date") return [...list].sort((a, b) => a.mtime - b.mtime);
    return list;
  }, [thumbs, sort]);

  const L = useMemo(() => {
    const C = Math.max(1, Math.min(30, cols ?? 5));
    const cw = Math.max(40, Math.min(THUMB_MAX, cell ?? 240));
    const ch = Math.round(cw / (+aspect || 1));
    const g = Math.max(0, gap ?? 0);
    const p = Math.max(0, pad ?? 0);
    const fs = Math.max(8, Math.min(48, fontSize ?? 13));
    const lines = caption === "none" ? 0 : caption === "both" ? 2 : 1;
    const capH = lines ? Math.round(fs * 1.4 * lines + fs * 0.5) : 0;
    const headH = title.trim() ? Math.round(fs * 2.6) : 0;
    const perRows = perPage && perPage > 0 ? perPage : Math.max(1, Math.ceil(ordered.length / C));
    const perCount = perRows * C;
    const pages = Math.max(1, Math.ceil(ordered.length / perCount));
    const W = p * 2 + C * cw + (C - 1) * g;
    const H = p * 2 + headH + perRows * (ch + capH) + (perRows - 1) * g;
    return { C, cw, ch, g, p, fs, capH, headH, perRows, perCount, pages, W, H };
  }, [cols, cell, aspect, gap, pad, fontSize, caption, title, perPage, ordered.length]);
  const tooBig = L.W * L.H > MAX_PIXELS;

  const draw = (cv: HTMLCanvasElement, pi: number) => {
    cv.width = L.W;
    cv.height = L.H;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.imageSmoothingQuality = "high";
    const font = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    if (L.headH) {
      ctx.fillStyle = fg;
      ctx.font = `600 ${Math.round(L.fs * 1.5)}px ${font}`;
      ctx.textBaseline = "middle";
      const label = L.pages > 1 ? `${title.trim()}  (${pi + 1}/${L.pages})` : title.trim();
      ctx.fillText(ellipsize(ctx, label, L.W - L.p * 2), L.p, L.p + L.headH / 2 - L.fs * 0.3);
    }
    const items = ordered.slice(pi * L.perCount, (pi + 1) * L.perCount);
    items.forEach((it, i) => {
      const r = Math.floor(i / L.C),
        col = i % L.C;
      const x = L.p + col * (L.cw + L.g);
      const y = L.p + L.headH + r * (L.ch + L.capH + L.g);
      const bw = it.bmp!.width,
        bh = it.bmp!.height;
      const s = fit === "cover" ? Math.max(L.cw / bw, L.ch / bh) : Math.min(L.cw / bw, L.ch / bh);
      const dw = bw * s,
        dh = bh * s;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, L.cw, L.ch);
      ctx.clip();
      ctx.drawImage(it.bmp!, x + (L.cw - dw) / 2, y + (L.ch - dh) / 2, dw, dh);
      ctx.restore();
      if (L.capH) {
        ctx.fillStyle = fg;
        ctx.textBaseline = "top";
        ctx.textAlign = "center";
        ctx.font = `${L.fs}px ${font}`;
        const cx = x + L.cw / 2;
        const ty = y + L.ch + L.fs * 0.35;
        if (caption === "name" || caption === "both") ctx.fillText(ellipsize(ctx, it.name, L.cw), cx, ty);
        const dims = `${it.w} × ${it.h}`;
        if (caption === "dims") ctx.fillText(dims, cx, ty);
        if (caption === "both") {
          ctx.globalAlpha = 0.7;
          ctx.fillText(dims, cx, ty + L.fs * 1.4);
          ctx.globalAlpha = 1;
        }
        if (caption === "index") ctx.fillText(String(pi * L.perCount + i + 1), cx, ty);
        ctx.textAlign = "start";
      }
    });
  };

  useEffect(() => {
    if (page >= L.pages) setPage(0);
  }, [L.pages, page]);
  useEffect(() => {
    if (!preview.current || !ordered.length || tooBig) return;
    const id = setTimeout(() => preview.current && draw(preview.current, Math.min(page, L.pages - 1)), 80);
    return () => clearTimeout(id);
  }); // redraw after every render; cheap with cached thumbnails

  const exportAll = async () => {
    setExporting(true);
    try {
      const cv = document.createElement("canvas");
      const blobs: Blob[] = [];
      const type = format === "jpg" || format === "pdf" ? "image/jpeg" : "image/png";
      for (let i = 0; i < L.pages; i++) {
        draw(cv, i);
        blobs.push(await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, 0.92)));
        await tick();
      }
      if (format === "pdf") {
        const { PDFDocument } = await import("pdf-lib");
        const doc = await PDFDocument.create();
        for (const b of blobs) {
          const img = await doc.embedJpg(await b.arrayBuffer());
          const pg = doc.addPage([L.W * 0.75, L.H * 0.75]);
          pg.drawImage(img, { x: 0, y: 0, width: L.W * 0.75, height: L.H * 0.75 });
        }
        download(new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), "contact-sheet.pdf");
      } else if (blobs.length === 1) download(blobs[0], `contact-sheet.${format}`);
      else download(await buildZip(blobs.map((b, i) => ({ path: `contact-sheet-${String(i + 1).padStart(2, "0")}.${format}`, data: b })), { level: 0 }), "contact-sheets.zip");
    } finally {
      setExporting(false);
    }
  };

  const failed = thumbs.length - thumbs.filter((x) => x.bmp).length;

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleImages() }} c={c} onEntries={add} filesLabel={t.addImages} folderLabel={t.addFolder} accept="image/*" hint={t.dropHint} compact={thumbs.length > 0} />
      {loading !== null && <Progress value={loading} label={t.loading} />}
      {failed > 0 && <ErrorText msg={fmt(t.failed, { n: failed })} />}

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <NumberField label={t.columns} value={cols} onChange={setCols} min={1} max={30} className="w-28" />
          <Select
            label={t.cellShape}
            value={aspect}
            onChange={setAspect}
            containerClassName="w-40"
            options={[
              { value: "1", label: t.square },
              { value: "1.3333", label: "4:3" },
              { value: "1.5", label: "3:2" },
              { value: "1.7778", label: "16:9" },
              { value: "0.6667", label: t.portrait },
            ]}
          />
          <Field label={t.title} className="min-w-48 flex-1">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label={t.title} dir="auto" />
          </Field>
        </div>
        <MoreOptions c={c}>
          <NumberField label={t.cellWidth} value={cell} onChange={setCell} min={40} max={THUMB_MAX} step={10} suffix="px" className="w-40" />
          <Select
            label={t.fit}
            value={fit}
            onChange={setFit}
            containerClassName="w-40"
            options={[
              { value: "contain", label: t.fitContain },
              { value: "cover", label: t.fitCover },
            ]}
          />
          <NumberField label={t.gap} value={gap} onChange={setGap} min={0} max={200} suffix="px" className="w-36" />
          <NumberField label={t.margin} value={pad} onChange={setPad} min={0} max={400} suffix="px" className="w-36" />
          <Select
            label={t.caption}
            value={caption}
            onChange={setCaption}
            containerClassName="w-48"
            options={[
              { value: "name", label: t.capName },
              { value: "both", label: t.capBoth },
              { value: "dims", label: t.capDims },
              { value: "index", label: t.capIndex },
              { value: "none", label: t.capNone },
            ]}
          />
          <NumberField label={t.fontSize} value={fontSize} onChange={setFontSize} min={8} max={48} suffix="px" className="w-32" />
          <Field label={t.background}>
            <input type="color" className="color-input" value={bg} onChange={(e) => setBg(e.target.value)} aria-label={t.background} />
          </Field>
          <Field label={t.textColor}>
            <input type="color" className="color-input" value={fg} onChange={(e) => setFg(e.target.value)} aria-label={t.textColor} />
          </Field>
          <NumberField label={t.rowsPerPage} value={perPage} onChange={setPerPage} min={0} max={200} className="w-36" hint={t.rowsHint} />
          <Select
            label={t.order}
            value={sort}
            onChange={setSort}
            containerClassName="w-40"
            options={[
              { value: "added", label: t.orderAdded },
              { value: "name", label: t.orderName },
              { value: "date", label: t.orderDate },
            ]}
          />
        </MoreOptions>
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.format}
            value={format}
            onChange={setFormat}
            containerClassName="w-32"
            options={[
              { value: "png", label: "PNG" },
              { value: "jpg", label: "JPG" },
              { value: "pdf", label: "PDF" },
            ]}
          />
          <Button variant="primary" className="gap-1.5" isLoading={exporting} disabled={!ordered.length || tooBig || exporting} onClick={exportAll}>
            <Download size={15} aria-hidden="true" />
            {L.pages > 1 && format !== "pdf" ? fmt(t.downloadPages, { n: L.pages }) : c.download}
          </Button>
          {thumbs.length > 0 && (
            <Button variant="ghost" onClick={() => (thumbs.forEach((x) => x.bmp?.close()), setThumbs([]))}>
              {c.clear}
            </Button>
          )}
        </div>
      </Panel>

      {ordered.length > 0 && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
            <span className="tabular-nums" dir="ltr">
              {L.W} × {L.H} px
            </span>
            <span>· {fmt(t.imagesCount, { n: ordered.length })}</span>
            {L.pages > 1 && (
              <span className="ms-auto flex items-center gap-1">
                <IconButton label={t.prevPage} variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
                </IconButton>
                <span className="tabular-nums">{fmt(t.pageOf, { n: page + 1, total: L.pages })}</span>
                <IconButton label={t.nextPage} variant="secondary" size="sm" disabled={page >= L.pages - 1} onClick={() => setPage(page + 1)}>
                  <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
                </IconButton>
              </span>
            )}
          </div>
          {tooBig ? (
            <ErrorText msg={t.tooBig} />
          ) : (
            <div className="overflow-auto rounded-xl border border-border bg-surface-section p-2">
              <canvas ref={preview} className="mx-auto block h-auto max-w-full shadow-xs" aria-label={t.previewLabel} />
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
