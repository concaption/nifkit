"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Shuffle, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Check, Controls, FileResult, MoreOptions, Panel, Segmented, fmt, type ToolProps, useRecordFiles } from "./kit";
import { LAYOUTS, cellBox, drawCollage, type Cell, type Layout, type Style } from "./_image-3/collage";
import { closeBitmap, dims, encode, isImageFile, makeCanvas, openBitmap, sampleLandscape } from "./_image-3/img";
import { ColorField, ImageDrop } from "./_image-3/ui";

type Img = { id: number; file: File; src: ImageBitmap | HTMLImageElement; w: number; h: number };
const SIZES: Record<string, [number, number]> = {
  square: [2400, 2400],
  portrait: [2000, 2500],
  story: [1080, 1920],
  landscape: [2560, 1440],
  photo: [2400, 1600],
  photoTall: [1600, 2400],
  a4: [2480, 3508],
};
let nextId = 1;

function LayoutIcon({ l, active }: { l: Layout; active: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden="true">
      {l.cells.map((r, i) => (
        <rect key={i} x={r[0] * 40 + 1} y={r[1] * 40 + 1} width={r[2] * 40 - 2} height={r[3] * 40 - 2} rx="1.5" className={active ? "fill-brand-primary" : "fill-text-muted"} opacity={active ? 0.85 : 0.55} />
      ))}
    </svg>
  );
}

const fresh = (n: number, imgs: number): Cell[] => Array.from({ length: n }, (_, i) => ({ img: i < imgs ? i : null, ox: 0, oy: 0, zoom: 1 }));

export default function PhotoCollage({ t, c }: ToolProps) {
  const [imgs, setImgs] = useState<Img[]>([]);
  const [layoutId, setLayoutId] = useState("4g");
  const [cells, setCells] = useState<Cell[]>(fresh(4, 0));
  const [sizeId, setSizeId] = useState("square");
  const [custom, setCustom] = useState<[number | null, number | null]>([2000, 1500]);
  const [st, setSt] = useState<Style>({ spacing: 24, border: true, radius: 0, bg: "#ffffff" });
  const [sel, setSel] = useState<number | null>(null);
  const [type, setType] = useState<"image/png" | "image/jpeg">("image/jpeg");
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: "image/*", multiple: true, restore: (fs) => add(fs, null) });
  const pickFor = useRef<number | null>(null);
  const imgsRef = useRef<Img[]>([]);
  const drag = useRef<{ cell: number; x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);

  const layout = LAYOUTS.find((l) => l.id === layoutId)!;
  const [W, H] = sizeId === "custom" ? [Math.max(200, custom[0] ?? 2000), Math.max(200, custom[1] ?? 1500)] : SIZES[sizeId];
  useEffect(() => () => imgs.forEach((i) => closeBitmap(i.src)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setOut(null), [imgs, layoutId, cells, sizeId, custom, st, type]);

  const pickLayout = (id: string) => {
    const l = LAYOUTS.find((x) => x.id === id)!;
    setLayoutId(id);
    // Keep each cell's photo in order; fill new cells with unused photos.
    setCells((cur) => {
      const used = cur.map((x) => x.img).filter((x): x is number => x != null);
      const rest = imgs.map((_, i) => i).filter((i) => !used.includes(i));
      return l.cells.map((_, i) => cur[i] ?? { img: rest.shift() ?? null, ox: 0, oy: 0, zoom: 1 });
    });
    setSel(null);
  };

  const add = useCallback(
    async (files: File[], into?: number | null) => {
      const loaded: Img[] = [];
      for (const f of files.filter(isImageFile)) {
        try {
          const src = await openBitmap(f);
          loaded.push({ id: nextId++, file: f, src, ...dims(src) });
        } catch {
          /* skip */
        }
      }
      if (!loaded.length) return;
      const base = imgsRef.current.length;
      const all = [...imgsRef.current, ...loaded];
      imgsRef.current = all;
      setImgs(all);
      if (base === 0 && into == null) {
        // First upload: choose a layout with as many cells as photos.
        const want = LAYOUTS.find((l) => l.cells.length === all.length && l.id !== "2v" && l.id !== "3v") ?? LAYOUTS.find((l) => l.cells.length >= all.length) ?? LAYOUTS[LAYOUTS.length - 1];
        setLayoutId(want.id);
        setCells(fresh(want.cells.length, all.length));
        return;
      }
      setCells((cells0) => {
        const next = cells0.map((x) => ({ ...x }));
        const queue = loaded.map((_, i) => base + i);
        if (into != null && next[into]) next[into] = { img: queue.shift()!, ox: 0, oy: 0, zoom: 1 };
        for (const cell of next) if (cell.img == null && queue.length) cell.img = queue.shift()!;
        return next;
      });
    },
    [],
  );

  // Preview render.
  const PREV = 900;
  const pk = Math.min(1, PREV / Math.max(W, H));
  const pw = Math.round(W * pk),
    ph = Math.round(H * pk);
  const images = useMemo(() => imgs.map((i) => ({ src: i.src, w: i.w, h: i.h })), [imgs]);
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(pw * dpr);
    el.height = Math.round(ph * dpr);
    const g = el.getContext("2d")!;
    drawCollage(g, el.width, el.height, layout, cells, images, st, pk * dpr * 1, "rgba(128,128,128,0.18)");
  }, [layout, cells, images, st, pw, ph, pk]);

  // Cell under a client point.
  const cellAt = (x: number, y: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return null;
    const fx = (x - r.left) / r.width,
      fy = (y - r.top) / r.height;
    const i = layout.cells.findIndex((q) => fx >= q[0] && fx <= q[0] + q[2] && fy >= q[1] && fy <= q[1] + q[3]);
    return i < 0 ? null : i;
  };

  async function save() {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 0));
    const full = makeCanvas(W, H);
    drawCollage(full.getContext("2d")!, W, H, layout, cells, images, type === "image/jpeg" && st.bg === "transparent" ? { ...st, bg: "#ffffff" } : st, 1);
    setOut(await encode(full, type, 0.93));
    setBusy(false);
  }

  const selCell = sel != null ? cells[sel] : null;
  const unused = imgs.length - cells.filter((x) => x.img != null).length;

  if (!imgs.length)
    return <ImageDrop c={c} t={t} multiple onFiles={(f) => add(f)} sample={async () => Promise.all([0, 1, 2, 3].map((v) => sampleLandscape(v, 1200, 800)))} />;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="basis-full">
          <span className="label">{t.layout}</span>
          <div role="radiogroup" aria-label={t.layout} className="flex flex-wrap gap-1.5">
            {LAYOUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === layoutId}
                aria-label={fmt(t.layoutCells, { n: l.cells.length })}
                title={fmt(t.layoutCells, { n: l.cells.length })}
                onClick={() => pickLayout(l.id)}
                className={cn(
                  "grid place-items-center rounded-lg border p-1 transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  l.id === layoutId ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover",
                )}
              >
                <LayoutIcon l={l} active={l.id === layoutId} />
              </button>
            ))}
          </div>
        </div>
        <Select
          label={t.canvas}
          value={sizeId}
          onChange={setSizeId}
          containerClassName="w-56"
          options={[...Object.keys(SIZES).map((k) => ({ value: k, label: `${t["size_" + k]} (${SIZES[k][0]}×${SIZES[k][1]})` })), { value: "custom", label: t.size_custom }]}
        />
        {sizeId === "custom" && (
          <>
            <div className="w-32">
              <NumberField label={t.width} value={custom[0]} onChange={(v) => setCustom(([, h]) => [v, h])} min={200} max={8000} allowEmpty suffix="px" />
            </div>
            <div className="w-32">
              <NumberField label={t.height} value={custom[1]} onChange={(v) => setCustom(([w]) => [w, v])} min={200} max={8000} allowEmpty suffix="px" />
            </div>
          </>
        )}
        <div className="w-48">
          <Slider label={t.spacing} value={st.spacing} onChange={(v) => setSt((s) => ({ ...s, spacing: v }))} min={0} max={120} showValue thumbLabel={t.spacing} />
        </div>
        <div className="w-48">
          <Slider label={t.radius} value={st.radius} onChange={(v) => setSt((s) => ({ ...s, radius: v }))} min={0} max={200} showValue thumbLabel={t.radius} />
        </div>
        <MoreOptions c={c} className="basis-full">
          <Check label={t.outerBorder} v={st.border} set={(v) => setSt((s) => ({ ...s, border: v }))} />
          <ColorField label={t.background} value={st.bg === "transparent" ? "#ffffff" : st.bg} onChange={(v) => setSt((s) => ({ ...s, bg: v }))} />
          {type === "image/png" && <Check label={t.transparentBg} v={st.bg === "transparent"} set={(v) => setSt((s) => ({ ...s, bg: v ? "transparent" : "#ffffff" }))} />}
        </MoreOptions>
      </Controls>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)]">
        <div className="min-w-0 space-y-2">
          <div className="flex justify-center rounded-2xl border border-border bg-surface-section p-3">
            <div ref={box} className="relative w-full touch-none select-none" style={{ maxWidth: pw, aspectRatio: `${W} / ${H}` }} dir="ltr">
              <canvas ref={cv} className="block h-full w-full shadow-card" role="img" aria-label={t.preview} />
              {layout.cells.map((r, i) => {
                const b = cellBox(r, W, H, st);
                const empty = cells[i]?.img == null;
                return (
                  <div
                    key={i}
                    role="button"
                    tabIndex={0}
                    aria-label={empty ? t.addToCell : fmt(t.cellLabel, { n: i + 1 })}
                    aria-pressed={sel === i}
                    className={cn("absolute grid cursor-grab place-items-center outline-none active:cursor-grabbing", sel === i && "ring-2 ring-brand-primary", "focus-visible:ring-2 focus-visible:ring-brand-primary")}
                    style={{ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%`, borderRadius: st.radius * pk }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (empty) {
                          pickFor.current = i;
                          picker.current?.click();
                        } else setSel(i);
                      }
                    }}
                    onPointerDown={(e) => {
                      if (empty) return;
                      const cl = cells[i];
                      drag.current = { cell: i, x: e.clientX, y: e.clientY, ox: cl.ox, oy: cl.oy, moved: false };
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (!d || d.cell !== i) return;
                      const el = e.currentTarget.getBoundingClientRect();
                      const dx = e.clientX - d.x,
                        dy = e.clientY - d.y;
                      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
                      const im = imgs[cells[i].img!];
                      // Pan: one cell width of drag moves across the whole overflow.
                      const kx = Math.max(el.width / im.w, el.height / im.h) * cells[i].zoom;
                      const overX = Math.max(1, im.w * kx - el.width),
                        overY = Math.max(1, im.h * kx - el.height);
                      setCells((cur) => cur.map((x, j) => (j === i ? { ...x, ox: Math.max(-1, Math.min(1, d.ox + (2 * dx) / overX)), oy: Math.max(-1, Math.min(1, d.oy + (2 * dy) / overY)) } : x)));
                    }}
                    onPointerUp={(e) => {
                      const d = drag.current;
                      drag.current = null;
                      if (!d) return;
                      if (!d.moved) return setSel(i);
                      const target = cellAt(e.clientX, e.clientY);
                      if (target != null && target !== i) {
                        // Dropped on another cell: swap photos (and undo the pan).
                        setCells((cur) => {
                          const next = cur.map((x) => ({ ...x }));
                          const a = { ...next[i], ox: d.ox, oy: d.oy };
                          next[i] = { ...next[target] };
                          next[target] = a;
                          return next;
                        });
                        setSel(target);
                      }
                    }}
                    onClick={() => {
                      if (empty) {
                        pickFor.current = i;
                        picker.current?.click();
                      }
                    }}
                  >
                    {empty && (
                      <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-card/90 text-text-secondary shadow-xs">
                        <ImagePlus size={18} aria-hidden="true" />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.hint}</p>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            hidden
            multiple
            onChange={(e) => {
              if (e.target.files) add(record(e.target.files), pickFor.current);
              pickFor.current = null;
              e.target.value = "";
            }}
          />
        </div>

        <div className="min-w-0 space-y-4">
          {selCell && sel != null && selCell.img != null && (
            <Panel className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text-primary">{fmt(t.cellLabel, { n: sel + 1 })}</span>
                <IconButton label={t.removeFromCell} variant="ghost" size="sm" onClick={() => setCells((cur) => cur.map((x, j) => (j === sel ? { img: null, ox: 0, oy: 0, zoom: 1 } : x)))}>
                  <X aria-hidden="true" />
                </IconButton>
              </div>
              <Slider label={t.zoom} value={Math.round(selCell.zoom * 100)} onChange={(v) => setCells((cur) => cur.map((x, j) => (j === sel ? { ...x, zoom: v / 100 } : x)))} min={100} max={400} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  pickFor.current = sel;
                  picker.current?.click();
                }}
              >
                {t.replace}
              </Button>
            </Panel>
          )}
          <Panel className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => picker.current?.click()}>
                <ImagePlus size={14} aria-hidden="true" />
                {t.addPhotos}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5"
                onClick={() =>
                  setCells((cur) => {
                    const ids = cur.map((x) => x.img).sort(() => Math.random() - 0.5);
                    return cur.map((x, i) => ({ img: ids[i], ox: 0, oy: 0, zoom: 1 }));
                  })
                }
              >
                <Shuffle size={14} aria-hidden="true" />
                {t.shuffle}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  imgs.forEach((i) => closeBitmap(i.src));
                  imgsRef.current = [];
                  setImgs([]);
                  setCells(fresh(layout.cells.length, 0));
                  setSel(null);
                }}
              >
                {c.clear}
              </Button>
            </div>
            <p className="text-xs text-text-secondary">
              {fmt(t.photoCount, { n: imgs.length, cells: layout.cells.length })}
              {unused > 0 && ` ${fmt(t.unused, { n: unused })}`}
            </p>
          </Panel>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <Segmented
                label={t.format}
                showLabel
                value={type}
                onChange={(v) => {
                  setType(v);
                  if (v === "image/jpeg" && st.bg === "transparent") setSt((s) => ({ ...s, bg: "#ffffff" }));
                }}
                options={[
                  { value: "image/jpeg", label: "JPG" },
                  { value: "image/png", label: "PNG" },
                ]}
              />
              <Button variant="primary" isLoading={busy} onClick={save}>
                {t.create}
              </Button>
            </div>
            <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">{`${W}×${H} px`}</p>
          </Panel>
          {out && <FileResult c={c} blob={out} filename={`collage.${type === "image/png" ? "png" : "jpg"}`} />}
        </div>
      </div>
    </div>
  );
}
