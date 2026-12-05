"use client";
// Left panel (slide thumbnails) and right panel (properties of the selection, or of the slide and deck).
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Bold, Copy, Eye, EyeOff, Image as ImageIcon, Italic, List, ListOrdered, Minus, Plus, Strikethrough, Trash2, Underline } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { FONTS, LAYOUTS, SIZES, THEMES, tableSize, type Align, type Anchor, type Cell, type Deck, type Geom, type ImageObj, type LayoutId, type LineObj, type Obj, type Para, type ShapeObj, type Slide, type TableObj, type Theme, type Transition } from "./model";
import { SlideThumb } from "./SlideView";
import type { RunStyle } from "./richtext";
import { AlignIcon, LayoutIcon, ShapeIcon } from "./icons";

type T = Record<string, string>;

// ---------------- small controls ----------------

/** A titled group in the side panels. Without `title` (and `actions`) the heading row is left out. */
export function Section({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="space-y-2.5 border-b border-border px-3 py-3 last:border-b-0">
      {title || actions ? (
        <div className="flex items-center justify-between gap-2">
          {title ? <h3 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{title}</h3> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Compact number input: type, Enter or blur commits; arrow keys step (Shift = x10). */
export function Num({ label, value, onChange, step = 1, min, max, suffix, disabled }: { label: string; value: number | null; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; disabled?: boolean }) {
  const [txt, setTxt] = useState(value == null ? "" : String(round(value)));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setTxt(value == null ? "" : String(round(value)));
  }, [value]);
  const clamp = (v: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
  const commit = (s: string) => {
    const v = Number(s);
    if (s.trim() === "" || !Number.isFinite(v)) return setTxt(value == null ? "" : String(round(value)));
    const c = clamp(v);
    setTxt(String(round(c)));
    if (c !== value) onChange(c);
  };
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs text-text-tertiary">{label}</span>
      <span className="field flex h-8 items-center gap-1 px-2 py-0">
        <input
          className="h-full min-w-0 flex-1 bg-transparent text-sm tabular-nums outline-none"
          inputMode="decimal"
          dir="ltr"
          value={txt}
          disabled={disabled}
          onFocus={() => (focused.current = true)}
          onBlur={(e) => {
            focused.current = false;
            commit(e.target.value);
          }}
          onChange={(e) => setTxt(e.target.value.replace(/[^\d.\-]/g, ""))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const v = clamp((value ?? 0) + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
              setTxt(String(round(v)));
              onChange(v);
            }
          }}
        />
        {suffix ? <span className="text-xs text-text-muted">{suffix}</span> : null}
      </span>
    </label>
  );
}
const round = (v: number) => Math.round(v * 10) / 10;

export function ColorField({ label, value, onChange, swatches, allowNone, noneLabel }: { label: string; value: string | null; onChange: (v: string | null) => void; swatches?: string[]; allowNone?: boolean; noneLabel?: string }) {
  const [txt, setTxt] = useState(value ?? "");
  useEffect(() => setTxt(value ?? ""), [value]);
  return (
    <div className="space-y-1.5">
      <span className="block text-xs text-text-tertiary">{label}</span>
      <div className="flex items-center gap-1.5">
        <input type="color" className="color-input h-8 w-10 shrink-0" value={value ?? "#ffffff"} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input
          className="field h-8 min-w-0 flex-1 px-2 py-0 font-mono text-xs"
          dir="ltr"
          value={txt}
          placeholder={allowNone ? noneLabel : "#000000"}
          aria-label={`${label} hex`}
          onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          onBlur={() => {
            const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(txt.trim());
            if (m) onChange(`#${m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1]}`.toLowerCase());
            else if (!txt.trim() && allowNone) onChange(null);
            else setTxt(value ?? "");
          }}
        />
        {allowNone ? (
          <button type="button" onClick={() => onChange(null)} className={cn("h-8 shrink-0 rounded-lg border border-border px-2 text-xs text-text-secondary hover:border-border-hover", value == null && "border-brand-primary text-brand-primary")}>
            {noneLabel}
          </button>
        ) : null}
      </div>
      {swatches?.length ? (
        <div className="flex flex-wrap gap-1">
          {swatches.map((s) => (
            <button key={s} type="button" title={s} aria-label={s} onClick={() => onChange(s)} className={cn("h-5 w-5 rounded-md border border-border", value === s && "ring-2 ring-brand-primary ring-offset-1")} style={{ background: s }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Toggle({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton label={label} size="sm" variant="ghost" active={active} aria-pressed={!!active} onClick={onClick} className={cn(active && "bg-brand-primary-light text-brand-primary")}>
      {children}
    </IconButton>
  );
}

// ---------------- thumbnails ----------------

export const Thumbs = memo(function Thumbs({ deck, cur, onPick, onMove, onAdd, onDuplicate, onDelete, onToggleHide, t }: { deck: Deck; cur: number; onPick: (i: number) => void; onMove: (from: number, to: number) => void; onAdd: (layout: LayoutId) => void; onDuplicate: () => void; onDelete: () => void; onToggleHide: () => void; t: T }) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${cur}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cur]);
  const hidden = deck.slides[cur]?.hidden;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-0.5 border-b border-border px-2 py-1.5">
        <span className="me-auto min-w-0 truncate whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-text-tertiary" title={`${t.slides} · ${deck.slides.length}`}>
          {t.slides} · <span className="tabular-nums">{deck.slides.length}</span>
        </span>
        <LayoutMenu onAdd={onAdd} t={t} />
        <IconButton label={t.duplicateSlide} size="sm" onClick={onDuplicate}>
          <Copy size={15} />
        </IconButton>
        <IconButton label={hidden ? t.showSlide : t.hideSlide} size="sm" onClick={onToggleHide}>
          {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
        </IconButton>
        <IconButton label={t.deleteSlide} size="sm" variant="danger" disabled={deck.slides.length < 2} onClick={onDelete}>
          <Trash2 size={15} />
        </IconButton>
      </div>
      <div
        ref={list}
        className="min-h-0 flex-1 space-y-2 overflow-auto p-2"
        role="listbox"
        aria-label={t.slides}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            const n = Math.max(0, Math.min(deck.slides.length - 1, cur + (e.key === "ArrowDown" ? 1 : -1)));
            if (e.altKey) onMove(cur, n);
            else onPick(n);
          } else if ((e.key === "Delete" || e.key === "Backspace") && deck.slides.length > 1) {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }
        }}
      >
        {deck.slides.map((s, i) => (
          <div
            key={s.id}
            data-i={i}
            role="option"
            aria-selected={i === cur}
            draggable
            onDragStart={(e) => {
              setDragFrom(i);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/x-slide", String(i));
            }}
            onDragOver={(e) => {
              if (dragFrom == null) return;
              e.preventDefault();
              e.stopPropagation();
              setOver(i);
            }}
            onDrop={(e) => {
              if (dragFrom == null) return;
              e.preventDefault();
              e.stopPropagation();
              onMove(dragFrom, i);
              setDragFrom(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setOver(null);
            }}
            onClick={() => onPick(i)}
            className={cn("group flex cursor-pointer gap-1.5 rounded-lg p-1", over === i && dragFrom !== i && "bg-brand-primary-light")}
          >
            <span className="w-5 shrink-0 pt-0.5 text-end text-xs tabular-nums text-text-muted">{i + 1}</span>
            <div className={cn("relative min-w-0 flex-1 overflow-hidden rounded-md border bg-surface-card", i === cur ? "border-brand-primary ring-2 ring-brand-primary/40" : "border-border group-hover:border-border-hover", s.hidden && "opacity-45")}>
              <ThumbBox slide={s} deck={deck} />
              {s.hidden ? (
                <span className="absolute end-1 top-1 rounded bg-surface-card/90 p-0.5 text-text-secondary">
                  <EyeOff size={12} aria-label={t.hidden} />
                </span>
              ) : null}
            </div>
          </div>
        ))}
        <button type="button" onClick={() => onAdd("titleContent")} className="ms-6 flex w-[calc(100%-1.5rem)] items-center justify-center gap-1 rounded-md border border-dashed border-border py-2 text-xs text-text-secondary hover:border-border-hover hover:text-text-primary">
          <Plus size={14} aria-hidden="true" />
          {t.newSlide}
        </button>
      </div>
    </div>
  );
});

function ThumbBox({ slide, deck }: { slide: Slide; deck: Deck }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(150);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const m = () => setW(Math.max(60, el.clientWidth));
    m();
    const ro = new ResizeObserver(m);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ aspectRatio: `${deck.w} / ${deck.h}` }}>
      <SlideThumb slide={slide} deck={deck} width={w} />
    </div>
  );
}

export function LayoutMenu({ onAdd, t, asButton }: { onAdd: (l: LayoutId) => void; t: T; asButton?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});
  useEffect(() => {
    if (!open) return;
    const on = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", on, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  const toggle = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ position: "fixed", top: Math.min(r.bottom + 4, window.innerHeight - 300), left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), zIndex: 80 });
    setOpen((o) => !o);
  };
  return (
    <div ref={ref} className="relative">
      {asButton ? (
        <Button size="sm" variant="secondary" className="gap-1" onClick={toggle} aria-expanded={open}>
          <Plus size={15} aria-hidden="true" />
          {t.newSlide}
        </Button>
      ) : (
        <IconButton label={t.newSlide} size="sm" onClick={toggle} aria-expanded={open}>
          <Plus size={15} />
        </IconButton>
      )}
      {open ? (
        <div style={pos} className="w-64 rounded-xl border border-border bg-surface-card p-2 shadow-elevated">
          <div className="mb-1.5 px-1 text-xs font-medium text-text-muted">{t.chooseLayout}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {LAYOUTS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onAdd(l);
                }}
                className="flex flex-col items-center gap-1 rounded-lg border border-border p-1.5 text-xs text-text-secondary hover:border-brand-primary hover:text-text-primary"
              >
                <LayoutIcon layout={l} />
                {t[`layout_${l}`]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------- properties ----------------

export type TextState = { run: RunStyle; para: Para | undefined; body: { anchor: Anchor; autofit?: boolean; inset: number } | undefined };

type PropsArgs = {
  deck: Deck;
  slide: Slide;
  sel: Obj[];
  t: T;
  editing: boolean;
  text: TextState | null;
  activeCell: [number, number] | null;
  onObjs: (fn: (o: Obj) => Obj, key?: string) => void;
  onRun: (p: Partial<RunStyle>) => void;
  onPara: (p: Partial<Para> | ((p: Para) => Partial<Para>)) => void;
  onBody: (p: Partial<{ anchor: Anchor; autofit: boolean; inset: number; insetY: number }>) => void;
  onSlide: (fn: (s: Slide) => Slide, key?: string) => void;
  onDeck: (fn: (d: Deck) => Deck, key?: string) => void;
  onAllTransitions: (tr: Transition) => void;
  onTheme: (th: Theme) => void;
  onSize: (w: number, h: number) => void;
  onAlign: (how: string) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onZ: (how: "front" | "back" | "forward" | "backward") => void;
  onReplaceImage: () => void;
  onBgImage: () => void;
  onTable: (op: "addRow" | "addCol" | "delRow" | "delCol" | "even") => void;
};

const GEOMS: Geom[] = ["rect", "roundRect", "ellipse", "triangle", "diamond", "hexagon", "star5", "rightArrow"];

export function PropsPanel(a: PropsArgs) {
  const { deck, slide, sel, t } = a;
  const th = deck.theme;
  const swatches = [...new Set([th.bg, th.fg, th.muted, th.accent, th.accent2, "#ffffff", "#000000", "#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6"])];
  const one = sel.length === 1 ? sel[0] : null;

  if (!sel.length) return <SlidePanel {...a} swatches={swatches} />;

  const hasText = sel.some((o) => (o.kind === "shape" && o.text) || o.kind === "table") || a.editing;
  return (
    <div>
      {sel.length > 1 ? (
        <Section title={fmt(t.nSelected, { n: sel.length })}>
          <AlignRow onAlign={a.onAlign} t={t} multi />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={a.onGroup}>
              {t.group}
            </Button>
            {sel.some((o) => o.kind === "group") ? (
              <Button size="sm" variant="secondary" onClick={a.onUngroup}>
                {t.ungroup}
              </Button>
            ) : null}
          </div>
        </Section>
      ) : null}
      {one ? <ArrangeSection o={one} {...a} /> : null}
      {hasText && a.text ? <TextSection {...a} swatches={swatches} /> : null}
      {one?.kind === "shape" ? <ShapeSection o={one} {...a} swatches={swatches} /> : null}
      {one?.kind === "line" ? <LineSection o={one} {...a} swatches={swatches} /> : null}
      {one?.kind === "image" ? <ImageSection o={one} {...a} swatches={swatches} /> : null}
      {one?.kind === "table" ? <TableSection o={one} {...a} swatches={swatches} /> : null}
      {one?.kind === "group" ? (
        <Section title={t.group}>
          <Button size="sm" variant="secondary" onClick={a.onUngroup}>
            {t.ungroup}
          </Button>
        </Section>
      ) : null}
      <EffectsSection {...a} sel={sel} swatches={swatches} />
    </div>
  );
}

function AlignRow({ onAlign, t, multi }: { onAlign: (h: string) => void; t: T; multi?: boolean }) {
  const items = ["left", "hcenter", "right", "top", "vmiddle", "bottom"];
  return (
    <div className="space-y-1.5">
      <span className="block text-xs text-text-tertiary">{multi ? t.alignSelection : t.alignToSlide}</span>
      <div className="flex flex-wrap gap-0.5">
        {items.map((h) => (
          <IconButton key={h} size="sm" label={t[`align_${h}`]} onClick={() => onAlign(h)}>
            <AlignIcon how={h} />
          </IconButton>
        ))}
        {multi ? (
          <>
            <IconButton size="sm" label={t.distributeH} onClick={() => onAlign("distH")}>
              <AlignIcon how="distH" />
            </IconButton>
            <IconButton size="sm" label={t.distributeV} onClick={() => onAlign("distV")}>
              <AlignIcon how="distV" />
            </IconButton>
          </>
        ) : null}
      </div>
    </div>
  );
}

function ArrangeSection({ o, t, onObjs, onAlign, onZ }: { o: Obj } & PropsArgs) {
  const set = (k: "x" | "y" | "w" | "h" | "rot", v: number) =>
    onObjs((x) => {
      if (k === "rot") return { ...x, rot: ((v % 360) + 360) % 360 };
      if (x.kind === "table" && (k === "w" || k === "h")) {
        const s = k === "w" ? v / (x.w || 1) : v / (x.h || 1);
        return tableSize(k === "w" ? { ...x, colW: x.colW.map((c) => c * s) } : { ...x, rowH: x.rowH.map((r) => r * s) });
      }
      if (x.kind === "group") {
        const nb = { x: x.x, y: x.y, w: x.w, h: x.h, [k]: v };
        const sx = nb.w / (x.w || 1),
          sy = nb.h / (x.h || 1);
        const map = (c: Obj): Obj => ({ ...c, x: nb.x + (c.x - x.x) * sx, y: nb.y + (c.y - x.y) * sy, w: c.w * sx, h: c.h * sy }) as Obj;
        return { ...x, ...nb, children: x.children.map(map) };
      }
      return { ...x, [k]: k === "w" || k === "h" ? Math.max(o.kind === "line" ? 0 : 1, v) : v };
    }, `arr-${k}`);
  return (
    <Section title={t.arrange}>
      <div className="grid grid-cols-2 gap-2">
        <Num label="X" value={o.x} onChange={(v) => set("x", v)} suffix="pt" />
        <Num label="Y" value={o.y} onChange={(v) => set("y", v)} suffix="pt" />
        <Num label={t.width} value={o.w} onChange={(v) => set("w", v)} min={0} suffix="pt" />
        <Num label={t.height} value={o.h} onChange={(v) => set("h", v)} min={0} suffix="pt" />
        <Num label={t.rotation} value={o.rot} onChange={(v) => set("rot", v)} suffix="°" />
      </div>
      <AlignRow onAlign={onAlign} t={t} />
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" onClick={() => onZ("front")}>
          {t.bringFront}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onZ("forward")}>
          <ArrowUp size={14} aria-hidden="true" />
          {t.forward}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onZ("backward")}>
          <ArrowDown size={14} aria-hidden="true" />
          {t.backward}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onZ("back")}>
          {t.sendBack}
        </Button>
      </div>
    </Section>
  );
}

function TextSection({ t, text, onRun, onPara, onBody, editing, swatches }: PropsArgs & { swatches: string[] }) {
  const r = text?.run ?? {};
  const p = text?.para;
  const b = text?.body;
  const fonts = [...new Set([...(r.font ? [r.font] : []), ...FONTS])];
  return (
    <Section title={editing ? t.textSelection : t.text}>
      <div className="grid grid-cols-[1fr_5.5rem] gap-2">
        <Select size="sm" label={t.font} value={r.font ?? "Arial"} onChange={(v) => onRun({ font: v })} options={fonts.map((f) => ({ value: f, label: f }))} searchable />
        <Num label={t.size} value={r.size ?? 18} min={1} max={400} onChange={(v) => onRun({ size: v })} suffix="pt" />
      </div>
      <div className="flex flex-wrap items-center gap-0.5">
        <Toggle label={t.bold} active={r.b} onClick={() => onRun({ b: !r.b })}>
          <Bold size={15} />
        </Toggle>
        <Toggle label={t.italic} active={r.i} onClick={() => onRun({ i: !r.i })}>
          <Italic size={15} />
        </Toggle>
        <Toggle label={t.underline} active={r.u} onClick={() => onRun({ u: !r.u })}>
          <Underline size={15} />
        </Toggle>
        <Toggle label={t.strike} active={r.s} onClick={() => onRun({ s: !r.s })}>
          <Strikethrough size={15} />
        </Toggle>
        <span className="mx-1 h-5 w-px bg-border" />
        <IconButton size="sm" label={t.fontSmaller} onClick={() => onRun({ size: Math.max(1, Math.round((r.size ?? 18) / 1.15)) })}>
          <Minus size={14} />
        </IconButton>
        <IconButton size="sm" label={t.fontBigger} onClick={() => onRun({ size: Math.round((r.size ?? 18) * 1.15) })}>
          <Plus size={14} />
        </IconButton>
      </div>
      <ColorField label={t.textColor} value={r.color ?? "#000000"} onChange={(v) => v && onRun({ color: v })} swatches={swatches} />
      <div className="flex flex-wrap items-center gap-0.5">
        {(["left", "center", "right", "justify"] as Align[]).map((al) => (
          <Toggle key={al} label={t[`talign_${al}`]} active={(p?.align ?? "left") === al} onClick={() => onPara({ align: al })}>
            <AlignIcon how={`t${al}`} />
          </Toggle>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <Toggle label={t.bullets} active={p?.bullet === "disc"} onClick={() => onPara({ bullet: p?.bullet === "disc" ? "none" : "disc" })}>
          <List size={15} />
        </Toggle>
        <Toggle label={t.numbering} active={p?.bullet === "num"} onClick={() => onPara({ bullet: p?.bullet === "num" ? "none" : "num" })}>
          <ListOrdered size={15} />
        </Toggle>
        <IconButton size="sm" label={t.outdent} onClick={() => onPara((q) => ({ level: Math.max(0, (q.level ?? 0) - 1) }))}>
          <AlignIcon how="outdent" />
        </IconButton>
        <IconButton size="sm" label={t.indent} onClick={() => onPara((q) => ({ level: Math.min(4, (q.level ?? 0) + 1) }))}>
          <AlignIcon how="indent" />
        </IconButton>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select size="sm" label={t.lineSpacing} value={String(p?.lineHeight ?? 1)} onChange={(v) => onPara({ lineHeight: Number(v) === 1 ? undefined : Number(v) })} options={["0.9", "1", "1.15", "1.5", "2", "2.5"].map((v) => ({ value: v, label: v }))} />
        {b ? <Select size="sm" label={t.vAlign} value={b.anchor} onChange={(v) => onBody({ anchor: v as Anchor })} options={(["top", "middle", "bottom"] as Anchor[]).map((v) => ({ value: v, label: t[`anchor_${v}`] }))} /> : null}
      </div>
      {b ? (
        <div className="grid grid-cols-2 items-end gap-2">
          <Num label={t.padding} value={b.inset} min={0} max={100} onChange={(v) => onBody({ inset: v, insetY: v / 2 })} suffix="pt" />
          <Switch checked={!!b.autofit} onChange={(v) => onBody({ autofit: v })} label={t.autofit} size="sm" />
        </div>
      ) : null}
      {!editing ? <p className="text-xs text-text-muted">{t.textTip}</p> : null}
    </Section>
  );
}

function ShapeSection({ o, t, onObjs, swatches }: { o: ShapeObj } & PropsArgs & { swatches: string[] }) {
  return (
    <Section title={t.shape}>
      <div className="flex flex-wrap gap-0.5" role="radiogroup" aria-label={t.shapeType}>
        {GEOMS.map((g) => (
          <Toggle key={g} label={t[`geom_${g}`]} active={o.geom === g} onClick={() => onObjs((x) => (x.kind === "shape" ? { ...x, geom: g, radius: g === "roundRect" ? x.radius ?? 0.16 : x.radius } : x))}>
            <ShapeIcon geom={g} />
          </Toggle>
        ))}
      </div>
      <ColorField label={t.fill} value={o.fill} allowNone noneLabel={t.none} onChange={(v) => onObjs((x) => (x.kind === "shape" ? { ...x, fill: v } : x), "fill")} swatches={swatches} />
      <ColorField label={t.outline} value={o.stroke} allowNone noneLabel={t.none} onChange={(v) => onObjs((x) => (x.kind === "shape" ? { ...x, stroke: v } : x), "stroke")} swatches={swatches} />
      <div className="grid grid-cols-2 gap-2">
        <Num label={t.outlineWidth} value={o.strokeW} min={0} max={50} step={0.5} onChange={(v) => onObjs((x) => (x.kind === "shape" ? { ...x, strokeW: v, stroke: x.stroke ?? (v > 0 ? "#000000" : null) } : x), "sw")} suffix="pt" />
        <Select size="sm" label={t.dash} value={o.dash ?? "solid"} onChange={(v) => onObjs((x) => (x.kind === "shape" ? { ...x, dash: v as ShapeObj["dash"] } : x))} options={["solid", "dash", "dot"].map((v) => ({ value: v, label: t[`dash_${v}`] }))} />
      </div>
      {o.geom === "roundRect" ? <Slider label={t.cornerRadius} value={Math.round((o.radius ?? 0.16) * 100)} min={0} max={50} onChange={(v) => onObjs((x) => (x.kind === "shape" ? { ...x, radius: v / 100 } : x), "radius")} showValue formatValue={(v) => `${v}%`} /> : null}
      <div className="flex gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => onObjs((x) => (x.kind === "shape" ? { ...x, flipH: !x.flipH || undefined } : x))}>
          {t.flipH}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onObjs((x) => (x.kind === "shape" ? { ...x, flipV: !x.flipV || undefined } : x))}>
          {t.flipV}
        </Button>
      </div>
    </Section>
  );
}

function LineSection({ o, t, onObjs, swatches }: { o: LineObj } & PropsArgs & { swatches: string[] }) {
  const set = (p: Partial<LineObj>, key?: string) => onObjs((x) => (x.kind === "line" ? { ...x, ...p } : x), key);
  return (
    <Section title={t.line}>
      <ColorField label={t.color} value={o.stroke} onChange={(v) => v && set({ stroke: v }, "lc")} swatches={swatches} />
      <div className="grid grid-cols-2 gap-2">
        <Num label={t.outlineWidth} value={o.strokeW} min={0.25} max={50} step={0.5} onChange={(v) => set({ strokeW: v }, "lw")} suffix="pt" />
        <Select size="sm" label={t.dash} value={o.dash ?? "solid"} onChange={(v) => set({ dash: v as LineObj["dash"] })} options={["solid", "dash", "dot"].map((v) => ({ value: v, label: t[`dash_${v}`] }))} />
      </div>
      <div className="flex flex-wrap gap-3">
        <Switch size="sm" checked={!!o.head} onChange={(v) => set({ head: v || undefined })} label={t.arrowStart} />
        <Switch size="sm" checked={!!o.tail} onChange={(v) => set({ tail: v || undefined })} label={t.arrowEnd} />
      </div>
    </Section>
  );
}

function ImageSection({ o, t, onObjs, onReplaceImage, swatches }: { o: ImageObj } & PropsArgs & { swatches: string[] }) {
  const c = o.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const setCrop = (k: "l" | "t" | "r" | "b", v: number) =>
    onObjs((x) => {
      if (x.kind !== "image") return x;
      const old = x.crop ?? { l: 0, t: 0, r: 0, b: 0 };
      const nc = { ...old, [k]: Math.min(v / 100, 0.95 - (k === "l" ? old.r : k === "r" ? old.l : k === "t" ? old.b : old.t)) };
      // keep the visible image at the same scale: shrink/grow the box with the crop
      const fw = (1 - nc.l - nc.r) / Math.max(0.05, 1 - old.l - old.r),
        fh = (1 - nc.t - nc.b) / Math.max(0.05, 1 - old.t - old.b);
      const nw = x.w * fw,
        nh = x.h * fh;
      const fullW = x.w / Math.max(0.05, 1 - old.l - old.r),
        fullH = x.h / Math.max(0.05, 1 - old.t - old.b);
      return { ...x, crop: nc, x: x.x + (nc.l - old.l) * fullW, y: x.y + (nc.t - old.t) * fullH, w: nw, h: nh };
    }, `crop-${k}`);
  return (
    <Section title={t.image}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        {(["l", "r", "t", "b"] as const).map((k) => (
          <Slider key={k} label={t[`crop_${k}`]} value={Math.round(c[k] * 100)} min={0} max={90} onChange={(v) => setCrop(k, v)} showValue formatValue={(v) => `${v}%`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => onObjs((x) => (x.kind === "image" ? { ...x, crop: undefined, w: x.w / Math.max(0.05, 1 - c.l - c.r), h: x.h / Math.max(0.05, 1 - c.t - c.b), x: x.x - (c.l * x.w) / Math.max(0.05, 1 - c.l - c.r), y: x.y - (c.t * x.h) / Math.max(0.05, 1 - c.t - c.b) } : x))}>
          {t.resetCrop}
        </Button>
        <Button size="sm" variant="ghost" onClick={onReplaceImage}>
          <ImageIcon size={14} aria-hidden="true" />
          {t.replaceImage}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onObjs((x) => (x.kind === "image" ? { ...x, flipH: !x.flipH || undefined } : x))}>
          {t.flipH}
        </Button>
      </div>
      <ColorField label={t.border} value={o.stroke ?? null} allowNone noneLabel={t.none} onChange={(v) => onObjs((x) => (x.kind === "image" ? { ...x, stroke: v, strokeW: v ? x.strokeW || 2 : 0 } : x), "ib")} swatches={swatches} />
    </Section>
  );
}

function TableSection({ o, t, onObjs, onTable, activeCell, swatches }: { o: TableObj } & PropsArgs & { swatches: string[] }) {
  const [r, c] = activeCell ?? [0, 0];
  const cell: Cell | undefined = o.cells[r]?.[c];
  return (
    <Section title={t.table}>
      <p className="text-xs text-text-muted">{fmt(t.tableInfo, { rows: o.cells.length, cols: o.colW.length, r: r + 1, c: c + 1 })}</p>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => onTable("addRow")}>
          {t.addRow}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onTable("addCol")}>
          {t.addCol}
        </Button>
        <Button size="sm" variant="ghost" disabled={o.cells.length < 2} onClick={() => onTable("delRow")}>
          {t.delRow}
        </Button>
        <Button size="sm" variant="ghost" disabled={o.colW.length < 2} onClick={() => onTable("delCol")}>
          {t.delCol}
        </Button>
      </div>
      <Button size="sm" variant="ghost" onClick={() => onTable("even")}>
        {t.evenCols}
      </Button>
      {cell ? (
        <ColorField
          label={t.cellFill}
          value={cell.fill ?? null}
          allowNone
          noneLabel={t.none}
          onChange={(v) => onObjs((x) => (x.kind === "table" ? { ...x, cells: x.cells.map((row, ri) => row.map((cc, ci) => (ri === r && ci === c ? { ...cc, fill: v } : cc))) } : x), "cf")}
          swatches={swatches}
        />
      ) : null}
      <ColorField label={t.border} value={o.border} onChange={(v) => v && onObjs((x) => (x.kind === "table" ? { ...x, border: v } : x), "tb")} swatches={swatches} />
      <Num label={t.borderWidth} value={o.borderW} min={0} max={10} step={0.5} onChange={(v) => onObjs((x) => (x.kind === "table" ? { ...x, borderW: v } : x), "tbw")} suffix="pt" />
    </Section>
  );
}

function EffectsSection({ sel, t, onObjs, swatches }: { sel: Obj[] } & PropsArgs & { swatches: string[] }) {
  const o = sel[0];
  const sh = o.shadow;
  return (
    <Section title={t.effects}>
      <Slider label={t.opacity} value={Math.round(o.opacity * 100)} min={0} max={100} onChange={(v) => onObjs((x) => ({ ...x, opacity: v / 100 }), "op")} showValue formatValue={(v) => `${v}%`} />
      <Switch size="sm" checked={!!sh} onChange={(v) => onObjs((x) => ({ ...x, shadow: v ? { blur: 10, dist: 4, color: "#000000" } : null }))} label={t.shadow} />
      {sh ? (
        <>
          <Slider label={t.shadowBlur} value={sh.blur} min={0} max={60} onChange={(v) => onObjs((x) => ({ ...x, shadow: { ...(x.shadow ?? sh), blur: v } }), "sb")} showValue formatValue={(v) => `${v} pt`} />
          <Slider label={t.shadowDistance} value={sh.dist} min={0} max={40} onChange={(v) => onObjs((x) => ({ ...x, shadow: { ...(x.shadow ?? sh), dist: v } }), "sd")} showValue formatValue={(v) => `${v} pt`} />
          <ColorField label={t.shadowColor} value={sh.color} onChange={(v) => v && onObjs((x) => ({ ...x, shadow: { ...(x.shadow ?? sh), color: v } }), "sc")} swatches={swatches.slice(0, 7)} />
        </>
      ) : null}
    </Section>
  );
}

function SlidePanel({ deck, slide, t, onSlide, onDeck, onAllTransitions, onTheme, onSize, onBgImage, swatches }: PropsArgs & { swatches: string[] }) {
  const tr = slide.transition;
  const sizeId = SIZES.find((s) => Math.abs(s.w - deck.w) < 1 && Math.abs(s.h - deck.h) < 1)?.id ?? "custom";
  return (
    <div>
      {/* No heading: the panel header above already says "Slide". */}
      <Section>
        <ColorField label={t.background} value={slide.bg.color} onChange={(v) => v && onSlide((s) => ({ ...s, bg: { ...s.bg, color: v } }), "bg")} swatches={swatches} />
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" onClick={onBgImage}>
            <ImageIcon size={14} aria-hidden="true" />
            {slide.bg.image ? t.replaceBgImage : t.bgImage}
          </Button>
          {slide.bg.image ? (
            <Button size="sm" variant="ghost" onClick={() => onSlide((s) => ({ ...s, bg: { ...s.bg, image: null } }))}>
              {t.removeBgImage}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => onDeck((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, bg: { ...slide.bg } })) }))}>
            {t.bgToAll}
          </Button>
        </div>
        <Switch size="sm" checked={!!slide.hidden} onChange={(v) => onSlide((s) => ({ ...s, hidden: v || undefined }))} label={t.hideInShow} />
      </Section>
      <Section title={t.transition}>
        <Select size="sm" label={t.effect} value={tr.type} onChange={(v) => onSlide((s) => ({ ...s, transition: { ...s.transition, type: v as Transition["type"] } }))} options={["none", "fade", "push", "wipe", "zoom"].map((v) => ({ value: v, label: t[`tr_${v}`] }))} />
        {tr.type !== "none" ? <Slider label={t.duration} value={tr.dur} min={0.2} max={2} step={0.1} onChange={(v) => onSlide((s) => ({ ...s, transition: { ...s.transition, dur: v } }), "dur")} showValue formatValue={(v) => `${v.toFixed(1)} s`} /> : null}
        <Button size="sm" variant="ghost" onClick={() => onAllTransitions(tr)}>
          {t.applyAll}
        </Button>
      </Section>
      <Section title={t.design}>
        <div className="grid grid-cols-2 gap-1.5">
          {THEMES.map((th) => (
            <button key={th.id} type="button" onClick={() => onTheme(th)} className={cn("overflow-hidden rounded-lg border text-start", deck.theme.id === th.id ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}>
              <div className="flex h-10 items-end gap-1 p-1.5" style={{ background: th.bg }}>
                <span className="text-sm font-bold leading-none" style={{ color: th.fg, fontFamily: th.head }}>
                  Aa
                </span>
                <span className="ms-auto h-3 w-3 rounded-full" style={{ background: th.accent }} />
                <span className="h-3 w-3 rounded-full" style={{ background: th.accent2 }} />
              </div>
              <div className="truncate px-1.5 py-1 text-xs text-text-secondary">{t[`theme_${th.id}`] ?? th.name}</div>
            </button>
          ))}
        </div>
        <Select
          size="sm"
          label={t.slideSize}
          value={sizeId}
          onChange={(v) => {
            const s = SIZES.find((x) => x.id === v);
            if (s) onSize(s.w, s.h);
          }}
          options={[...SIZES.map((s) => ({ value: s.id, label: s.id === "A4" ? t.sizeA4 : fmt(t.sizeWide, { r: s.id }) })), ...(sizeId === "custom" ? [{ value: "custom", label: fmt(t.sizeCustom, { w: Math.round(deck.w), h: Math.round(deck.h) }) }] : [])]}
        />
        <label className="block">
          <span className="mb-1 block text-xs text-text-tertiary">{t.deckTitle}</span>
          <input className="field h-8 w-full px-2 py-0 text-sm" dir="auto" value={deck.title} onChange={(e) => onDeck((d) => ({ ...d, title: e.target.value }), "title")} onKeyDown={(e) => e.stopPropagation()} />
        </label>
      </Section>
    </div>
  );
}
