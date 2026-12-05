"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Download, Trash2, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Panel, Segmented, download, type ToolProps } from "./kit";
import { Swatches } from "./_media/ui";

// Handwriting fonts from Google Fonts (SIL Open Font License), loaded only when Type mode is opened.
const FONTS = ["Dancing Script", "Great Vibes", "Sacramento", "Allura", "Alex Brush", "Mr Dafoe", "Homemade Apple", "Caveat", "Satisfy", "Herr Von Muellerhoff", "Meddon", "La Belle Aurore"];
const FONT_CSS = "https://fonts.googleapis.com/css2?" + FONTS.map((f) => "family=" + f.replace(/ /g, "+")).join("&") + "&display=swap";
const INKS = ["#111111", "#1a3a8f", "#0b5394", "#7a1f1f"];

function useSignatureFonts(on: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!on) return;
    let el = document.getElementById("nifkit-sig-fonts") as HTMLLinkElement | null;
    if (!el) {
      el = document.createElement("link");
      el.id = "nifkit-sig-fonts";
      el.rel = "stylesheet";
      el.href = FONT_CSS;
      document.head.appendChild(el);
    }
    Promise.all(FONTS.map((f) => document.fonts.load(`48px "${f}"`)))
      .catch(() => undefined)
      .then(() => setReady(true));
  }, [on]);
  return ready;
}

type Pt = { x: number; y: number; w: number };
type Stroke = Pt[];

/** Ink width from pen speed: fast strokes get thinner, like a real pen. */
function widthAt(prev: Pt | undefined, x: number, y: number, dt: number, base: number) {
  if (!prev) return base;
  const v = Math.hypot(x - prev.x, y - prev.y) / Math.max(1, dt);
  const target = base * Math.max(0.45, Math.min(1.25, 1.3 - v * 0.6));
  return prev.w * 0.7 + target * 0.3;
}

/** Smooth segments: quadratic curves through midpoints, one segment per point with its own width. */
function segments(s: Stroke) {
  const out: { d: string; w: number }[] = [];
  if (s.length === 1) return [{ d: `M${s[0].x} ${s[0].y}l0.01 0`, w: s[0].w }];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1],
      b = s[i];
    const p0 = i === 1 ? a : { x: (s[i - 2].x + a.x) / 2, y: (s[i - 2].y + a.y) / 2 };
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const end = i === s.length - 1 ? b : m;
    out.push({ d: `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)}Q${a.x.toFixed(1)} ${a.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`, w: (a.w + b.w) / 2 });
  }
  return out;
}

function bounds(strokes: Stroke[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of strokes)
    for (const p of s) {
      x0 = Math.min(x0, p.x - p.w);
      y0 = Math.min(y0, p.y - p.w);
      x1 = Math.max(x1, p.x + p.w);
      y1 = Math.max(y1, p.y + p.w);
    }
  return { x0, y0, x1, y1 };
}

const BOARD_W = 900,
  BOARD_H = 300;

export default function SignatureMaker({ t }: ToolProps) {
  const [mode, setMode] = useState<"type" | "draw">("type");
  const [name, setName] = useState("Alex Morgan");
  const [font, setFont] = useState(FONTS[0]);
  const [ink, setInk] = useState(INKS[1]);
  const [size, setSize] = useState(96);
  const [slant, setSlant] = useState(0);
  const [pen, setPen] = useState(3);
  const [white, setWhite] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const fontsReady = useSignatureFonts(mode === "type");
  const pad = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ s: Stroke; t: number } | null>(null);

  /* ---------- draw ---------- */
  const paint = useCallback(() => {
    const cv = pad.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    g.clearRect(0, 0, cv.width, cv.height);
    g.strokeStyle = ink;
    g.lineCap = "round";
    g.lineJoin = "round";
    const all = live.current ? [...strokes, live.current.s] : strokes;
    for (const s of all)
      for (const seg of segments(s)) {
        g.lineWidth = seg.w;
        g.stroke(new Path2D(seg.d));
      }
  }, [strokes, ink]);
  useEffect(paint, [paint, mode]);

  const pos = (e: React.PointerEvent) => {
    const r = pad.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * BOARD_W, y: ((e.clientY - r.top) / r.height) * BOARD_H };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    pad.current!.setPointerCapture(e.pointerId);
    const p = pos(e);
    live.current = { s: [{ ...p, w: pen * 1.6 }], t: e.timeStamp };
    paint();
  };
  const move = (e: React.PointerEvent) => {
    const l = live.current;
    if (!l) return;
    const p = pos(e);
    const last = l.s[l.s.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5) return;
    l.s.push({ ...p, w: widthAt(last, p.x, p.y, e.timeStamp - l.t, pen * 1.6) });
    l.t = e.timeStamp;
    paint();
  };
  const up = () => {
    if (live.current) setStrokes((s) => [...s, live.current!.s]);
    live.current = null;
  };

  /* ---------- export ---------- */
  const typedCanvas = (scale: number) => {
    const cv = document.createElement("canvas");
    const g = cv.getContext("2d")!;
    const px = size * scale;
    const f = `${px}px "${font}", cursive`;
    g.font = f;
    const m = g.measureText(name);
    const skew = Math.tan((-slant * Math.PI) / 180);
    const asc = m.actualBoundingBoxAscent,
      desc = m.actualBoundingBoxDescent;
    const extra = Math.abs(skew) * (asc + desc);
    const margin = px * 0.15;
    cv.width = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight + extra + margin * 2);
    cv.height = Math.ceil(asc + desc + margin * 2);
    if (white) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, cv.width, cv.height);
    }
    g.font = f;
    g.fillStyle = ink;
    g.textBaseline = "alphabetic";
    // x' = x + skew * y: shift so the most-leaning point (top or bottom) still starts at the margin.
    const lean = Math.min(-skew * asc, skew * desc);
    g.setTransform(1, 0, skew, 1, margin + m.actualBoundingBoxLeft - lean, margin + asc);
    g.fillText(name, 0, 0);
    return cv;
  };

  const drawnCanvas = (scale: number) => {
    const b = bounds(strokes);
    const m = 12;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil((b.x1 - b.x0 + m * 2) * scale);
    cv.height = Math.ceil((b.y1 - b.y0 + m * 2) * scale);
    const g = cv.getContext("2d")!;
    if (white) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, cv.width, cv.height);
    }
    g.setTransform(scale, 0, 0, scale, (m - b.x0) * scale, (m - b.y0) * scale);
    g.strokeStyle = ink;
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const s of strokes)
      for (const seg of segments(s)) {
        g.lineWidth = seg.w;
        g.stroke(new Path2D(seg.d));
      }
    return cv;
  };

  const svg = () => {
    const b = bounds(strokes);
    const m = 12;
    const w = b.x1 - b.x0 + m * 2,
      h = b.y1 - b.y0 + m * 2;
    const paths = strokes.flatMap((s) => segments(s).map((seg) => `<path d="${seg.d}" stroke-width="${seg.w.toFixed(2)}"/>`)).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" width="${Math.round(w)}" height="${Math.round(h)}">${white ? `<rect width="100%" height="100%" fill="#fff"/>` : ""}<g transform="translate(${(m - b.x0).toFixed(1)} ${(m - b.y0).toFixed(1)})" fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
  };

  const savePng = (scale: number) => {
    const cv = mode === "type" ? typedCanvas(scale) : drawnCanvas(scale);
    cv.toBlob((b) => b && download(b, `signature${scale > 1 ? `@${scale}x` : ""}.png`), "image/png");
  };

  const empty = mode === "type" ? !name.trim() : strokes.length === 0;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          showLabel
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "type", label: t.typeIt },
            { value: "draw", label: t.drawIt },
          ]}
        />
        {mode === "type" && (
          <div className="min-w-56 flex-1">
            <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} dir="auto" />
          </div>
        )}
        <Swatches label={t.ink} value={ink} onChange={setInk} colors={INKS} />
        {mode === "type" ? (
          <>
            <div className="w-48">
              <Slider label={t.size} value={size} onChange={setSize} min={40} max={160} step={2} formatValue={(v) => `${v} px`} thumbLabel={t.size} />
            </div>
            <div className="w-48">
              <Slider label={t.slant} value={slant} onChange={setSlant} min={-20} max={20} step={1} formatValue={(v) => `${v}°`} thumbLabel={t.slant} />
            </div>
          </>
        ) : (
          <div className="w-48">
            <Slider label={t.pen} value={pen} onChange={setPen} min={1} max={8} step={0.5} formatValue={(v) => `${v}`} thumbLabel={t.pen} />
          </div>
        )}
        <Check label={t.whiteBg} v={white} set={setWhite} />
      </Controls>

      {mode === "type" ? (
        <>
          <Panel className="grid place-items-center overflow-hidden bg-[repeating-conic-gradient(rgb(128_128_128/0.08)_0_25%,transparent_0_50%)] bg-[length:20px_20px]">
            <p className="max-w-full overflow-hidden whitespace-nowrap px-2 py-6 leading-normal" style={{ fontFamily: `"${font}", cursive`, fontSize: Math.min(size, 120), color: ink, transform: `skewX(${-slant}deg)` }} dir="auto">
              {name || t.name}
            </p>
          </Panel>
          <div>
            <span className="label">{t.font}</span>
            {!fontsReady && <p className="mb-2 text-xs text-text-tertiary">{t.loadingFonts}</p>}
            <div role="radiogroup" aria-label={t.font} className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FONTS.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={f === font}
                  onClick={() => setFont(f)}
                  className={cn(
                    "flex min-h-20 flex-col items-start justify-center gap-1 overflow-hidden rounded-xl border px-3 py-2 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    f === font ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover",
                  )}
                >
                  <span className="w-full truncate text-3xl text-text-primary" style={{ fontFamily: `"${f}", cursive` }} dir="auto">
                    {name || "Signature"}
                  </span>
                  <span className="text-xs text-text-tertiary">{f}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <Panel className="space-y-3">
          <div className="relative overflow-hidden rounded-xl border border-border bg-white">
            <canvas
              ref={pad}
              width={BOARD_W}
              height={BOARD_H}
              aria-label={t.padLabel}
              role="img"
              className="block aspect-[3/1] w-full cursor-crosshair touch-none"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            />
            <div className="pointer-events-none absolute inset-x-[8%] bottom-[22%] border-b border-dashed border-[#c4c4c4]" />
            {!strokes.length && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-[#9a9a9a]">{t.signHere}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))}>
              <Undo2 size={15} aria-hidden="true" />
              {t.undo}
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={!strokes.length} onClick={() => setStrokes([])}>
              <Trash2 size={15} aria-hidden="true" />
              {t.clear}
            </Button>
          </div>
        </Panel>
      )}

      <Panel className="flex flex-wrap items-center gap-2">
        <Button variant="primary" className="gap-1.5" disabled={empty} onClick={() => savePng(2)}>
          <Download size={15} aria-hidden="true" />
          PNG
        </Button>
        <Button variant="secondary" className="gap-1.5" disabled={empty} onClick={() => savePng(4)}>
          <Download size={15} aria-hidden="true" />
          {t.pngLarge}
        </Button>
        {mode === "draw" && (
          <Button variant="secondary" className="gap-1.5" disabled={empty} onClick={() => download(svg(), "signature.svg", "image/svg+xml")}>
            <Download size={15} aria-hidden="true" />
            SVG
          </Button>
        )}
        <p className="w-full text-xs text-text-tertiary">{mode === "type" ? t.typeNote : t.drawNote}</p>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.legal}</p>
    </div>
  );
}
