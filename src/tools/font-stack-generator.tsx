"use client";
import { useState } from "react";
import { Check, Controls, CopyButton, Panel, Segmented, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { Sl } from "./_design/a-ui";

// Stacks built from fonts that ship with Windows, macOS/iOS, Android and common Linux desktops,
// ending in a generic family so something sensible always renders.
const STACKS: { id: string; fonts: string[] }[] = [
  { id: "system", fonts: ["system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Ubuntu", "Cantarell", "Noto Sans", "Helvetica Neue", "Arial", "sans-serif", "Apple Color Emoji", "Segoe UI Emoji"] },
  { id: "neoGrotesque", fonts: ["Inter", "Roboto", "Helvetica Neue", "Arial Nova", "Nimbus Sans", "Arial", "sans-serif"] },
  { id: "humanist", fonts: ["Seravek", "Gill Sans Nova", "Ubuntu", "Calibri", "DejaVu Sans", "source-sans-pro", "sans-serif"] },
  { id: "geometric", fonts: ["Avenir", "Montserrat", "Corbel", "URW Gothic", "source-sans-pro", "sans-serif"] },
  { id: "classicalHumanist", fonts: ["Optima", "Candara", "Noto Sans", "source-sans-pro", "sans-serif"] },
  { id: "rounded", fonts: ["ui-rounded", "Hiragino Maru Gothic ProN", "Quicksand", "Comfortaa", "Manjari", "Arial Rounded MT", "Arial Rounded MT Bold", "Calibri", "source-sans-pro", "sans-serif"] },
  { id: "industrial", fonts: ["Bahnschrift", "DIN Alternate", "Franklin Gothic Medium", "Nimbus Sans Narrow", "sans-serif-condensed", "sans-serif"] },
  { id: "transitional", fonts: ["Charter", "Bitstream Charter", "Sitka Text", "Cambria", "serif"] },
  { id: "oldStyle", fonts: ["Iowan Old Style", "Palatino Linotype", "URW Palladio L", "P052", "serif"] },
  { id: "didone", fonts: ["Didot", "Bodoni MT", "Noto Serif Display", "URW Palladio L", "P052", "Sylfaen", "serif"] },
  { id: "slab", fonts: ["Rockwell", "Rockwell Nova", "Roboto Slab", "DejaVu Serif", "Sitka Small", "serif"] },
  { id: "antique", fonts: ["Superclarendon", "Bookman Old Style", "URW Bookman", "URW Bookman L", "Georgia Pro", "Georgia", "serif"] },
  { id: "monoCode", fonts: ["ui-monospace", "SFMono-Regular", "SF Mono", "Cascadia Code", "Cascadia Mono", "Menlo", "Consolas", "Liberation Mono", "DejaVu Sans Mono", "monospace"] },
  { id: "monoSlab", fonts: ["Nimbus Mono PS", "Courier New", "Courier", "monospace"] },
  { id: "handwritten", fonts: ["Segoe Print", "Bradley Hand", "Chilanka", "TSCu_Comic", "casual", "cursive"] },
];

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-monospace", "ui-rounded", "ui-serif", "ui-sans-serif", "emoji", "math", "fangsong", "-apple-system", "BlinkMacSystemFont", "casual", "sans-serif-condensed"]);
const quote = (f: string) => (GENERIC.has(f) || /^[a-zA-Z-]+$/.test(f) ? f : `"${f}"`);
const stackCss = (fonts: string[]) => fonts.map(quote).join(", ");

/** Rough check of which fonts this device has (canvas width compared with the fallback). */
function installed(font: string): boolean | null {
  if (typeof document === "undefined" || GENERIC.has(font)) return null;
  try {
    return document.fonts.check(`16px "${font}"`) && measure(font);
  } catch {
    return null;
  }
}
let ctx: CanvasRenderingContext2D | null = null;
function measure(font: string) {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return true;
  const sample = "mmmmmmmmmmlli1WQ@#";
  return ["monospace", "serif", "sans-serif"].some((g) => {
    ctx!.font = `32px ${g}`;
    const a = ctx!.measureText(sample).width;
    ctx!.font = `32px "${font}", ${g}`;
    return ctx!.measureText(sample).width !== a;
  });
}

export default function FontStackGenerator({ t, c }: ToolProps) {
  const [sel, setSel] = useState("system");
  const [sample, setSample] = useState("The quick brown fox jumps over the lazy dog 0123456789");
  const [size, setSize] = useState(22);
  const [weight, setWeight] = useState<"400" | "700">("400");
  const [asVar, setAsVar] = useState(false);
  const cur = STACKS.find((s) => s.id === sel)!;
  const value = stackCss(cur.fonts);
  const css = asVar ? `:root {\n  --font-${sel.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}: ${value};\n}\n\nbody {\n  font-family: var(--font-${sel.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())});\n}` : `body {\n  font-family: ${value};\n}`;
  const tw = `// tailwind.config.js\ntheme: {\n  extend: {\n    fontFamily: {\n      ${sel}: [${cur.fonts.map((f) => `'${f}'`).join(", ")}],\n    },\n  },\n}`;
  const tw4 = `@theme {\n  --font-${sel.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}: ${value};\n}`;
  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <label className="label" htmlFor="fs-sample">
            {t.sample}
          </label>
          <input id="fs-sample" className="field" dir="auto" value={sample} onChange={(e) => setSample(e.target.value)} />
        </div>
        <Sl label={t.size} v={size} set={setSize} min={12} max={48} unit="px" className="w-48" />
        <Segmented label={t.weight} showLabel value={weight} onChange={setWeight} options={[{ value: "400", label: t.regular }, { value: "700", label: t.bold }]} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2" role="radiogroup" aria-label={t.stacks}>
          {STACKS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={sel === s.id}
              onClick={() => setSel(s.id)}
              className={"block w-full rounded-2xl border p-3 text-start transition-colors " + (sel === s.id ? "border-brand-primary bg-brand-primary-light/40" : "border-border bg-surface-card hover:border-border-hover")}
            >
              <span className="block text-xs font-medium text-text-secondary">{t[s.id]}</span>
              <span dir="auto" className="mt-1 block truncate text-text-primary" style={{ fontFamily: stackCss(s.fonts), fontSize: size, fontWeight: Number(weight) }}>
                {sample || t[s.id]}
              </span>
            </button>
          ))}
        </div>
        <div className="min-w-0 space-y-4">
          <Panel className="min-w-0 space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t[sel]}</h2>
            <p className="text-sm text-text-secondary">{t[`${sel}Desc`]}</p>
            <p dir="auto" className="break-words text-text-primary" style={{ fontFamily: value, fontSize: size * 1.4, fontWeight: Number(weight) }}>
              {sample}
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="label mb-0">{t.fonts}</span>
              <CopyButton text={value} c={c} />
            </div>
            <ul dir="ltr" className="flex flex-wrap gap-1.5">
              {cur.fonts.map((f) => {
                const ok = installed(f);
                return (
                  <li key={f} className={"rounded-lg border px-2 py-1 font-mono text-xs " + (ok === null ? "border-border text-text-secondary" : ok ? "border-semantic-success text-text-primary" : "border-border text-text-tertiary line-through decoration-text-tertiary/50")} title={ok === null ? t.generic : ok ? t.onDevice : t.notOnDevice}>
                    {f}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-text-tertiary">{t.deviceHint}</p>
          </Panel>
          <Check label={t.asVar} v={asVar} set={setAsVar} />
          <CodeTabs
            c={c}
            tabs={[
              { id: "css", label: "CSS", code: css },
              { id: "value", label: t.valueOnly, code: `font-family: ${value};` },
              { id: "tw4", label: "Tailwind v4", code: tw4 },
              { id: "tw3", label: "Tailwind v3", code: tw },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
