"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check, MoreOptions, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { parseColor } from "./color";
import { CHECKER, CodeOut, ColorField, Sl } from "./_design-2/ui";

type Stop = { color: string; pos: number };
type Kind = "linear" | "radial" | "conic";

const PRESETS: { id: string; kind: Kind; angle: number; stops: Stop[] }[] = [
  { id: "sunset", kind: "linear", angle: 90, stops: [{ color: "#f97316", pos: 0 }, { color: "#ec4899", pos: 50 }, { color: "#8b5cf6", pos: 100 }] },
  { id: "ocean", kind: "linear", angle: 135, stops: [{ color: "#06b6d4", pos: 0 }, { color: "#3b82f6", pos: 100 }] },
  { id: "forest", kind: "linear", angle: 90, stops: [{ color: "#22c55e", pos: 0 }, { color: "#14b8a6", pos: 100 }] },
  { id: "fire", kind: "linear", angle: 0, stops: [{ color: "#facc15", pos: 0 }, { color: "#ef4444", pos: 100 }] },
  { id: "aurora", kind: "linear", angle: 120, stops: [{ color: "#a3e635", pos: 0 }, { color: "#22d3ee", pos: 50 }, { color: "#a855f7", pos: 100 }] },
  { id: "gold", kind: "linear", angle: 180, stops: [{ color: "#fde68a", pos: 0 }, { color: "#d97706", pos: 55 }, { color: "#92400e", pos: 100 }] },
  { id: "rainbow", kind: "linear", angle: 90, stops: [{ color: "#ef4444", pos: 0 }, { color: "#f59e0b", pos: 20 }, { color: "#eab308", pos: 40 }, { color: "#22c55e", pos: 60 }, { color: "#3b82f6", pos: 80 }, { color: "#a855f7", pos: 100 }] },
  { id: "chrome", kind: "linear", angle: 180, stops: [{ color: "#f8fafc", pos: 0 }, { color: "#94a3b8", pos: 50 }, { color: "#334155", pos: 51 }, { color: "#cbd5e1", pos: 100 }] },
];

const FONTS = [
  { value: "system-ui, sans-serif", label: "System sans" },
  { value: "Georgia, 'Times New Roman', serif", label: "Serif" },
  { value: "ui-monospace, Menlo, monospace", label: "Monospace" },
  { value: "Impact, 'Arial Black', sans-serif", label: "Impact" },
  { value: "'Trebuchet MS', sans-serif", label: "Trebuchet" },
  { value: "'Brush Script MT', cursive", label: "Script" },
];

export default function GradientTextGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState("Gradient text");
  const [kind, setKind] = useState<Kind>("linear");
  const [angle, setAngle] = useState(90);
  const [stops, setStops] = useState<Stop[]>(PRESETS[0].stops);
  const [size, setSize] = useState(72);
  const [weight, setWeight] = useState("800");
  const [font, setFont] = useState(FONTS[0].value);
  const [spacing, setSpacing] = useState(-1);
  const [bg, setBg] = useState("dark");
  const [animate, setAnimate] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [fallback, setFallback] = useState(true);
  const [cls, setCls] = useState("gradient-text");

  const sorted = [...stops].sort((a, b) => a.pos - b.pos);
  const list = sorted.map((s) => `${parseColor(s.color) ? s.color : "#000"} ${s.pos}%`).join(", ");
  const grad =
    kind === "linear" ? `linear-gradient(${angle}deg, ${list})` : kind === "radial" ? `radial-gradient(circle, ${list})` : `conic-gradient(from ${angle}deg, ${list})`;
  // For animation the gradient repeats its first colour at the end so the loop is seamless.
  // Two identical halves, each ending on its first colour, so shifting by one box width loops without a jump.
  const first = sorted[0]?.color ?? "#000";
  const half = (o: number) => [...sorted.map((s) => `${s.color} ${+(o + s.pos * 0.4).toFixed(2)}%`), `${first} ${o + 50}%`].join(", ");
  const animGrad = `linear-gradient(${angle}deg, ${half(0)}, ${half(50)})`;
  const anim = animate && kind === "linear";

  const css = useMemo(() => {
    const name = cls.trim().replace(/[^a-zA-Z0-9_-]/g, "") || "gradient-text";
    const lines = [
      `.${name} {`,
      fallback ? `  color: ${sorted[0]?.color ?? "#000"}; /* fallback */` : "",
      `  background: ${anim ? animGrad : grad};`,
      anim ? `  background-size: 200% auto;` : "",
      `  -webkit-background-clip: text;`,
      `  background-clip: text;`,
      `  -webkit-text-fill-color: transparent;`,
      `  color: transparent;`,
      `  font-family: ${font};`,
      `  font-size: ${size}px;`,
      `  font-weight: ${weight};`,
      spacing ? `  letter-spacing: ${spacing / 100}em;` : "",
      `  line-height: 1.1;`,
      anim ? `  animation: ${name}-shift ${speed}s linear infinite;` : "",
      `}`,
      anim ? `\n@keyframes ${name}-shift {\n  from { background-position: 0% center; }\n  to { background-position: 100% center; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .${name} { animation: none; }\n}` : "",
    ];
    return lines.filter(Boolean).join("\n");
  }, [cls, fallback, sorted, anim, animGrad, grad, font, size, weight, spacing, speed]);

  const name = cls.trim().replace(/[^a-zA-Z0-9_-]/g, "") || "gradient-text";
  const html = `<h1 class="${name}">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</h1>`;
  const tw = `bg-[${grad.replace(/\s+/g, "_")}] bg-clip-text text-transparent`;

  const bgStyle = bg === "dark" ? { background: "#0b0f19" } : bg === "light" ? { background: "#ffffff" } : CHECKER;
  const upd = (i: number, p: Partial<Stop>) => setStops(stops.map((s, j) => (j === i ? { ...s, ...p } : s)));

  return (
    <div className="space-y-4">
      <style>{`@keyframes gtg-shift { from { background-position: 0% center; } to { background-position: 100% center; } }`}</style>
      <div className="flex min-h-56 items-center justify-center overflow-hidden rounded-2xl border border-border p-6" style={bgStyle}>
        <p
          dir="auto"
          className="max-w-full break-words text-center"
          style={{
            backgroundImage: anim ? animGrad : grad,
            backgroundSize: anim ? "200% auto" : undefined,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            WebkitTextFillColor: "transparent",
            color: "transparent",
            fontFamily: font,
            fontSize: `clamp(24px, ${size / 8}vw, ${size}px)`,
            fontWeight: +weight,
            letterSpacing: `${spacing / 100}em`,
            lineHeight: 1.1,
            animation: anim ? `gtg-shift ${speed}s linear infinite` : undefined,
          }}
        >
          {text || " "}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => (setKind(p.kind), setAngle(p.angle), setStops(p.stops))}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-[13px] font-medium text-text-primary shadow-xs hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
          >
            <span className="h-4 w-4 rounded-sm" style={{ background: `linear-gradient(90deg, ${p.stops.map((s) => `${s.color} ${s.pos}%`).join(", ")})` }} />
            {t[p.id] ?? p.id}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-4">
          <Textarea label={t.text} value={text} onChange={(e) => setText(e.target.value)} rows={2} dir="auto" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label={t.font} value={font} onChange={setFont} options={FONTS} />
            <Select
              label={t.weight}
              value={weight}
              onChange={setWeight}
              options={["300", "400", "500", "600", "700", "800", "900"].map((w) => ({ value: w, label: w }))}
            />
          </div>
          <Sl label={t.size} v={size} set={setSize} min={16} max={200} unit="px" />
          <Sl label={t.spacing} v={spacing} set={setSpacing} min={-10} max={30} unit="" />
          <Segmented
            label={t.background}
            showLabel
            value={bg}
            onChange={setBg}
            options={[
              { value: "dark", label: t.dark },
              { value: "light", label: t.light },
              { value: "checker", label: t.transparent },
            ]}
          />
        </Panel>
        <Panel className="space-y-4">
          <Segmented
            label={t.type}
            showLabel
            value={kind}
            onChange={setKind}
            options={[
              { value: "linear", label: t.linear },
              { value: "radial", label: t.radial },
              { value: "conic", label: t.conic },
            ]}
          />
          {kind !== "radial" && <Sl label={t.angle} v={angle} set={setAngle} min={0} max={360} unit="°" />}
          <div className="h-3 rounded-full border border-border" style={{ background: `linear-gradient(90deg, ${list})` }} />
          <div className="space-y-3">
            {stops.map((s, i) => (
              <div key={i} className="flex flex-wrap items-end gap-3">
                <ColorField label={fmt(t.stop, { n: i + 1 })} value={s.color} onChange={(color) => upd(i, { color })} className="w-full sm:w-52" />
                <Sl label={t.position} v={s.pos} set={(pos) => upd(i, { pos })} min={0} max={100} unit="%" className="min-w-32 flex-1" />
                <IconButton label={c.remove} variant="danger" disabled={stops.length <= 2} onClick={() => setStops(stops.filter((_, j) => j !== i))}>
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
              </div>
            ))}
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={stops.length >= 8} onClick={() => setStops([...stops, { color: "#facc15", pos: 100 }])}>
              <Plus size={15} aria-hidden="true" />
              {t.addStop}
            </Button>
          </div>
          {kind === "linear" && <Check label={t.animate} v={animate} set={setAnimate} />}
          {anim && <Sl label={t.speed} v={speed} set={setSpeed} min={1} max={20} unit="s" />}
          <MoreOptions c={c}>
            <Check label={t.fallback} v={fallback} set={setFallback} />
            <div className="w-full sm:w-56">
              <label className="label" htmlFor="gtg-cls">
                {t.className}
              </label>
              <input id="gtg-cls" className="field font-mono" dir="ltr" value={cls} onChange={(e) => setCls(e.target.value)} spellCheck={false} />
            </div>
          </MoreOptions>
        </Panel>
      </div>
      <CodeOut code={css} c={c} label="CSS" filename={`${name}.css`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeOut code={html} c={c} label="HTML" />
        <CodeOut code={tw} c={c} label={t.tailwind} />
      </div>
    </div>
  );
}
