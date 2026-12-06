"use client";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { Presets, Sl } from "./_design/a-ui";

// Sample fill for the shape preview (content, not chrome): a fixed gradient so the clipped shape reads on any theme.
const PREVIEW_FILL = "bg-gradient-to-br from-orange-500 to-violet-500";

type P = [number, number];
type Shape = "polygon" | "circle" | "ellipse" | "inset";

const PRESETS: Record<string, P[]> = {
  triangle: [[50, 0], [100, 100], [0, 100]],
  trapezoid: [[20, 0], [80, 0], [100, 100], [0, 100]],
  parallelogram: [[25, 0], [100, 0], [75, 100], [0, 100]],
  rhombus: [[50, 0], [100, 50], [50, 100], [0, 50]],
  pentagon: [[50, 0], [100, 38], [82, 100], [18, 100], [0, 38]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  octagon: [[30, 0], [70, 0], [100, 30], [100, 70], [70, 100], [30, 100], [0, 70], [0, 30]],
  star: [[50, 0], [61, 35], [98, 35], [68, 57], [79, 91], [50, 70], [21, 91], [32, 57], [2, 35], [39, 35]],
  arrowRight: [[0, 30], [60, 30], [60, 10], [100, 50], [60, 90], [60, 70], [0, 70]],
  arrowLeft: [[40, 10], [40, 30], [100, 30], [100, 70], [40, 70], [40, 90], [0, 50]],
  chevron: [[0, 0], [75, 0], [100, 50], [75, 100], [0, 100], [25, 50]],
  cross: [[35, 0], [65, 0], [65, 35], [100, 35], [100, 65], [65, 65], [65, 100], [35, 100], [35, 65], [0, 65], [0, 35], [35, 35]],
  message: [[0, 0], [100, 0], [100, 75], [75, 75], [75, 100], [50, 75], [0, 75]],
  bevel: [[20, 0], [80, 0], [100, 20], [100, 80], [80, 100], [20, 100], [0, 80], [0, 20]],
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number) => Math.max(0, Math.min(100, n));

export default function ClipPathGenerator({ t, c }: ToolProps) {
  const [shape, setShape] = useState<Shape>("polygon");
  const [pts, setPts] = useState<P[]>(PRESETS.star);
  const [sel, setSel] = useState(0);
  const [snap, setSnap] = useState(true);
  const [circle, setCircle] = useState({ r: 45, x: 50, y: 50 });
  const [ellipse, setEllipse] = useState({ rx: 45, ry: 32, x: 50, y: 50 });
  const [inset, setInset] = useState({ top: 10, right: 10, bottom: 10, left: 10, round: 16 });
  const [showOutside, setShowOutside] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);

  const value =
    shape === "polygon"
      ? `polygon(${pts.map(([x, y]) => `${r1(x)}% ${r1(y)}%`).join(", ")})`
      : shape === "circle"
        ? `circle(${circle.r}% at ${circle.x}% ${circle.y}%)`
        : shape === "ellipse"
          ? `ellipse(${ellipse.rx}% ${ellipse.ry}% at ${ellipse.x}% ${ellipse.y}%)`
          : `inset(${inset.top}% ${inset.right}% ${inset.bottom}% ${inset.left}%${inset.round ? ` round ${inset.round}px` : ""})`;

  const toPct = (e: PointerEvent): P => {
    const b = box.current!.getBoundingClientRect();
    let x = clamp(((e.clientX - b.left) / b.width) * 100);
    const y = clamp(((e.clientY - b.top) / b.height) * 100);
    // The preview box is physical left-to-right even in RTL pages.
    if (snap) return [Math.round(x), Math.round(y)];
    x = r1(x);
    return [x, r1(y)];
  };
  const move = (i: number, p: P) => setPts((a) => a.map((q, j) => (j === i ? p : q)));
  const onKey = (i: number) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const d: Record<string, P> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (d[e.key]) {
      e.preventDefault();
      const [x, y] = pts[i];
      move(i, [clamp(x + d[e.key][0]), clamp(y + d[e.key][1])]);
    } else if ((e.key === "Delete" || e.key === "Backspace") && pts.length > 3) {
      e.preventDefault();
      setPts(pts.filter((_, j) => j !== i));
      setSel(Math.max(0, i - 1));
    }
  };
  const addPoint = () => {
    const a = pts[sel], b = pts[(sel + 1) % pts.length];
    const np: P = [r1((a[0] + b[0]) / 2), r1((a[1] + b[1]) / 2)];
    setPts([...pts.slice(0, sel + 1), np, ...pts.slice(sel + 1)]);
    setSel(sel + 1);
  };
  const css = `.shape {\n  clip-path: ${value};\n}`;
  const html = `<div class="shape" style="width: 300px; height: 300px; background: linear-gradient(135deg, #f97316, #8b5cf6); clip-path: ${value};"></div>`;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.shape}
          showLabel
          value={shape}
          onChange={setShape}
          options={[
            { value: "polygon", label: t.polygon },
            { value: "circle", label: t.circle },
            { value: "ellipse", label: t.ellipse },
            { value: "inset", label: t.inset },
          ]}
        />
        {shape === "polygon" && (
          <Presets
            label={t.presets}
            items={Object.keys(PRESETS).map((k) => ({ name: t[k] ?? k, v: k }))}
            onPick={(k) => {
              setPts(PRESETS[k]);
              setSel(0);
            }}
          />
        )}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel className="min-w-0">
          <div dir="ltr" className="mx-auto w-full max-w-[460px] p-3">
            <div
              ref={box}
              className="relative aspect-square w-full touch-none select-none"
              onPointerMove={(e) => drag.current !== null && move(drag.current, toPct(e))}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              {showOutside && <div className={"absolute inset-0 rounded-md opacity-15 " + PREVIEW_FILL} />}
              <div className={"absolute inset-0 " + PREVIEW_FILL} style={{ clipPath: value }} />
              <div className="pointer-events-none absolute inset-0 rounded-md border border-dashed border-border-hover" />
              {shape === "polygon" &&
                pts.map(([x, y], i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={fmt(t.point, { n: i + 1, x: r1(x), y: r1(y) })}
                    className={"absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white shadow-elevated focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary " + (i === sel ? "bg-brand-primary" : "bg-slate-800")}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      (e.currentTarget as HTMLElement).focus();
                      drag.current = i;
                      setSel(i);
                    }}
                    onPointerMove={(e) => drag.current === i && move(i, toPct(e))}
                    onPointerUp={() => (drag.current = null)}
                    onFocus={() => setSel(i)}
                    onKeyDown={onKey(i)}
                  />
                ))}
            </div>
          </div>
          {shape === "polygon" && <p className="mt-2 text-center text-xs text-text-tertiary">{t.dragHint}</p>}
        </Panel>
        <Panel className="min-w-0 space-y-4">
          {shape === "polygon" && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={addPoint}>
                  {t.addPoint}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pts.length <= 3}
                  onClick={() => {
                    setPts(pts.filter((_, j) => j !== sel));
                    setSel(Math.max(0, sel - 1));
                  }}
                >
                  {t.removePoint}
                </Button>
              </div>
              <Check label={t.snap} v={snap} set={setSnap} />
              <p className="text-sm text-text-secondary">{fmt(t.pointCount, { n: pts.length })}</p>
              {pts[sel] && (
                <>
                  <Sl label={fmt(t.pointX, { n: sel + 1 })} v={pts[sel][0]} set={(x) => move(sel, [x, pts[sel][1]])} min={0} max={100} step={0.5} unit="%" />
                  <Sl label={fmt(t.pointY, { n: sel + 1 })} v={pts[sel][1]} set={(y) => move(sel, [pts[sel][0], y])} min={0} max={100} step={0.5} unit="%" />
                </>
              )}
            </>
          )}
          {shape === "circle" && (
            <>
              <Sl label={t.radius} v={circle.r} set={(r) => setCircle({ ...circle, r })} min={0} max={75} unit="%" />
              <Sl label={t.centerX} v={circle.x} set={(x) => setCircle({ ...circle, x })} min={0} max={100} unit="%" />
              <Sl label={t.centerY} v={circle.y} set={(y) => setCircle({ ...circle, y })} min={0} max={100} unit="%" />
            </>
          )}
          {shape === "ellipse" && (
            <>
              <Sl label={t.radiusX} v={ellipse.rx} set={(rx) => setEllipse({ ...ellipse, rx })} min={0} max={100} unit="%" />
              <Sl label={t.radiusY} v={ellipse.ry} set={(ry) => setEllipse({ ...ellipse, ry })} min={0} max={100} unit="%" />
              <Sl label={t.centerX} v={ellipse.x} set={(x) => setEllipse({ ...ellipse, x })} min={0} max={100} unit="%" />
              <Sl label={t.centerY} v={ellipse.y} set={(y) => setEllipse({ ...ellipse, y })} min={0} max={100} unit="%" />
            </>
          )}
          {shape === "inset" && (
            <>
              {(["top", "right", "bottom", "left"] as const).map((k) => (
                <Sl key={k} label={t[k]} v={inset[k]} set={(v) => setInset({ ...inset, [k]: v })} min={0} max={50} unit="%" />
              ))}
              <Sl label={t.round} v={inset.round} set={(round) => setInset({ ...inset, round })} min={0} max={120} unit="px" />
            </>
          )}
          <Check label={t.showOutside} v={showOutside} set={setShowOutside} />
        </Panel>
      </div>
      <CodeTabs
        c={c}
        tabs={[
          { id: "css", label: "CSS", code: css, filename: "clip-path.css" },
          { id: "value", label: t.valueOnly, code: value },
          { id: "html", label: "HTML", code: html },
          { id: "tw", label: "Tailwind", code: `[clip-path:${value.replace(/\s*,\s*/g, ",").replace(/\s+/g, "_")}]` },
        ]}
      />
    </div>
  );
}
