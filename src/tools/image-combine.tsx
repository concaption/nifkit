"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, MoreOptions, download, type ToolProps } from "./kit";
import { usePasteImages } from "./_image/hooks";
import { EXT, encode, imageFiles, makeCanvas, maxPixels, openImage } from "./_image/img";
import { CanvasView, Chips, ColorField, FormatPicker, ImageDrop, Stage } from "./_image/ui";

type Pic = { name: string; img: HTMLImageElement; w: number; h: number; thumb: string };
type Layout = "row" | "column" | "grid";
type Match = "fit" | "none";
type Align = "start" | "center" | "end";

function layout(pics: Pic[], o: { dir: Layout; cols: number; match: Match; align: Align; gap: number; pad: number }) {
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  if (!pics.length) return { W: 1, H: 1, rects };
  const { gap, pad } = o;
  if (o.dir === "row" || o.dir === "column") {
    const row = o.dir === "row";
    // Match: every image scaled to the smallest height (row) or width (column).
    const target = row ? Math.min(...pics.map((p) => p.h)) : Math.min(...pics.map((p) => p.w));
    const sizes = pics.map((p) => (o.match === "fit" ? (row ? { w: (p.w * target) / p.h, h: target } : { w: target, h: (p.h * target) / p.w }) : { w: p.w, h: p.h }));
    const cross = row ? Math.max(...sizes.map((s) => s.h)) : Math.max(...sizes.map((s) => s.w));
    let pos = pad;
    for (const s of sizes) {
      const off = o.align === "start" ? 0 : o.align === "end" ? cross - (row ? s.h : s.w) : (cross - (row ? s.h : s.w)) / 2;
      rects.push(row ? { x: pos, y: pad + off, w: s.w, h: s.h } : { x: pad + off, y: pos, w: s.w, h: s.h });
      pos += (row ? s.w : s.h) + gap;
    }
    const main = pos - gap + pad;
    return row ? { W: main, H: cross + pad * 2, rects } : { W: cross + pad * 2, H: main, rects };
  }
  // Grid: equal cells sized to the median image, each image contained in its cell.
  const cols = Math.max(1, Math.min(o.cols, pics.length));
  const rowsN = Math.ceil(pics.length / cols);
  const cw = [...pics.map((p) => p.w)].sort((a, b) => a - b)[Math.floor(pics.length / 2)];
  const ch = [...pics.map((p) => p.h)].sort((a, b) => a - b)[Math.floor(pics.length / 2)];
  pics.forEach((p, i) => {
    const cx = pad + (i % cols) * (cw + gap),
      cy = pad + Math.floor(i / cols) * (ch + gap);
    const k = o.match === "fit" ? Math.min(cw / p.w, ch / p.h) : Math.min(1, cw / p.w, ch / p.h);
    const w = p.w * k,
      h = p.h * k;
    const ax = o.align === "start" ? 0 : o.align === "end" ? cw - w : (cw - w) / 2;
    const ay = o.align === "start" ? 0 : o.align === "end" ? ch - h : (ch - h) / 2;
    rects.push({ x: cx + ax, y: cy + ay, w, h });
  });
  return { W: pad * 2 + cols * cw + (cols - 1) * gap, H: pad * 2 + rowsN * ch + (rowsN - 1) * gap, rects };
}

function draw(pics: Pic[], L: ReturnType<typeof layout>, s: number, bg: string | null) {
  const cv = makeCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s)));
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, cv.width, cv.height);
  }
  pics.forEach((p, i) => {
    const r = L.rects[i];
    g.drawImage(p.img, r.x * s, r.y * s, r.w * s, r.h * s);
  });
  return cv;
}

export default function ImageCombine({ t, c }: ToolProps) {
  const [pics, setPics] = useState<Pic[]>([]);
  const [dir, setDir] = useState<Layout>("row");
  const [cols, setCols] = useState<number | null>(2);
  const [match, setMatch] = useState<Match>("fit");
  const [align, setAlign] = useState<Align>("center");
  const [gap, setGap] = useState<number | null>(0);
  const [pad, setPad] = useState<number | null>(0);
  const [bg, setBg] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [type, setType] = useState("image/png");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const add = useCallback(async (files: File[]) => {
    const out: Pic[] = [];
    for (const f of imageFiles(files)) {
      try {
        const img = await openImage(f);
        const k = 72 / Math.max(img.naturalWidth, img.naturalHeight);
        const tc = makeCanvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
        tc.getContext("2d")!.drawImage(img, 0, 0, tc.width, tc.height);
        out.push({ name: f.name, img, w: img.naturalWidth, h: img.naturalHeight, thumb: tc.toDataURL() });
      } catch {
        setErr(c.error);
      }
    }
    setPics((cur) => [...cur, ...out]);
  }, [c.error]);
  usePasteImages(add);

  const opts = { dir, cols: cols ?? 2, match, align, gap: gap ?? 0, pad: pad ?? 0 };
  const L = useMemo(() => layout(pics, opts), [pics, dir, cols, match, align, gap, pad]); // eslint-disable-line react-hooks/exhaustive-deps
  const fill = transparent && type !== "image/jpeg" ? null : bg;
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!pics.length) return setPreview(null);
    const id = setTimeout(() => setPreview(draw(pics, L, Math.min(1, 1400 / Math.max(L.W, L.H)), fill)), 20);
    return () => clearTimeout(id);
  }, [pics, L, fill]);

  // Keep the output inside the browser's canvas limit.
  const outScale = Math.min(1, Math.sqrt(maxPixels() / (L.W * L.H)));

  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      const blob = await encode(draw(pics, L, outScale, fill), type, quality / 100, bg);
      download(blob, `combined.${EXT[type]}`);
    } catch (e) {
      setErr(e instanceof Error && e.message === "unsupported" ? t.unsupported : c.error);
    }
    setBusy(false);
  };

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= pics.length) return;
    const n = pics.slice();
    [n[i], n[j]] = [n[j], n[i]];
    setPics(n);
  };

  return (
    <div className="space-y-4">
      <ImageDrop c={c} t={t} multiple onFiles={add} compact={pics.length > 0} sampleCount={3} />
      {pics.length > 0 && (
        <>
          <ul className="flex flex-wrap gap-2">
            {pics.map((p, i) => (
              <li key={i} className="flex items-center gap-1.5 rounded-xl border border-border bg-surface-card p-1.5 shadow-xs">
                <img src={p.thumb} alt="" className="h-10 w-10 rounded-md object-contain" />
                <span className="max-w-28 truncate text-xs text-text-secondary">{p.name}</span>
                <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton label={c.moveDown} size="sm" disabled={i === pics.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden="true" />
                </IconButton>
                <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setPics(pics.filter((_, j) => j !== i))}>
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Controls>
            <div>
              <span className="label">{t.layout}</span>
              <Chips label={t.layout} value={dir} onChange={(v) => setDir(v as Layout)} options={(["row", "column", "grid"] as const).map((v) => ({ value: v, label: t[`l_${v}`] }))} />
            </div>
            {dir === "grid" && <NumberField label={t.columns} value={cols} onChange={setCols} min={1} max={20} className="w-32" />}
            <NumberField label={t.gap} value={gap} onChange={setGap} min={0} max={1000} suffix="px" className="w-32" />
            <MoreOptions c={c} className="basis-full">
            <Select
              label={t.size}
              value={match}
              onChange={(v) => setMatch(v as Match)}
              containerClassName="w-48"
              options={[
                { value: "fit", label: dir === "row" ? t.sameHeight : dir === "column" ? t.sameWidth : t.fillCell },
                { value: "none", label: t.originalSize },
              ]}
            />
            <Select label={t.align} value={align} onChange={(v) => setAlign(v as Align)} containerClassName="w-36" options={(["start", "center", "end"] as const).map((v) => ({ value: v, label: t[`a_${v}`] }))} />
            <NumberField label={t.padding} value={pad} onChange={setPad} min={0} max={1000} suffix="px" className="w-32" />
            <ColorField label={t.background} value={bg} onChange={setBg} />
            <Check label={t.transparent} v={transparent} set={setTransparent} disabled={type === "image/jpeg"} />
            <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} />
            </MoreOptions>
          </Controls>
          <Stage>{preview && <CanvasView source={preview} label={t.preview} />}</Stage>
          <Controls>
            <span className="me-auto self-center text-lg font-semibold text-text-primary tabular-nums" dir="ltr">
              {Math.round(L.W * outScale)} × {Math.round(L.H * outScale)}px
            </span>
            <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {c.download}
            </Button>
          </Controls>
        </>
      )}
      <ErrorText msg={err} />
    </div>
  );
}
