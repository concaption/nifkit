"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, copyText, fmt, type ToolProps } from "./kit";
import { contrast, parseColor, toHex, type RGB } from "./color";
import { CodeOut, ColorField, Sl } from "./_design-2/ui";

type Kind = "tints" | "shades" | "tones";
type Fmt = "css" | "scss" | "tailwind" | "json" | "hex";

const mix = (a: RGB, b: RGB, w: number): RGB => ({ r: a.r + (b.r - a.r) * w, g: a.g + (b.g - a.g) * w, b: a.b + (b.b - a.b) * w, a: 1 });
const WHITE: RGB = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: RGB = { r: 0, g: 0, b: 0, a: 1 };
const GRAY: RGB = { r: 128, g: 128, b: 128, a: 1 };

/** `steps` colours from the base towards the target, excluding the base, optionally reaching the target itself. */
function scale(base: RGB, target: RGB, steps: number, includeEnd: boolean) {
  const out: string[] = [];
  for (let i = 1; i <= steps; i++) out.push(toHex(mix(base, target, includeEnd ? i / steps : i / (steps + 1))));
  return out;
}

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "color";

export default function TintShadeGenerator({ t, c }: ToolProps) {
  const [color, setColor] = useState("#2563eb");
  const [steps, setSteps] = useState(10);
  const [name, setName] = useState("brand");
  const [includeEnd, setIncludeEnd] = useState(false);
  const [view, setView] = useState<Kind | "all">("all");
  const [format, setFormat] = useState<Fmt>("css");
  const [copied, setCopied] = useState("");
  const base = parseColor(color);

  const groups = useMemo(() => {
    if (!base) return null;
    const b = { ...base, a: 1 };
    return { tints: scale(b, WHITE, steps, includeEnd), shades: scale(b, BLACK, steps, includeEnd), tones: scale(b, GRAY, steps, includeEnd) };
  }, [base?.r, base?.g, base?.b, steps, includeEnd]); // eslint-disable-line react-hooks/exhaustive-deps

  const kinds: Kind[] = view === "all" ? ["tints", "shades", "tones"] : [view];
  const pct = (i: number) => Math.round(((i + 1) / (includeEnd ? steps : steps + 1)) * 100);

  const code = useMemo(() => {
    if (!groups || !base) return "";
    const n = slug(name);
    const baseHex = toHex({ ...base, a: 1 });
    const entries: [string, string][] = [[n, baseHex]];
    for (const k of kinds) groups[k].forEach((h, i) => entries.push([`${n}-${k.slice(0, -1)}-${pct(i)}`, h]));
    if (format === "css") return `:root {\n${entries.map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n}`;
    if (format === "scss") return entries.map(([k, v]) => `$${k}: ${v};`).join("\n");
    if (format === "hex") return entries.map(([, v]) => v).join("\n");
    if (format === "json") return JSON.stringify(Object.fromEntries(entries), null, 2);
    // Tailwind: nested object under the colour name.
    const lines = [`    DEFAULT: "${baseHex}",`];
    for (const k of kinds) groups[k].forEach((h, i) => lines.push(`    "${k.slice(0, -1)}-${pct(i)}": "${h}",`));
    return `// tailwind.config.js > theme.extend.colors\n"${n}": {\n${lines.join("\n")}\n},`;
  }, [groups, kinds.join(), format, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (h: string) => {
    await copyText(h);
    setCopied(h);
    setTimeout(() => setCopied(""), 1200);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <ColorField label={t.base} value={color} onChange={setColor} className="w-full sm:w-64" />
        <Sl label={t.steps} v={steps} set={setSteps} min={3} max={20} className="w-full sm:w-56" />
        <div className="w-full sm:w-40">
          <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} dir="ltr" className="font-mono" />
        </div>
        <Check label={t.includeEnd} v={includeEnd} set={setIncludeEnd} />
      </Controls>
      <ErrorText msg={base ? null : t.invalid} />
      {groups && base && (
        <>
          <Segmented
            label={t.show}
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: t.all },
              { value: "tints", label: t.tints },
              { value: "shades", label: t.shades },
              { value: "tones", label: t.tones },
            ]}
          />
          {kinds.map((k) => (
            <Panel key={k} className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-text-primary">{t[k]}</h3>
                <span className="text-xs text-text-tertiary">{t[`${k}Hint`]}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
                {[toHex({ ...base, a: 1 }), ...groups[k]].map((h, i) => {
                  const col = parseColor(h)!;
                  const ink = contrast(col, WHITE) >= contrast(col, BLACK) ? "#ffffff" : "#000000";
                  return (
                    <button
                      key={h + i}
                      type="button"
                      onClick={() => copy(h)}
                      title={fmt(t.copyHex, { hex: h })}
                      aria-label={fmt(t.copyHex, { hex: h })}
                      className="flex h-20 min-w-0 flex-col justify-between rounded-xl border border-border p-2 text-start transition-transform hover:-translate-y-0.5 focus-visible:shadow-focus focus-visible:outline-none"
                      style={{ background: h, color: ink }}
                    >
                      <span className="text-[11px] font-medium opacity-80">{i === 0 ? t.baseShort : `${pct(i - 1)}%`}</span>
                      <span className="truncate font-mono text-[12px]" dir="ltr">
                        {copied === h ? c.copied : h}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Panel>
          ))}
          <Panel className="space-y-3">
            <Select
              label={t.format}
              value={format}
              onChange={(v) => setFormat(v as Fmt)}
              containerClassName="w-full sm:w-56"
              options={[
                { value: "css", label: t.fmtCss },
                { value: "scss", label: "SCSS" },
                { value: "tailwind", label: "Tailwind" },
                { value: "json", label: "JSON" },
                { value: "hex", label: t.fmtHex },
              ]}
            />
            <CodeOut code={code} c={c} filename={`${slug(name)}-scale.${format === "json" ? "json" : format === "scss" ? "scss" : format === "tailwind" ? "js" : format === "hex" ? "txt" : "css"}`} />
          </Panel>
        </>
      )}
    </div>
  );
}
