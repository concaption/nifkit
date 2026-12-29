"use client";
// Vision board: photos and words on one board, arranged automatically or by hand, saved in this browser and exported as
// a wallpaper, image or true-size print PDF. The canvas is the picture; transparent buttons on top handle the pointer
// and keyboard, so every item can be reached without a mouse.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPE } from "react";
import { ArrowUp, Copy, Download, ImagePlus, Redo, Shuffle, Trash2, Type, Undo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { CanvasToolbar, Check, ChipGroup, ColorField, EditorLayout, ErrorText, InspectorSection, Segmented, ToolbarButton, ToolbarDivider, download, fmt, type ToolProps } from "./kit";
import { canvasToBlob, dims, drawFit, isImageFile, makeCanvas, openBitmap } from "./_image-3/img";
import { BACKDROPS, BW, FRAMES, LAYOUTS, SIZES, THEMES, arrange, boardH, drawBoard, refit, type Backdrop, type Board, type Frame, type Item, type LayoutId, type Pics } from "./_occasions/board";
import { getPhoto, prunePhotos, putPhoto } from "./_occasions/blobs";
import { exportCanvas, type Out } from "./_occasions/export";
import { FONT_STACKS } from "./_social/render";
import { num, str, uid, useLocalDoc } from "./_tk-productivity/store";

const KEY = "nifkit:vision-board";
const AREAS = ["health", "career", "money", "love", "family", "travel", "learning", "home"] as const;
const SERIF = FONT_STACKS[3].value;
const one = <T extends string>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);

const blank = (): Board => ({ v: 1, size: "a4l", backdrop: "linen", c1: THEMES[0].c1, c2: THEMES[0].c2, frame: "rounded", gap: 16, radius: 14, shadow: true, layout: "rows", items: [] });

function parse(v: unknown): Board | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<Board>;
  if (!Array.isArray(o.items)) return null;
  const b = blank();
  return {
    ...b,
    size: typeof o.size === "string" && o.size in SIZES ? o.size : b.size,
    backdrop: one(o.backdrop, BACKDROPS, b.backdrop),
    c1: str(o.c1, 9) || b.c1,
    c2: str(o.c2, 9) || b.c2,
    frame: one(o.frame, FRAMES, b.frame),
    layout: one(o.layout, LAYOUTS, b.layout),
    gap: num(o.gap, b.gap),
    radius: num(o.radius, b.radius),
    shadow: o.shadow !== false,
    items: o.items.filter((i) => i && typeof i.id === "string" && [i.x, i.y, i.w, i.h, i.rot].every(Number.isFinite)).slice(0, 60),
  };
}

export default function VisionBoardMaker({ t, c }: ToolProps) {
  const { doc, setDoc, ready, status, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Board>(KEY, blank, parse);
  const [pics, setPics] = useState<Pics>({});
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<Out>("png");
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState(2027);
  const cv = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const replace = useRef<string | null>(null);
  const seed = useRef(1);
  const drag = useRef<{ id: string; mode: "move" | "size" | "spin"; px: number; py: number; it: Item; moved: boolean } | null>(null);

  // From October on, people are planning next year.
  useEffect(() => {
    const d = new Date();
    setYear(d.getFullYear() + (d.getMonth() >= 9 ? 1 : 0));
  }, []);

  const H = boardH(doc.size);
  const theme = THEMES.find((x) => x.c1 === doc.c1 && x.backdrop === doc.backdrop) ?? THEMES[0];
  const cur = doc.items.find((i) => i.id === sel) ?? null;

  // Bring stored photos back, once each.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const it of doc.items) {
      const id = it.photo;
      if (!id || asked.current.has(id)) continue;
      asked.current.add(id);
      getPhoto(id)
        .then(async (b) => {
          if (!b) return;
          const src = await openBitmap(b);
          setPics((p) => ({ ...p, [id]: { src, ...dims(src) } }));
        })
        .catch(() => {});
    }
  }, [doc.items]);
  // Photos no longer on the saved board are removed on the next visit (undo still works during this one).
  useEffect(() => {
    if (ready) prunePhotos("vb-", new Set(doc.items.flatMap((i) => (i.photo ? [i.photo] : []))));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const k = 1.5;
    el.width = BW * k;
    el.height = Math.round(H * k);
    drawBoard(el.getContext("2d")!, doc, k, pics);
  }, [doc, pics, H]);

  const patch = useCallback((id: string, p: Partial<Item>, history = true) => setDoc((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }), history), [setDoc]);
  const set = (p: Partial<Board>, history = true) => setDoc((d) => ({ ...d, ...p }), history);
  const relay = (p: Partial<Board>, history = true) =>
    setDoc((d) => {
      const n = { ...d, ...p };
      return { ...n, items: arrange(n.items, n.size, n.layout, n.gap, seed.current) };
    }, history);

  const word = (text: string, extra: Partial<Item> = {}): Item => ({ id: uid(), kind: "text", x: 0, y: 0, w: 300, h: 150, rot: 0, text, font: SERIF, bold: false, align: "center", color: theme.ink, fill: theme.card, ...extra });
  const add = (items: Item[]) => {
    setDoc((d) => {
      const all = [...d.items, ...items].slice(0, 60);
      return { ...d, items: arrange(all, d.size, d.layout, d.gap, seed.current) };
    });
    setSel(items[items.length - 1]?.id ?? null);
  };

  async function takePhotos(files: File[]) {
    setErr("");
    const made: Item[] = [];
    let bad = 0;
    for (const f of files.filter(isImageFile).slice(0, 40)) {
      try {
        const src = await openBitmap(f);
        const { w, h } = dims(src);
        const s = Math.min(1, 2200 / Math.max(w, h));
        const small = drawFit(src, w, h, Math.round(w * s), Math.round(h * s), "contain");
        if ("close" in src) src.close();
        const id = `vb-${uid()}`;
        const keepAlpha = /png|webp|gif|avif/.test(f.type);
        asked.current.add(id);
        setPics((p) => ({ ...p, [id]: { src: small, w: small.width, h: small.height } }));
        await putPhoto(id, await canvasToBlob(small, keepAlpha ? "image/png" : "image/jpeg", 0.9));
        made.push({ id: uid(), kind: "photo", x: 0, y: 0, w: 300, h: 300, rot: 0, photo: id, ratio: w / h });
      } catch {
        bad++;
      }
    }
    if (bad || !made.length) setErr(t.photoErr);
    if (!made.length) return;
    const into = replace.current;
    replace.current = null;
    if (into) patch(into, { photo: made[0].photo, ratio: made[0].ratio, zoom: 1, ox: 0, oy: 0 });
    else add(made);
  }

  function starter(kind: "year" | "areas" | "words") {
    seed.current = 1;
    const title = word(fmt(t.myYear, { year }), { bold: true, color: theme.card, fill: theme.accent });
    const items =
      kind === "year"
        ? [title, ...AREAS.map((a) => word(`${t[`area_${a}`]}\n${t[`goal_${a}`]}`))]
        : kind === "areas"
          ? AREAS.map((a) => word(t[`area_${a}`], { bold: true }))
          : [title, ...t.wordList.split("|").slice(0, 7).map((w) => word(w.trim(), { italic: true }))];
    setDoc((d) => ({ ...d, items: arrange(items, d.size, d.layout, d.gap, 1) }));
    setSel(null);
  }

  /* ---- pointer and keyboard ---- */
  const unit = () => BW / (stage.current?.getBoundingClientRect().width || BW);
  const down = (e: RPE, it: Item, mode: "move" | "size" | "spin") => {
    if (e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(it.id);
    drag.current = { id: it.id, mode, px: e.clientX, py: e.clientY, it, moved: false };
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) * unit();
    const dy = (e.clientY - d.py) * unit();
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      checkpoint();
    }
    const { it } = d;
    if (d.mode === "move") return patch(it.id, { x: Math.min(BW - 20, Math.max(20 - it.w, it.x + dx)), y: Math.min(H - 20, Math.max(20 - it.h, it.y + dy)) }, false);
    const r = stage.current!.getBoundingClientRect();
    const mx = (e.clientX - r.left) * unit() - (it.x + it.w / 2);
    const my = (e.clientY - r.top) * unit() - (it.y + it.h / 2);
    if (d.mode === "spin") {
      let a = Math.round((Math.atan2(my, mx) * 180) / Math.PI + 90);
      if (a > 180) a -= 360;
      if (Math.abs(a) < 3) a = 0;
      return patch(it.id, { rot: a }, false);
    }
    // Resize around the centre, in the item's own rotated axes.
    const a = (-it.rot * Math.PI) / 180;
    const w = Math.max(40, Math.abs(mx * Math.cos(a) - my * Math.sin(a)) * 2);
    const h = Math.max(30, Math.abs(mx * Math.sin(a) + my * Math.cos(a)) * 2);
    patch(it.id, { w, h, x: it.x + (it.w - w) / 2, y: it.y + (it.h - h) / 2 }, false);
  };
  const up = () => (drag.current = null);
  const del = (id: string) => {
    setDoc((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }));
    setSel(null);
  };
  const front = (id: string) => setDoc((d) => ({ ...d, items: [...d.items.filter((i) => i.id !== id), ...d.items.filter((i) => i.id === id)] }));
  const dup = (it: Item) => {
    const n = { ...it, id: uid(), x: Math.min(BW - it.w, it.x + 24), y: Math.min(H - it.h, it.y + 24) };
    setDoc((d) => ({ ...d, items: [...d.items, n] }));
    setSel(n.id);
  };
  const onKey = (e: KeyboardEvent, it: Item) => {
    const s = e.shiftKey ? 25 : 5;
    const mv: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
    if (mv[e.key]) {
      e.preventDefault();
      patch(it.id, { x: Math.min(BW - 20, Math.max(20 - it.w, it.x + mv[e.key][0])), y: Math.min(H - 20, Math.max(20 - it.h, it.y + mv[e.key][1])) }, !e.repeat);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      del(it.id);
    } else if (e.key === "Escape") setSel(null);
  };

  async function save() {
    setBusy(true);
    setErr("");
    try {
      const s = SIZES[doc.size];
      const full = makeCanvas(s.w, s.h);
      drawBoard(full.getContext("2d")!, doc, s.w / BW, pics);
      download(await exportCanvas(full, out, s.mm), `vision-board-${doc.size}.${out}`);
    } catch {
      setErr(t.saveErr);
    } finally {
      setBusy(false);
    }
  }

  const name = (it: Item, n: number) => (it.kind === "text" ? fmt(t.textItem, { text: (it.text ?? "").split("\n")[0].slice(0, 40) }) : fmt(t.photoItem, { n: n + 1 }));
  const sizes = useMemo(() => Object.entries(SIZES).map(([id, s]) => ({ value: id, label: `${t[`size_${id}`]} · ${s.w} × ${s.h}` })), [t]);
  const opts = <T extends string>(list: readonly T[], pre: string) => list.map((v) => ({ value: v, label: t[pre + v] }));

  const board = (
    <div className="flex h-full w-full items-center justify-center [container-type:size]">
      <div
        ref={stage}
        dir="ltr"
        className="relative shadow-card"
        style={{ width: `min(100cqw, calc(100cqh * ${BW / H}))`, aspectRatio: `${BW} / ${H}` } as CSSProperties}
        onPointerDown={() => setSel(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          takePhotos(Array.from(e.dataTransfer.files));
        }}
      >
        <canvas ref={cv} className="block h-full w-full" role="img" aria-label={fmt(t.boardAlt, { n: doc.items.length })} />
        {doc.items.map((it, n) => (
          <div key={it.id} className="absolute" style={{ left: `${it.x / 10}%`, top: `${(it.y / H) * 100}%`, width: `${it.w / 10}%`, height: `${(it.h / H) * 100}%`, transform: `rotate(${it.rot}deg)` }}>
            <button
              type="button"
              aria-label={name(it, n)}
              aria-pressed={sel === it.id}
              onFocus={() => setSel(it.id)}
              onPointerDown={(e) => down(e, it, "move")}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(e) => onKey(e, it)}
              className={cn("absolute inset-0 cursor-move touch-none focus:outline-none", sel === it.id ? "outline outline-2 outline-offset-2 outline-brand-primary focus:outline focus:outline-2 focus:outline-brand-primary" : "hover:outline hover:outline-1 hover:outline-brand-primary/60")}
            />
            {sel === it.id && (
              <>
                {/* Pointer handles; the sliders in the panel do the same from the keyboard. */}
                <span aria-hidden="true" onPointerDown={(e) => down(e, it, "size")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="absolute -bottom-2.5 -right-2.5 z-10 h-5 w-5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-brand-primary shadow-card after:absolute after:-inset-3" />
                <span aria-hidden="true" onPointerDown={(e) => down(e, it, "spin")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="absolute -top-2.5 left-1/2 z-10 h-5 w-5 -translate-x-1/2 cursor-grab touch-none rounded-full border-2 border-brand-primary bg-white shadow-card after:absolute after:-inset-3" />
              </>
            )}
          </div>
        ))}
        {!doc.items.length && (
          <div dir="auto" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center" onPointerDown={(e) => e.stopPropagation()}>
            <p className="text-lg font-semibold text-neutral-800 sm:text-xl">{t.emptyTitle}</p>
            <Button variant="primary" className="gap-1.5" onClick={() => picker.current?.click()}>
              <ImagePlus size={16} aria-hidden="true" />
              {t.addPhotos}
            </Button>
            <div className="flex flex-wrap justify-center gap-2">
              {(["year", "areas", "words"] as const).map((k) => (
                <Button key={k} size="sm" variant="secondary" onClick={() => starter(k)}>
                  {fmt(t[`start_${k}`], { year })}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.tools}>
      <ToolbarButton label={t.addPhotos} onClick={() => picker.current?.click()}>
        <ImagePlus />
      </ToolbarButton>
      <ToolbarButton label={t.addText} onClick={() => add([word(t.newText)])}>
        <Type />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.shuffle} disabled={doc.items.length < 2} onClick={() => { seed.current++; const s = seed.current; setDoc((d) => { const r = [...d.items]; for (let i = r.length - 1; i > 0; i--) { const j = (s * 7919 + i * 104729) % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return { ...d, items: arrange(r, d.size, d.layout, d.gap, s) }; }); }}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarButton label={t.undo} shortcut="mod+Z" disabled={!canUndo} onClick={undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={t.redo} shortcut="mod+Shift+Z" disabled={!canRedo} onClick={redo}>
        <Redo />
      </ToolbarButton>
      {cur && (
        <>
          <ToolbarDivider />
          <ToolbarButton label={t.toFront} onClick={() => front(cur.id)}>
            <ArrowUp />
          </ToolbarButton>
          <ToolbarButton label={t.duplicate} onClick={() => dup(cur)}>
            <Copy />
          </ToolbarButton>
          <ToolbarButton label={c.remove} onClick={() => del(cur.id)}>
            <Trash2 />
          </ToolbarButton>
        </>
      )}
    </CanvasToolbar>
  );

  const inspector = (
    <>
      {cur && (
        <InspectorSection label={cur.kind === "text" ? t.textTitle : t.photoTitle}>
          {cur.kind === "text" ? (
            <div className="space-y-3">
              <Textarea aria-label={t.textTitle} rows={3} dir="auto" value={cur.text ?? ""} onFocus={checkpoint} onChange={(e) => patch(cur.id, { text: e.target.value.slice(0, 500) }, false)} />
              <Select label={t.font} size="sm" value={cur.font ?? SERIF} onChange={(v) => patch(cur.id, { font: v })} options={FONT_STACKS.map((f) => ({ value: f.value, label: t[f.key] }))} />
              <div className="flex flex-wrap gap-4">
                <Check label={t.bold} v={!!cur.bold} set={(v) => patch(cur.id, { bold: v })} />
                <Check label={t.italic} v={!!cur.italic} set={(v) => patch(cur.id, { italic: v })} />
              </div>
              <Segmented size="sm" label={t.align} value={cur.align ?? "center"} onChange={(v) => patch(cur.id, { align: v })} options={[{ value: "left", label: t.left }, { value: "center", label: t.center }, { value: "right", label: t.right }]} />
              <ColorField label={t.textColor} size="compact" value={cur.color ?? "#222222"} onChange={(v) => patch(cur.id, { color: v })} />
              <ColorField label={t.cardColor} size="compact" allowNone noneLabel={c.none ?? t.frame_none} value={cur.fill ?? null} onChange={(v: string | null) => patch(cur.id, { fill: v })} />
              <ChipGroup<string> size="sm" label={t.ideas} showLabel value="" onChange={(v) => patch(cur.id, { text: v })} options={t.wordList.split("|").map((w) => ({ value: w.trim(), label: w.trim() }))} />
            </div>
          ) : (
            <div className="space-y-3">
              <Button size="sm" variant="secondary" onClick={() => { replace.current = cur.id; picker.current?.click(); }}>
                {t.replacePhoto}
              </Button>
              <Slider label={t.zoom} value={Math.round((cur.zoom ?? 1) * 100)} min={100} max={400} onChange={(v) => patch(cur.id, { zoom: v / 100 }, false)} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
              <Slider label={t.panX} value={Math.round((cur.ox ?? 0) * 100)} min={-100} max={100} onChange={(v) => patch(cur.id, { ox: v / 100 }, false)} thumbLabel={t.panX} />
              <Slider label={t.panY} value={Math.round((cur.oy ?? 0) * 100)} min={-100} max={100} onChange={(v) => patch(cur.id, { oy: v / 100 }, false)} thumbLabel={t.panY} />
            </div>
          )}
          <div className="mt-3 space-y-3">
            <Slider label={t.itemSize} value={Math.round(cur.w)} min={40} max={BW} onChange={(w) => patch(cur.id, { w, h: (cur.h * w) / cur.w, x: cur.x + (cur.w - w) / 2, y: cur.y + (cur.h - (cur.h * w) / cur.w) / 2 }, false)} thumbLabel={t.itemSize} />
            <Slider label={t.tilt} value={cur.rot} min={-180} max={180} onChange={(rot) => patch(cur.id, { rot }, false)} showValue formatValue={(v) => `${v}°`} thumbLabel={t.tilt} />
          </div>
        </InspectorSection>
      )}
      <InspectorSection label={t.boardTitle}>
        <div className="space-y-4">
          <Select label={t.size} size="sm" value={doc.size} onChange={(size) => setDoc((d) => ({ ...d, size, items: refit(d.items, d.size, size) }))} options={sizes} />
          <ChipGroup<LayoutId> size="sm" label={t.layout} showLabel value={doc.layout} onChange={(layout) => relay({ layout })} options={opts(LAYOUTS, "layout_")} />
          <Slider label={t.gap} value={doc.gap} min={0} max={60} onChange={(gap) => relay({ gap }, false)} thumbLabel={t.gap} />
          <ChipGroup<Frame> size="sm" label={t.frame} showLabel value={doc.frame} onChange={(frame) => set({ frame })} options={opts(FRAMES, "frame_")} />
          {doc.frame === "rounded" && <Slider label={t.radius} value={doc.radius} min={0} max={80} onChange={(radius) => set({ radius }, false)} thumbLabel={t.radius} />}
          <Check label={t.shadow} v={doc.shadow} set={(shadow) => set({ shadow })} />
        </div>
      </InspectorSection>
      <InspectorSection label={t.styleTitle}>
        <div className="space-y-4">
          <ChipGroup<string>
            size="sm"
            label={t.theme}
            showLabel
            value={theme.c1 === doc.c1 ? theme.id : ""}
            onChange={(id) => {
              const n = THEMES.find((x) => x.id === id)!;
              const o = theme;
              // Cards still in the old theme's colours follow the new theme; colours chosen by hand stay.
              const swap = (v: string | null | undefined) => (v === o.ink ? n.ink : v === o.card ? n.card : v === o.accent ? n.accent : v);
              setDoc((d) => ({ ...d, backdrop: n.backdrop, c1: n.c1, c2: n.c2, items: d.items.map((i) => (i.kind === "text" ? { ...i, color: swap(i.color) ?? undefined, fill: swap(i.fill) } : i)) }));
            }}
            options={THEMES.map((x) => ({ value: x.id, label: t[`theme_${x.id}`] }))}
          />
          <ChipGroup<Backdrop> size="sm" label={t.background} showLabel value={doc.backdrop} onChange={(backdrop) => set({ backdrop })} options={opts(BACKDROPS, "bg_")} />
          <div className="flex flex-wrap gap-3">
            <ColorField label={t.color1} size="compact" value={doc.c1} onChange={(c1) => set({ c1 }, false)} />
            {doc.backdrop !== "plain" && <ColorField label={t.color2} size="compact" value={doc.c2} onChange={(c2) => set({ c2 }, false)} />}
          </div>
        </div>
      </InspectorSection>
      <InspectorSection label={t.saveTitle}>
        <div className="space-y-3">
          <Segmented<Out> size="sm" label={t.format} value={out} onChange={setOut} options={[{ value: "png", label: "PNG" }, { value: "jpg", label: "JPG" }, { value: "pdf", label: "PDF" }]} />
          <Button variant="primary" className="w-full gap-1.5" isLoading={busy} disabled={!doc.items.length} onClick={save}>
            <Download size={16} aria-hidden="true" />
            {c.download}
          </Button>
          <ErrorText msg={err} />
          <p className="text-xs leading-5 text-text-tertiary" aria-live="polite">
            {status === "off" ? t.statusOff : t.savedLocal}
          </p>
          {doc.items.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => { set({ items: [] }); setSel(null); }}>
              {t.startOver}
            </Button>
          )}
        </div>
      </InspectorSection>
    </>
  );

  return (
    <>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label={t.addPhotos}
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (f.length) takePhotos(f);
        }}
      />
      <EditorLayout canvas={board} toolbar={toolbar} inspector={inspector} inspectorLabel={t.settings} height="min(780px, calc(100dvh - 7rem))" />
    </>
  );
}
