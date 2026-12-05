"use client";
import { useState } from "react";
import { Plus, Shuffle, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Panel, type ToolProps } from "./kit";
import { hex, mix, parseColor, randomColor } from "./_design/color";
import { ColorField } from "./_design/ui";
import { Chips, CodeTabs, GradientBar, type GStop } from "./_design/w2";

type Kind = "linear" | "radial" | "conic";
type Stop = GStop;

const PRESETS: { name: string; kind: Kind; angle: number; stops: Stop[] }[] = [
  { name: "Ocean", kind: "linear", angle: 135, stops: [{ c: "#2563eb", p: 0 }, { c: "#06b6d4", p: 100 }] },
  { name: "Sunset", kind: "linear", angle: 120, stops: [{ c: "#f97316", p: 0 }, { c: "#ec4899", p: 55 }, { c: "#8b5cf6", p: 100 }] },
  { name: "Mint", kind: "linear", angle: 160, stops: [{ c: "#d9f99d", p: 0 }, { c: "#34d399", p: 100 }] },
  { name: "Night", kind: "radial", angle: 0, stops: [{ c: "#312e81", p: 0 }, { c: "#0f172a", p: 100 }] },
  { name: "Peach", kind: "linear", angle: 45, stops: [{ c: "#fde68a", p: 0 }, { c: "#fca5a5", p: 100 }] },
  { name: "Rainbow", kind: "conic", angle: 0, stops: [{ c: "#ef4444", p: 0 }, { c: "#eab308", p: 25 }, { c: "#22c55e", p: 50 }, { c: "#3b82f6", p: 75 }, { c: "#ef4444", p: 100 }] },
];
const ANGLES = [0, 45, 90, 135, 180];

const cssOf = (kind: Kind, angle: number, stops: Stop[], shape = "circle", pos = "center", repeat = false) => {
  const list = [...stops].sort((a, b) => a.p - b.p).map((s) => `${s.c} ${s.p}%`).join(", ");
  const pre = repeat ? "repeating-" : "";
  return kind === "linear" ? `${pre}linear-gradient(${angle}deg, ${list})` : kind === "radial" ? `${pre}radial-gradient(${shape} at ${pos}, ${list})` : `${pre}conic-gradient(from ${angle}deg at ${pos}, ${list})`;
};

export default function GradientGenerator({ t, c }: ToolProps) {
  const [type, setType] = useState<Kind>("linear");
  const [angle, setAngle] = useState(135);
  const [shape, setShape] = useState("circle");
  const [pos, setPos] = useState("center");
  const [repeat, setRepeat] = useState(false);
  const [sel, setSel] = useState(1);
  const [stops, setStops] = useState<Stop[]>([
    { c: "#2563eb", p: 0 },
    { c: "#a855f7", p: 50 },
    { c: "#f43f5e", p: 100 },
  ]);
  const css = cssOf(type, angle, stops, shape, pos, repeat);
  const first = parseColor(stops[0]?.c ?? "#000");
  const code = `background: ${first ? hex(first) : "#000"};\nbackground: ${css};`;
  const tw = `bg-[${css.replace(/\s+/g, "_")}]`;
  const upd = (i: number, v: Partial<Stop>) => setStops(stops.map((x, j) => (j === i ? { ...x, ...v } : x)));
  const colorAt = (p: number) => {
    const s = [...stops].sort((a, b) => a.p - b.p);
    const b = s.find((x) => x.p >= p) ?? s[s.length - 1];
    const a = [...s].reverse().find((x) => x.p <= p) ?? s[0];
    const k = b.p === a.p ? 0 : (p - a.p) / (b.p - a.p);
    return hex({ ...mix(parseColor(a.c)!, parseColor(b.c)!, k), a: 1 });
  };
  const addAt = (p: number) => {
    if (stops.length >= 8) return;
    setStops([...stops, { c: colorAt(p), p }]);
    setSel(stops.length);
  };
  const addStop = () => {
    const s = [...stops].sort((a, b) => a.p - b.p);
    let gi = 0;
    for (let i = 0; i < s.length - 1; i++) if (s[i + 1].p - s[i].p > s[gi + 1].p - s[gi].p) gi = i;
    addAt(Math.round((s[gi].p + (s[gi + 1] ?? s[gi]).p) / 2));
  };
  const remove = () => {
    if (stops.length <= 2) return;
    setStops(stops.filter((_, j) => j !== sel));
    setSel(0);
  };
  const randomize = () => {
    const n = 2 + Math.floor(Math.random() * 2);
    setStops(Array.from({ length: n }, (_, i) => ({ c: hex(randomColor()), p: Math.round((i / (n - 1)) * 100) })));
    setAngle(Math.floor(Math.random() * 360));
    setSel(0);
  };
  const cur = stops[sel] ?? stops[0];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="order-1 min-w-0 space-y-3 lg:order-none">
        <div className="aspect-[16/9] w-full rounded-2xl border border-border" style={{ background: css }} />
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.presets}>
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              aria-label={p.name}
              title={p.name}
              className="h-9 w-14 rounded-lg border border-border transition-transform hover:scale-105 hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
              style={{ background: cssOf(p.kind, p.angle, p.stops) }}
              onClick={() => (setType(p.kind), setAngle(p.angle), setStops(p.stops), setRepeat(false), setSel(0))}
            />
          ))}
          <Button type="button" size="sm" variant="ghost" className="h-9 gap-1.5" onClick={randomize}>
            <Shuffle size={15} aria-hidden="true" />
            {t.random}
          </Button>
        </div>
      </div>
      <div className="order-3 min-w-0 lg:order-none lg:col-start-1">
        <CodeTabs
          c={c}
          tabs={[
            { id: "css", label: "CSS", code },
            { id: "tw", label: "Tailwind", code: tw },
          ]}
        />
      </div>
      <Panel className="order-2 space-y-4 lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-20 lg:self-start">
        <Chips
          label={t.type}
          value={type}
          onChange={setType}
          options={[
            { value: "linear", label: t.linear },
            { value: "radial", label: t.radial },
            { value: "conic", label: t.conic },
          ]}
        />
        <div>
          <span className="label">{t.stops}</span>
          <GradientBar stops={stops} selected={sel} onSelect={setSel} onMove={(i, p) => upd(i, { p })} onAdd={addAt} label={t.color} />
          <p className="text-xs text-text-tertiary">{t.barHint}</p>
        </div>
        {cur && (
          <div className="flex items-end gap-2">
            <ColorField label={t.color} value={cur.c} onChange={(v) => upd(sel, { c: v })} className="min-w-0 flex-1" />
            <IconButton label={t.addStop} variant="secondary" disabled={stops.length >= 8} onClick={addStop}>
              <Plus size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label={c.remove} variant="secondary" disabled={stops.length <= 2} onClick={remove}>
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        )}
        {type !== "radial" && (
          <div className="space-y-2">
            <Slider label={t.angle} value={angle} onChange={setAngle} min={0} max={360} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
            <Chips size="sm" value={angle} onChange={setAngle} options={ANGLES.map((a) => ({ value: a, label: <span dir="ltr">{a}°</span> }))} />
          </div>
        )}
        <MoreOptions c={c}>
          {type === "radial" && (
            <Select
              label={t.shape}
              value={shape}
              onChange={setShape}
              containerClassName="min-w-36 flex-1"
              options={[
                { value: "circle", label: t.circle },
                { value: "ellipse", label: t.ellipse },
              ]}
            />
          )}
          {type !== "linear" && (
            <Select
              label={t.center}
              value={pos}
              onChange={setPos}
              containerClassName="min-w-36 flex-1"
              options={["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"].map((v) => ({ value: v, label: v }))}
            />
          )}
          <Check label={t.repeating} v={repeat} set={setRepeat} />
          <div className="w-full space-y-2">
            {stops.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <button type="button" aria-label={`${t.color} ${i + 1}`} onClick={() => setSel(i)} className="h-7 w-7 shrink-0 rounded-md border border-border" style={{ background: s.c }} />
                <div className="min-w-0 flex-1">
                  <Slider value={s.p} onChange={(v) => upd(i, { p: v })} min={0} max={100} showValue={false} thumbLabel={t.position} />
                </div>
                <span className="w-10 text-end text-xs tabular-nums text-text-secondary" dir="ltr">
                  {s.p}%
                </span>
              </div>
            ))}
          </div>
        </MoreOptions>
      </Panel>
    </div>
  );
}
