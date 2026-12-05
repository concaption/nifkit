"use client";
import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, safeGet, safeSet } from "./_converters-2/num";
import { ModeSwitch, Num } from "./_converters-2/ui";

const KEY = "nifkit:screen-ruler:pxPerMm";
const CSS_PX_PER_MM = 96 / 25.4; // what browsers assume
const CARD_W = 85.6,
  CARD_H = 53.98; // ISO/IEC 7810 ID-1 (credit card), mm

type U = "cm" | "in" | "px";

function Ruler({ unit, ppm, length, vertical, t }: { unit: U; ppm: number; length: number; vertical: boolean; t: Record<string, string> }) {
  const [hover, setHover] = useState<number | null>(null);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  const T = 64; // ruler thickness in px
  const ticks: { p: number; len: number; label?: string }[] = [];
  if (unit === "cm") {
    for (let mm = 0; mm * ppm <= length; mm++) ticks.push({ p: mm * ppm, len: mm % 10 === 0 ? 26 : mm % 5 === 0 ? 18 : 10, label: mm % 10 === 0 ? String(mm / 10) : undefined });
  } else if (unit === "in") {
    const ppi = ppm * 25.4;
    for (let s = 0; (s / 16) * ppi <= length; s++) ticks.push({ p: (s / 16) * ppi, len: s % 16 === 0 ? 28 : s % 8 === 0 ? 22 : s % 4 === 0 ? 16 : s % 2 === 0 ? 11 : 7, label: s % 16 === 0 ? String(s / 16) : undefined });
  } else {
    for (let x = 0; x <= length; x += 10) ticks.push({ p: x, len: x % 100 === 0 ? 26 : x % 50 === 0 ? 18 : 10, label: x % 100 === 0 ? String(x) : undefined });
  }
  const toUnit = (px: number) => (unit === "cm" ? px / ppm / 10 : unit === "in" ? px / ppm / 25.4 : px);
  const unitSym = unit === "cm" ? "cm" : unit === "in" ? "in" : "px";
  const pos = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(length, vertical ? e.clientY - r.top : e.clientX - r.left));
  };
  const W = vertical ? T : length,
    H = vertical ? length : T;
  const line = (p: number, cls: string) =>
    vertical ? <line x1={0} x2={T} y1={p} y2={p} className={cls} strokeWidth={1.5} /> : <line x1={p} x2={p} y1={0} y2={T} className={cls} strokeWidth={1.5} />;
  const dist = a != null && b != null ? Math.abs(b - a) : null;
  return (
    <div className="space-y-3">
      <div className={vertical ? "flex gap-4" : ""}>
        <svg
          ref={box}
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="block cursor-crosshair touch-none select-none rounded-md bg-semantic-warning/15 outline outline-1 outline-border"
          onPointerMove={(e) => setHover(pos(e))}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => {
            const p = pos(e);
            if (a == null || b != null) {
              setA(p);
              setB(null);
            } else setB(p);
          }}
          role="img"
          aria-label={t.rulerLabel}
        >
          {ticks.map((k, i) =>
            vertical ? (
              <g key={i}>
                <line x1={0} x2={k.len} y1={k.p + 0.5} y2={k.p + 0.5} className="stroke-text-primary" strokeWidth={1} />
                {k.label && k.p > 0 && (
                  <text x={k.len + 4} y={k.p + 4} className="fill-text-primary text-[11px]">
                    {k.label}
                  </text>
                )}
              </g>
            ) : (
              <g key={i}>
                <line x1={k.p + 0.5} x2={k.p + 0.5} y1={0} y2={k.len} className="stroke-text-primary" strokeWidth={1} />
                {k.label && k.p > 0 && (
                  <text x={k.p} y={k.len + 13} textAnchor="middle" className="fill-text-primary text-[11px]">
                    {k.label}
                  </text>
                )}
              </g>
            ),
          )}
          {a != null && b != null && (vertical ? <rect x={0} width={T} y={Math.min(a, b)} height={Math.abs(b - a)} className="fill-brand-primary/15" /> : <rect y={0} height={T} x={Math.min(a, b)} width={Math.abs(b - a)} className="fill-brand-primary/15" />)}
          {a != null && line(a, "stroke-brand-primary")}
          {b != null && line(b, "stroke-brand-primary")}
          {hover != null && line(hover, "stroke-semantic-error")}
        </svg>
        {vertical && (
          <div className="text-sm text-text-secondary" aria-live="polite">
            {hover != null && <div dir="ltr">{`${nf(toUnit(hover), 2)} ${unitSym}`}</div>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-text-secondary" aria-live="polite">
        {!vertical && <span dir="ltr">{hover != null ? `${t.pointer}: ${nf(toUnit(hover), 2)} ${unitSym}` : t.hoverHint}</span>}
        {dist != null ? (
          <span className="font-medium text-text-primary" dir="auto">
            {fmt(t.measured, { cm: nf(dist / ppm / 10, 2), mm: nf(dist / ppm, 1), inch: nf(dist / ppm / 25.4, 3), px: nf(dist, 0) })}
          </span>
        ) : (
          <span>{a != null ? t.clickSecond : t.clickFirst}</span>
        )}
      </div>
    </div>
  );
}

export default function ScreenRuler({ t }: ToolProps) {
  const [ppm, setPpm] = useState(CSS_PX_PER_MM);
  const [saved, setSaved] = useState<number | null>(null);
  const [unit, setUnit] = useState<U>("cm");
  const [orient, setOrient] = useState<"h" | "v">("h");
  const [method, setMethod] = useState<"card" | "diag">("card");
  const [diag, setDiag] = useState("");
  const [width, setWidth] = useState(600);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const s = Number(safeGet(KEY));
    if (s > 1 && s < 20) {
      setPpm(s);
      setSaved(s);
    }
  }, []);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const save = (v: number) => {
    setSaved(v);
    safeSet(KEY, String(v));
  };
  const D = parseNum(diag);
  const diagPpm = D > 0 && typeof screen !== "undefined" ? Math.hypot(screen.width, screen.height) / (D * 25.4) : NaN;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio : 1;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <Segmented
          value={unit}
          onChange={setUnit}
          label={t.unit}
          showLabel
          options={[
            { value: "cm", label: "cm" },
            { value: "in", label: t.inches },
            { value: "px", label: "px" },
          ]}
        />
        <Segmented
          value={orient}
          onChange={setOrient}
          label={t.orientation}
          showLabel
          options={[
            { value: "h", label: t.horizontal },
            { value: "v", label: t.vertical },
          ]}
        />
        <p className="text-sm text-text-secondary">{saved ? t.calibrated : t.notCalibrated}</p>
      </div>

      <div ref={wrap} className="panel overflow-hidden" dir="ltr">
        <Ruler unit={unit} ppm={ppm} vertical={orient === "v"} length={orient === "v" ? Math.min(720, Math.max(300, Math.round(ppm * 150))) : Math.max(200, width - 48)} t={t} />
      </div>

      <div className="panel space-y-4">
        <h2 className="text-sm font-medium text-text-primary">{t.calibrate}</h2>
        <ModeSwitch
          value={method}
          onChange={setMethod}
          label={t.method}
          options={[
            { value: "card", label: t.methodCard },
            { value: "diag", label: t.methodDiag },
          ]}
        />
        {method === "card" ? (
          <>
            <p className="text-sm text-text-secondary">{t.cardHelp}</p>
            <div className="overflow-hidden py-2" dir="ltr">
              <div
                className="relative border-2 border-dashed border-brand-primary bg-brand-primary-light/40"
                style={{ width: CARD_W * ppm, height: CARD_H * ppm, borderRadius: 3.18 * ppm }}
                aria-label={t.cardOutline}
                role="img"
              >
                <div className="absolute rounded-sm bg-semantic-warning/40" style={{ left: 9 * ppm, top: 19 * ppm, width: 11 * ppm, height: 9 * ppm }} />
                <span className="absolute bottom-2 end-3 text-xs text-text-secondary">85.60 × 53.98 mm</span>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <IconButton label={t.smaller} variant="secondary" size="md" onClick={() => setPpm((p) => Math.max(1.5, +(p - 0.01).toFixed(3)))}>
                <Minus size={16} aria-hidden="true" />
              </IconButton>
              <div className="min-w-48 flex-1">
                <Slider label={t.cardSize} value={ppm} onChange={setPpm} min={1.5} max={12} step={0.005} showValue formatValue={(v) => `${(v * 25.4).toFixed(1)} px/in`} />
              </div>
              <IconButton label={t.larger} variant="secondary" size="md" onClick={() => setPpm((p) => Math.min(12, +(p + 0.01).toFixed(3)))}>
                <Plus size={16} aria-hidden="true" />
              </IconButton>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <Num className="max-w-xs" label={t.diagonal} value={diag} onChange={setDiag} suffix="in" hint={fmt(t.screenPx, { w: typeof screen !== "undefined" ? screen.width : 0, h: typeof screen !== "undefined" ? screen.height : 0 })} />
            <ErrorText msg={diag && !(D > 0) ? t.badDiag : null} />
            <Button variant="secondary" disabled={!Number.isFinite(diagPpm)} onClick={() => setPpm(diagPpm)}>
              {t.applyDiag}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => save(ppm)}>
            {t.save}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setPpm(CSS_PX_PER_MM);
              setSaved(null);
              safeSet(KEY, null);
            }}
          >
            {t.reset}
          </Button>
        </div>
      </div>

      <Stats>
        <Stat label={t.pxPerCm} value={nf(ppm * 10, 2)} />
        <Stat label={t.pxPerIn} value={nf(ppm * 25.4, 1)} hint={t.cssPx} />
        <Stat label={t.devicePpi} value={nf(ppm * 25.4 * dpr, 0)} hint={fmt(t.dprHint, { dpr: nf(dpr, 2) })} />
        <Stat label={t.scale} value={`${nf((ppm / CSS_PX_PER_MM) * 100, 1)}%`} hint={t.scaleHint} />
      </Stats>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
