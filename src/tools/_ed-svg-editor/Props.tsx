"use client";
// Right-hand properties panel. Nothing selected: page size and defaults for new shapes. With a selection: position and
// size, rotation, align / distribute / flip, arrange and group, shape options (corner radius, typography), fill and
// stroke (solid or linear / radial gradient with an editable stop bar), stroke style, opacity and blend mode, path
// operations, and node actions for the node tool.
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bold, Copy, Italic, Link, Plus, Trash2, Unlink, ArrowLeftRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { angleOf, num } from "./geom";
import { IconAlignBottom, IconAlignHCenter, IconAlignLeft, IconAlignRight, IconAlignTop, IconAlignVCenter, IconDistH, IconDistV, IconExclude, IconFlipH, IconFlipV, IconGroup, IconIntersect, IconSubtract, IconToBack, IconToFront, IconUngroup, IconUnion } from "./icons";
import { docMatrix, getProp, isContainer, label as labelOf, newGradient, readPaint, setPageSize, setProp, setStyle, setTextLines, shapeCmds, textLines, writeGradient, computed, viewBox, type Paint, type Stop } from "./svgdoc";
import type { Editor } from "./store";
import { ColorField, Num, Section, Tiny } from "./ui";
import { translate, about, scale } from "./geom";

export const PRESETS: { key: string; w: number; h: number }[] = [
  { key: "presetHd", w: 1920, h: 1080 },
  { key: "presetSquare", w: 1080, h: 1080 },
  { key: "presetStory", w: 1080, h: 1920 },
  { key: "presetOg", w: 1200, h: 630 },
  { key: "presetA4", w: 794, h: 1123 },
  { key: "presetLetter", w: 816, h: 1056 },
  { key: "presetIcon", w: 512, h: 512 },
  { key: "presetIconSmall", w: 24, h: 24 },
  { key: "presetBanner", w: 1500, h: 500 },
];
const FONTS = ["Inter, Arial, Helvetica, sans-serif", "Arial, Helvetica, sans-serif", "Helvetica, Arial, sans-serif", "Georgia, serif", "'Times New Roman', Times, serif", "'Courier New', Courier, monospace", "Verdana, sans-serif", "'Trebuchet MS', sans-serif", "Tahoma, sans-serif", "Impact, sans-serif", "system-ui, sans-serif", "serif", "sans-serif", "monospace", "cursive"];
const BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
const DASHES = [
  { v: "", k: "dashSolid" },
  { v: "dash", k: "dashDashed" },
  { v: "dot", k: "dashDotted" },
  { v: "dashdot", k: "dashDashDot" },
];

type T = Record<string, string>;

export function Props({ ed, t }: { ed: Editor; t: T }) {
  const root = ed.root;
  if (!root) return null;
  const sel = ed.sel.filter((e) => root.contains(e));
  if (!sel.length) return <DocProps ed={ed} t={t} />;
  const first = sel[0];
  const b = ed.box(sel);
  const single = sel.length === 1;
  const rot = single ? Math.round(angleOf(docMatrix(first, root)) * 100) / 100 : 0;
  const shapes = sel.filter((e) => shapeCmds(e));
  const paintable = sel.some((e) => e.localName !== "image");
  const texts = sel.filter((e) => e.localName === "text");
  const hasGroup = sel.some(isContainer);

  const setBox = (k: "x" | "y" | "w" | "h", v: number) => {
    if (!b) return;
    if (k === "x") ed.transform(sel, translate(v - b.x, 0));
    else if (k === "y") ed.transform(sel, translate(0, v - b.y));
    else {
      let sx = k === "w" ? (b.w ? v / b.w : 1) : 1,
        sy = k === "h" ? (b.h ? v / b.h : 1) : 1;
      if (ed.lockRatio) k === "w" ? (sy = sx) : (sx = sy);
      ed.transform(sel, about(scale(sx, sy), { x: b.x, y: b.y }));
    }
    ed.commitSoon();
  };

  return (
    <div className="text-[13px]">
      <div className="flex items-center gap-1 border-b border-border px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-semibold text-text-primary" dir="auto">
          {single ? labelOf(first) : `${sel.length} ${t.selected}`}
        </span>
        <Tiny label={t.duplicate} onClick={() => ed.duplicate()}>
          <Copy aria-hidden="true" />
        </Tiny>
        <Tiny label={t.delete} onClick={() => ed.deleteSel()}>
          <Trash2 aria-hidden="true" />
        </Tiny>
      </div>

      <Section title={t.position}>
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="X" value={b?.x ?? null} onChange={(v) => setBox("x", v)} />
          <Num label="Y" value={b?.y ?? null} onChange={(v) => setBox("y", v)} />
          <Num label="W" value={b?.w ?? null} min={0.01} onChange={(v) => setBox("w", v)} />
          <div className="flex items-center gap-1">
            <Num label="H" value={b?.h ?? null} min={0.01} onChange={(v) => setBox("h", v)} className="flex-1" />
            <Tiny label={ed.lockRatio ? t.unlockRatio : t.lockRatio} active={ed.lockRatio} onClick={() => ((ed.lockRatio = !ed.lockRatio), ed.emit())}>
              {ed.lockRatio ? <Link aria-hidden="true" /> : <Unlink aria-hidden="true" />}
            </Tiny>
          </div>
          <Num label={t.rotationShort} title={t.rotation} value={rot} suffix={"\u00b0"} step={1} onChange={(v) => (ed.rotateBy(v - rot), undefined)} />
        </div>
        <div className="flex flex-wrap items-center gap-0.5">
          <Tiny label={t.alignLeft} onClick={() => ed.align("left")}>
            <IconAlignLeft aria-hidden="true" />
          </Tiny>
          <Tiny label={t.alignHCenter} onClick={() => ed.align("hcenter")}>
            <IconAlignHCenter aria-hidden="true" />
          </Tiny>
          <Tiny label={t.alignRight} onClick={() => ed.align("right")}>
            <IconAlignRight aria-hidden="true" />
          </Tiny>
          <Tiny label={t.alignTop} onClick={() => ed.align("top")}>
            <IconAlignTop aria-hidden="true" />
          </Tiny>
          <Tiny label={t.alignVCenter} onClick={() => ed.align("vcenter")}>
            <IconAlignVCenter aria-hidden="true" />
          </Tiny>
          <Tiny label={t.alignBottom} onClick={() => ed.align("bottom")}>
            <IconAlignBottom aria-hidden="true" />
          </Tiny>
          <Tiny label={t.distributeH} disabled={sel.length < 3} onClick={() => ed.distribute("h")}>
            <IconDistH aria-hidden="true" />
          </Tiny>
          <Tiny label={t.distributeV} disabled={sel.length < 3} onClick={() => ed.distribute("v")}>
            <IconDistV aria-hidden="true" />
          </Tiny>
          <Tiny label={t.flipH} onClick={() => ed.flip("h")}>
            <IconFlipH aria-hidden="true" />
          </Tiny>
          <Tiny label={t.flipV} onClick={() => ed.flip("v")}>
            <IconFlipV aria-hidden="true" />
          </Tiny>
        </div>
        <p className="text-[11px] text-text-tertiary">{single ? t.alignToPage : t.alignToSelection}</p>
        <div className="flex flex-wrap items-center gap-0.5">
          <Tiny label={t.bringToFront} onClick={() => ed.arrange("front")}>
            <IconToFront aria-hidden="true" />
          </Tiny>
          <Tiny label={t.bringForward} onClick={() => ed.arrange("forward")}>
            <ArrowUp aria-hidden="true" />
          </Tiny>
          <Tiny label={t.sendBackward} onClick={() => ed.arrange("backward")}>
            <ArrowDown aria-hidden="true" />
          </Tiny>
          <Tiny label={t.sendToBack} onClick={() => ed.arrange("back")}>
            <IconToBack aria-hidden="true" />
          </Tiny>
          <span className="mx-1 h-5 w-px bg-border" />
          <Tiny label={t.group} onClick={() => ed.group()}>
            <IconGroup aria-hidden="true" />
          </Tiny>
          <Tiny label={t.ungroup} disabled={!hasGroup} onClick={() => ed.ungroup()}>
            <IconUngroup aria-hidden="true" />
          </Tiny>
        </div>
      </Section>

      {first.localName === "rect" && single && (
        <Section title={t.shape}>
          <Num
            label={t.radius}
            value={parseFloat(first.getAttribute("rx") ?? first.getAttribute("ry") ?? "0") || 0}
            min={0}
            onChange={(v) => {
              setProp(first, "rx", v ? num(v, 3) : null);
              first.removeAttribute("ry");
              ed.commitSoon();
            }}
          />
        </Section>
      )}

      {texts.length > 0 && <TextProps ed={ed} t={t} els={texts} />}

      {paintable && (
        <Section title={t.fill}>
          <PaintEditor ed={ed} t={t} els={sel} which="fill" />
        </Section>
      )}
      {paintable && (
        <Section title={t.stroke}>
          <PaintEditor ed={ed} t={t} els={sel} which="stroke" />
          <StrokeProps ed={ed} t={t} els={sel} />
        </Section>
      )}

      <Section title={t.layer}>
        <Slider
          label={t.opacity}
          value={Math.round((parseFloat(getProp(first, "opacity") ?? "1") || 0) * 100)}
          min={0}
          max={100}
          formatValue={(v) => `${v}%`}
          onChange={(v) => {
            for (const e of sel) setProp(e, "opacity", v >= 100 ? null : num(v / 100, 2));
            ed.commitSoon();
          }}
        />
        <Select
          size="sm"
          aria-label={t.blendMode}
          label={t.blendMode}
          value={getProp(first, "mix-blend-mode") || "normal"}
          options={BLENDS.map((m) => ({ value: m, label: t["blend_" + m.replace("-", "_")] ?? m }))}
          onChange={(v) => {
            for (const e of sel) setStyle(e, "mix-blend-mode", v === "normal" ? null : v);
            ed.commit();
          }}
        />
      </Section>

      {(shapes.length > 0 || sel.length > 1) && (
        <Section title={t.pathOps}>
          <div className="flex flex-wrap items-center gap-0.5">
            <Tiny label={t.union} disabled={sel.length < 2} onClick={() => bool(ed, t, "union")}>
              <IconUnion aria-hidden="true" />
            </Tiny>
            <Tiny label={t.subtract} disabled={sel.length < 2} onClick={() => bool(ed, t, "subtract")}>
              <IconSubtract aria-hidden="true" />
            </Tiny>
            <Tiny label={t.intersect} disabled={sel.length < 2} onClick={() => bool(ed, t, "intersect")}>
              <IconIntersect aria-hidden="true" />
            </Tiny>
            <Tiny label={t.exclude} disabled={sel.length < 2} onClick={() => bool(ed, t, "exclude")}>
              <IconExclude aria-hidden="true" />
            </Tiny>
          </div>
          {sel.some((e) => e.localName !== "path" && shapeCmds(e)) && (
            <Button size="sm" variant="secondary" onClick={() => ed.convertToPaths()}>
              {t.convertToPath}
            </Button>
          )}
          <p className="text-[11px] text-text-tertiary">{t.booleanNote}</p>
        </Section>
      )}

      {ed.tool === "direct" && single && first.localName === "path" && <NodeProps ed={ed} t={t} />}
      {ed.tool === "direct" && single && first.localName !== "path" && shapeCmds(first) && (
        <Section title={t.nodes}>
          <p className="text-[12px] text-text-secondary">{t.nodesNeedPath}</p>
          <Button size="sm" variant="secondary" onClick={() => ed.convertToPaths()}>
            {t.convertToPath}
          </Button>
        </Section>
      )}
    </div>
  );
}

function bool(ed: Editor, t: T, mode: "union" | "exclude" | "intersect" | "subtract") {
  const r = ed.boolean(mode);
  if (r === "needShapes") ed.flash(t.needShapes);
  else if (r === "need2") ed.flash(t.needTwo);
}

// ---------------------------------------------------------------------------------------------------------------
function DocProps({ ed, t }: { ed: Editor; t: T }) {
  const root = ed.root!;
  const pg = viewBox(root);
  const preset = PRESETS.find((p) => p.w === pg.w && p.h === pg.h)?.key ?? "custom";
  const resize = (w: number, h: number) => {
    setPageSize(root, w, h);
    ed.commit();
    ed.fit();
  };
  return (
    <div className="text-[13px]">
      <Section title={t.page}>
        <Select size="sm" aria-label={t.pagePreset} value={preset} options={[{ value: "custom", label: t.presetCustom }, ...PRESETS.map((p) => ({ value: p.key, label: `${t[p.key]} (${p.w} x ${p.h})` }))]} onChange={(v) => {
          const p = PRESETS.find((x) => x.key === v);
          if (p) resize(p.w, p.h);
        }} />
        <div className="grid grid-cols-2 gap-1.5">
          <Num label="W" value={pg.w} min={1} onChange={(v) => resize(v, pg.h)} />
          <Num label="H" value={pg.h} min={1} onChange={(v) => resize(pg.w, v)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => resize(pg.h, pg.w)}>
            <ArrowLeftRight size={14} aria-hidden="true" className="me-1" />
            {t.swapSides}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const b = ed.box(ed.kids(root));
              if (!b) return;
              root.setAttribute("viewBox", `${num(b.x, 3)} ${num(b.y, 3)} ${num(b.w, 3)} ${num(b.h, 3)}`);
              root.setAttribute("width", num(b.w, 3));
              root.setAttribute("height", num(b.h, 3));
              ed.commit();
              ed.fit();
            }}
          >
            {t.fitToContent}
          </Button>
        </div>
      </Section>
      <Section title={t.newShapes}>
        <div className="space-y-1.5">
          <span className="text-[12px] text-text-secondary">{t.fill}</span>
          <ColorField label={t.fill} pickLabel={t.pickScreen} value={ed.defaults.fill === "none" ? "#000000" : ed.defaults.fill} onChange={(v) => ((ed.defaults.fill = v), ed.emit())} />
          <span className="text-[12px] text-text-secondary">{t.stroke}</span>
          <ColorField label={t.stroke} pickLabel={t.pickScreen} value={ed.defaults.stroke} onChange={(v) => ((ed.defaults.stroke = v), ed.emit())} />
          <Num label={t.widthShort} title={t.strokeWidth} value={ed.defaults.strokeWidth} min={0} step={0.5} onChange={(v) => ((ed.defaults.strokeWidth = v), ed.emit())} />
        </div>
      </Section>
      <p className="px-3 py-3 text-[12px] text-text-tertiary">{t.nothingSelected}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
function PaintEditor({ ed, t, els, which }: { ed: Editor; t: T; els: Element[]; which: "fill" | "stroke" }) {
  const root = ed.root!;
  const paint = readPaint(root, els[0], which);
  const kind = paint.kind === "other" ? "solid" : paint.kind;
  const [stopIdx, setStopIdx] = useState(0);
  const lastSolid = paint.kind === "solid" ? paint.color : paint.kind === "linear" || paint.kind === "radial" ? paint.stops[0]?.color ?? "#000000" : which === "fill" ? ed.defaults.fill : ed.defaults.stroke;

  const setAll = (v: string | null, extra?: Record<string, string | null>) => {
    for (const e of els) {
      setProp(e, which, v);
      for (const [k, x] of Object.entries(extra ?? {})) setProp(e, k, x);
    }
  };
  const setKind = (k: string) => {
    if (k === "none") setAll("none");
    else if (k === "solid") setAll(lastSolid && lastSolid !== "none" ? lastSolid : "#000000", { [which + "-opacity"]: null });
    else {
      const base = lastSolid && /^#/.test(lastSolid) ? lastSolid : "#5b8def";
      const stops: Stop[] = paint.kind === "linear" || paint.kind === "radial" ? paint.stops : [{ offset: 0, color: base, opacity: 1 }, { offset: 1, color: "#ffffff", opacity: 1 }];
      const g = newGradient(root, k as "linear" | "radial", stops);
      setAll(`url(#${g.id})`, { [which + "-opacity"]: null });
      setStopIdx(0);
    }
    if (which === "stroke" && k !== "none") for (const e of els) if (!getProp(e, "stroke-width") && computed(e, "stroke-width") === "1px") setProp(e, "stroke-width", String(ed.defaults.strokeWidth));
    ed.commit();
  };

  return (
    <div className="space-y-2">
      <Segmented
        size="sm"
        label={which === "fill" ? t.fill : t.stroke}
        value={kind as "none" | "solid" | "linear" | "radial"}
        onChange={setKind}
        options={[
          { value: "none", label: t.paintNone },
          { value: "solid", label: t.paintSolid },
          { value: "linear", label: t.paintLinear },
          { value: "radial", label: t.paintRadial },
        ]}
      />
      {paint.kind === "solid" && (
        <div className="grid grid-cols-[1fr_auto] gap-1.5">
          <ColorField
            label={which === "fill" ? t.fillColor : t.strokeColor}
            pickLabel={t.pickScreen}
            value={paint.color}
            onChange={(v) => {
              setAll(v);
              ed.commitSoon();
            }}
          />
          <Num
            label="%"
            title={t.opacity}
            className="w-[70px]"
            value={Math.round(paint.opacity * 100)}
            min={0}
            max={100}
            digits={0}
            onChange={(v) => {
              for (const e of els) setProp(e, which + "-opacity", v >= 100 ? null : num(v / 100, 2));
              ed.commitSoon();
            }}
          />
        </div>
      )}
      {paint.kind === "other" && (
        <p className="text-[12px] text-text-tertiary" dir="ltr">
          {paint.value}
        </p>
      )}
      {(paint.kind === "linear" || paint.kind === "radial") && <GradientEditor ed={ed} t={t} paint={paint} idx={Math.min(stopIdx, paint.stops.length - 1)} setIdx={setStopIdx} />}
    </div>
  );
}

function GradientEditor({ ed, t, paint, idx, setIdx }: { ed: Editor; t: T; paint: Extract<Paint, { kind: "linear" | "radial" }>; idx: number; setIdx: (i: number) => void }) {
  const root = ed.root!;
  const bar = useRef<HTMLDivElement>(null);
  const stops = paint.stops.length ? paint.stops : [{ offset: 0, color: "#000000", opacity: 1 }, { offset: 1, color: "#ffffff", opacity: 1 }];
  const geo = paint.kind === "linear" ? { angle: paint.angle } : { cx: paint.cx, cy: paint.cy, r: paint.r };
  const write = (next: Stop[], g: typeof geo = geo, soon = true) => {
    writeGradient(root, paint.el, next, g);
    if (soon) ed.commitSoon();
    else ed.commit();
  };
  const rgba = (s: Stop) => {
    const h = s.color.replace("#", "");
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${s.opacity})`;
  };
  const sorted = [...stops].map((s, i) => ({ ...s, i })).sort((a, b) => a.offset - b.offset);
  const css = `linear-gradient(90deg, ${sorted.map((s) => `${rgba(s)} ${s.offset * 100}%`).join(", ")})`;
  const cur = stops[idx] ?? stops[0];
  const lerp = (o: number): Stop => {
    let a = sorted[0],
      b = sorted[sorted.length - 1];
    for (let k = 0; k < sorted.length - 1; k++) if (sorted[k].offset <= o && sorted[k + 1].offset >= o) (a = sorted[k]), (b = sorted[k + 1]);
    const f = b.offset === a.offset ? 0 : (o - a.offset) / (b.offset - a.offset);
    const ca = parseInt(a.color.slice(1), 16),
      cb = parseInt(b.color.slice(1), 16);
    const ch = (sh: number) => Math.round(((ca >> sh) & 255) + (((cb >> sh) & 255) - ((ca >> sh) & 255)) * f);
    return { offset: o, color: "#" + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, "0")).join(""), opacity: a.opacity + (b.opacity - a.opacity) * f };
  };
  const drag = useRef<number | null>(null);
  const posOf = (cx: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (cx - r.left) / r.width));
  };
  return (
    <div className="space-y-2">
      <div className="pt-1" dir="ltr">
        <div
          ref={bar}
          className="relative h-6 cursor-copy rounded-md border border-border"
          style={{ background: `${css}, repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 10px 10px` }}
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget) return;
            const o = posOf(e.clientX);
            const next = [...stops, lerp(o)];
            setIdx(next.length - 1);
            write(next, geo, false);
          }}
        >
          {stops.map((s, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${t.stop} ${i + 1}`}
              className={cn("absolute top-1/2 h-7 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded border-2 shadow-xs focus-visible:shadow-focus focus-visible:outline-none", i === idx ? "border-brand-primary" : "border-surface-card")}
              style={{ left: `${s.offset * 100}%`, background: s.color }}
              onPointerDown={(e) => {
                e.stopPropagation();
                setIdx(i);
                drag.current = i;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (drag.current !== i) return;
                const next = stops.map((x, k) => (k === i ? { ...x, offset: Math.round(posOf(e.clientX) * 1000) / 1000 } : x));
                writeGradient(root, paint.el, next, geo);
                ed.emit();
              }}
              onPointerUp={() => {
                drag.current = null;
                ed.commit();
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  e.stopPropagation();
                  const d = (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 0.1 : 0.01);
                  write(stops.map((x, k) => (k === i ? { ...x, offset: Math.max(0, Math.min(1, x.offset + d)) } : x)));
                }
              }}
            />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <ColorField label={t.stopColor} pickLabel={t.pickScreen} value={cur.color} onChange={(v) => write(stops.map((x, k) => (k === idx ? { ...x, color: v } : x)))} />
        <Tiny label={t.removeStop} disabled={stops.length <= 2} onClick={() => (write(stops.filter((_, k) => k !== idx), geo, false), setIdx(0))}>
          <Trash2 aria-hidden="true" />
        </Tiny>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Num label={t.offsetShort} title={t.offset} suffix="%" digits={1} value={cur.offset * 100} min={0} max={100} onChange={(v) => write(stops.map((x, k) => (k === idx ? { ...x, offset: v / 100 } : x)))} />
        <Num label={t.alphaShort} title={t.opacity} suffix="%" digits={0} value={cur.opacity * 100} min={0} max={100} onChange={(v) => write(stops.map((x, k) => (k === idx ? { ...x, opacity: v / 100 } : x)))} />
        {paint.kind === "linear" ? (
          <Num label={t.angleShort} title={t.angle} suffix={"\u00b0"} digits={1} value={paint.angle} onChange={(v) => write(stops, { angle: v })} />
        ) : (
          <>
            <Num label="CX" title={t.centerX} suffix="%" digits={1} value={paint.cx * 100} onChange={(v) => write(stops, { cx: v / 100, cy: paint.cy, r: paint.r })} />
            <Num label="CY" title={t.centerY} suffix="%" digits={1} value={paint.cy * 100} onChange={(v) => write(stops, { cx: paint.cx, cy: v / 100, r: paint.r })} />
            <Num label="R" title={t.radius} suffix="%" digits={1} value={paint.r * 100} min={0} onChange={(v) => write(stops, { cx: paint.cx, cy: paint.cy, r: v / 100 })} />
          </>
        )}
        <Button size="sm" variant="ghost" onClick={() => write(stops.map((s) => ({ ...s, offset: 1 - s.offset })), geo, false)}>
          <ArrowLeftRight size={14} aria-hidden="true" className="me-1" />
          {t.reverse}
        </Button>
      </div>
      <p className="text-[11px] text-text-tertiary">
        <Plus size={11} aria-hidden="true" className="inline" /> {t.addStopHint}
      </p>
    </div>
  );
}

function StrokeProps({ ed, t, els }: { ed: Editor; t: T; els: Element[] }) {
  const first = els[0];
  const sw = parseFloat(getProp(first, "stroke-width") ?? computed(first, "stroke-width")) || 0;
  const dash = getProp(first, "stroke-dasharray") ?? "";
  const cap = getProp(first, "stroke-linecap") || "butt";
  const join = getProp(first, "stroke-linejoin") || "miter";
  const setAll = (name: string, v: string | null, soon = false) => {
    for (const e of els) setProp(e, name, v);
    soon ? ed.commitSoon() : ed.commit();
  };
  const preset = (k: string, w: number) => {
    const u = Math.max(1, w);
    return k === "dash" ? `${num(u * 4, 2)} ${num(u * 2, 2)}` : k === "dot" ? `${num(u * 0.01, 2)} ${num(u * 2, 2)}` : k === "dashdot" ? `${num(u * 4, 2)} ${num(u * 2, 2)} ${num(u * 0.01, 2)} ${num(u * 2, 2)}` : "";
  };
  const current = !dash || dash === "none" ? "" : DASHES.find((d) => d.v && preset(d.v, sw) === dash)?.v ?? "custom";
  return (
    <div className="space-y-2 pt-1">
      <div className="grid grid-cols-2 gap-1.5">
        <Num label={t.widthShort} title={t.strokeWidth} value={sw} min={0} step={0.5} onChange={(v) => setAll("stroke-width", num(v, 3), true)} />
        <Select
          size="sm"
          aria-label={t.dash}
          value={current}
          options={[...DASHES.map((d) => ({ value: d.v, label: t[d.k] })), ...(current === "custom" ? [{ value: "custom", label: t.dashCustom }] : [])]}
          onChange={(v) => {
            if (v === "custom") return;
            if (v === "dot" && cap === "butt") for (const e of els) setProp(e, "stroke-linecap", "round");
            setAll("stroke-dasharray", preset(v, sw) || null);
          }}
        />
      </div>
      <input
        aria-label={t.dashPattern}
        placeholder={t.dashPattern}
        dir="ltr"
        className="h-8 w-full rounded-lg border border-border bg-surface-card px-2 font-mono text-[12px] shadow-xs outline-none focus:border-brand-primary focus:shadow-focus touch:h-10"
        defaultValue={dash}
        key={dash}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v !== dash && (v === "" || /^[\d.\s,]+$/.test(v))) setAll("stroke-dasharray", v || null);
        }}
      />
      <Segmented size="sm" label={t.cap} value={cap as "butt" | "round" | "square"} onChange={(v) => setAll("stroke-linecap", v === "butt" ? null : v)} options={[{ value: "butt", label: t.capButt }, { value: "round", label: t.capRound }, { value: "square", label: t.capSquare }]} />
      <Segmented size="sm" label={t.join} value={join as "miter" | "round" | "bevel"} onChange={(v) => setAll("stroke-linejoin", v === "miter" ? null : v)} options={[{ value: "miter", label: t.joinMiter }, { value: "round", label: t.joinRound }, { value: "bevel", label: t.joinBevel }]} />
    </div>
  );
}

function TextProps({ ed, t, els }: { ed: Editor; t: T; els: Element[] }) {
  const first = els[0];
  const fam = getProp(first, "font-family") ?? computed(first, "font-family");
  const size = parseFloat(getProp(first, "font-size") ?? computed(first, "font-size")) || 16;
  const weight = getProp(first, "font-weight") ?? computed(first, "font-weight") ?? "400";
  const italic = (getProp(first, "font-style") ?? computed(first, "font-style")) === "italic";
  const anchor = getProp(first, "text-anchor") ?? computed(first, "text-anchor") ?? "start";
  const ls = parseFloat(getProp(first, "letter-spacing") ?? "0") || 0;
  const lines = textLines(first);
  const lhAttr = first.querySelector("tspan[dy]")?.getAttribute("dy") ?? "1.2em";
  const lh = parseFloat(lhAttr) || 1.2;
  const setAll = (name: string, v: string | null, soon = false) => {
    for (const e of els) setProp(e, name, v);
    soon ? ed.commitSoon() : ed.commit();
  };
  const fontOpts = FONTS.includes(fam) ? FONTS : [fam, ...FONTS];
  return (
    <Section title={t.typography}>
      {els.length === 1 && (
        <textarea
          aria-label={t.textContent}
          dir="auto"
          rows={Math.min(6, Math.max(2, lines.length))}
          className="w-full resize-y rounded-lg border border-border bg-surface-card px-2 py-1.5 text-[13px] shadow-xs outline-none focus:border-brand-primary focus:shadow-focus"
          defaultValue={lines.join("\n")}
          key={lines.join("\n")}
          onKeyDown={(e) => e.stopPropagation()}
          onBlur={(e) => {
            if (e.target.value !== lines.join("\n")) {
              setTextLines(first, e.target.value.split("\n"), lh);
              ed.commit();
            }
          }}
        />
      )}
      <Select size="sm" aria-label={t.fontFamily} searchable value={fam} options={fontOpts.map((f) => ({ value: f, label: f.split(",")[0].replace(/'/g, "") }))} onChange={(v) => setAll("font-family", v)} />
      <div className="grid grid-cols-2 gap-1.5">
        <Num label={t.sizeShort} title={t.fontSize} value={size} min={1} onChange={(v) => setAll("font-size", num(v, 2), true)} />
        <Select size="sm" aria-label={t.fontWeight} value={String(weight === "normal" ? 400 : weight === "bold" ? 700 : weight)} options={["100", "200", "300", "400", "500", "600", "700", "800", "900"].map((w) => ({ value: w, label: w }))} onChange={(v) => setAll("font-weight", v)} />
        <Num label={t.letterShort} title={t.letterSpacing} value={ls} step={0.5} onChange={(v) => setAll("letter-spacing", v ? num(v, 2) : null, true)} />
        <Num
          label={t.lineShort}
          title={t.lineHeight}
          value={lh}
          step={0.1}
          min={0.5}
          onChange={(v) => {
            for (const e of els) for (const ts of Array.from(e.querySelectorAll("tspan[dy]"))) ts.setAttribute("dy", `${num(v, 2)}em`);
            ed.commitSoon();
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-0.5">
        <Tiny label={t.bold} active={+weight >= 600 || weight === "bold"} onClick={() => setAll("font-weight", +weight >= 600 || weight === "bold" ? null : "700")}>
          <Bold aria-hidden="true" />
        </Tiny>
        <Tiny label={t.italic} active={italic} onClick={() => setAll("font-style", italic ? null : "italic")}>
          <Italic aria-hidden="true" />
        </Tiny>
        <span className="mx-1 h-5 w-px bg-border" />
        {(["start", "middle", "end"] as const).map((a) => (
          <Tiny key={a} label={a === "start" ? t.alignStart : a === "middle" ? t.alignMiddle : t.alignEnd} active={anchor === a} onClick={() => setAll("text-anchor", a === "start" ? null : a)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
              <path d={a === "start" ? "M4 6h16M4 10h10M4 14h16M4 18h10" : a === "middle" ? "M4 6h16M7 10h10M4 14h16M7 18h10" : "M4 6h16M10 10h10M4 14h16M10 18h10"} />
            </svg>
          </Tiny>
        ))}
      </div>
      <p className="text-[11px] text-text-tertiary">{t.textNote}</p>
    </Section>
  );
}

function NodeProps({ ed, t }: { ed: Editor; t: T }) {
  const n = ed.nodeSel.length;
  const subs = ed.nodesOf(ed.sel[0]);
  const total = subs?.reduce((a, s) => a + s.nodes.length, 0) ?? 0;
  return (
    <Section title={t.nodes}>
      <p className="text-[12px] text-text-secondary">{`${n} / ${total}`}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" disabled={!n} onClick={() => ed.nodeAction("corner")}>
          {t.nodeCorner}
        </Button>
        <Button size="sm" variant="secondary" disabled={!n} onClick={() => ed.nodeAction("smooth")}>
          {t.nodeSmooth}
        </Button>
        <Button size="sm" variant="secondary" disabled={!n} onClick={() => ed.nodeAction("break")}>
          {t.nodeBreak}
        </Button>
        <Button size="sm" variant="danger" disabled={!n} onClick={() => ed.nodeAction("delete")}>
          {t.nodeDelete}
        </Button>
      </div>
      <p className="text-[11px] text-text-tertiary">{t.nodeHint}</p>
    </Section>
  );
}

