"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Controls, Field, MoreOptions, Panel, Segmented, Check, fmt, type ToolProps } from "./kit";
import { parseColor } from "./color";
import { CodeOut, hex6 } from "./_design-2/ui";

type Group = "color" | "spacing" | "font" | "fontSize" | "radius" | "shadow";
type Row = { name: string; value: string };
type Fmt = "css" | "scss" | "json" | "tailwind" | "js";
const GROUPS: Group[] = ["color", "spacing", "font", "fontSize", "radius", "shadow"];
const PREFIX: Record<Group, string> = { color: "color", spacing: "space", font: "font", fontSize: "text", radius: "radius", shadow: "shadow" };
const DTCG: Record<Group, string> = { color: "color", spacing: "dimension", font: "fontFamily", fontSize: "dimension", radius: "dimension", shadow: "shadow" };

const INITIAL: Record<Group, Row[]> = {
  color: [
    { name: "primary", value: "#2563eb" },
    { name: "secondary", value: "#7c3aed" },
    { name: "text", value: "#0f172a" },
    { name: "muted", value: "#64748b" },
    { name: "surface", value: "#ffffff" },
    { name: "border", value: "#e2e8f0" },
  ],
  spacing: [],
  font: [
    { name: "sans", value: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
    { name: "serif", value: "Georgia, 'Times New Roman', serif" },
    { name: "mono", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
  ],
  fontSize: [],
  radius: [
    { name: "sm", value: "4px" },
    { name: "md", value: "8px" },
    { name: "lg", value: "16px" },
    { name: "full", value: "9999px" },
  ],
  shadow: [
    { name: "sm", value: "0 1px 2px rgb(0 0 0 / 0.06)" },
    { name: "md", value: "0 4px 12px rgb(0 0 0 / 0.1)" },
  ],
};

const SIZE_NAMES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"];
const clean = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/^-+|-+$/g, "");
const round = (n: number) => +n.toFixed(3);

export default function CssVariablesGenerator({ t, c }: ToolProps) {
  const [rows, setRows] = useState(INITIAL);
  const [tab, setTab] = useState<Group>("color");
  const [prefix, setPrefix] = useState("");
  const [unit, setUnit] = useState<"px" | "rem">("rem");
  const [spaceBase, setSpaceBase] = useState("4");
  const [spaceCount, setSpaceCount] = useState("8");
  const [typeBase, setTypeBase] = useState("16");
  const [ratio, setRatio] = useState("1.25");
  const [format, setFormat] = useState<Fmt>("css");
  const [groupPrefix, setGroupPrefix] = useState(true);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState("");

  const toUnit = (px: number) => (unit === "rem" ? `${round(px / 16)}rem` : `${round(px)}px`);
  const spacing: Row[] = useMemo(() => {
    const b = Math.max(1, +spaceBase || 4);
    const n = Math.min(24, Math.max(1, +spaceCount || 8));
    return [...rows.spacing, ...Array.from({ length: n }, (_, i) => ({ name: String(i + 1), value: toUnit(b * (i + 1)) }))].filter((r, i, a) => a.findIndex((x) => x.name === r.name) === i);
  }, [rows.spacing, spaceBase, spaceCount, unit]); // eslint-disable-line react-hooks/exhaustive-deps
  const sizes: Row[] = useMemo(() => {
    const b = +typeBase || 16;
    const r = +ratio || 1.25;
    const base = SIZE_NAMES.indexOf("base");
    return [...rows.fontSize, ...SIZE_NAMES.map((name, i) => ({ name, value: toUnit(b * r ** (i - base)) }))].filter((x, i, a) => a.findIndex((y) => y.name === x.name) === i);
  }, [rows.fontSize, typeBase, ratio, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const all: Record<Group, Row[]> = { ...rows, spacing, fontSize: sizes };
  const varName = (g: Group, n: string) => [clean(prefix), groupPrefix ? PREFIX[g] : "", clean(n)].filter(Boolean).join("-");

  const code = useMemo(() => {
    const list = GROUPS.flatMap((g) => all[g].filter((r) => r.name.trim() && r.value.trim()).map((r) => ({ g, n: clean(r.name), v: r.value.trim(), k: varName(g, r.name) })));
    if (format === "css") {
      const out: string[] = [];
      for (const g of GROUPS) {
        const items = list.filter((x) => x.g === g);
        if (!items.length) continue;
        out.push(`  /* ${t[g]} */`, ...items.map((x) => `  --${x.k}: ${x.v};`), "");
      }
      return `:root {\n${out.join("\n").trimEnd()}\n}`;
    }
    if (format === "scss") return list.map((x) => `$${x.k}: ${x.v};`).join("\n");
    if (format === "js") return `export const tokens = ${JSON.stringify(Object.fromEntries(GROUPS.map((g) => [g, Object.fromEntries(list.filter((x) => x.g === g).map((x) => [x.n, x.v]))])), null, 2)};`;
    if (format === "json") {
      const tree: Record<string, Record<string, { $value: string; $type: string }>> = {};
      for (const x of list) (tree[x.g] ??= {})[x.n] = { $value: x.v, $type: DTCG[x.g] };
      return JSON.stringify(tree, null, 2);
    }
    // Tailwind theme that points at the CSS variables.
    const key: Record<Group, string> = { color: "colors", spacing: "spacing", font: "fontFamily", fontSize: "fontSize", radius: "borderRadius", shadow: "boxShadow" };
    const parts = GROUPS.filter((g) => list.some((x) => x.g === g)).map(
      (g) => `      ${key[g]}: {\n${list
        .filter((x) => x.g === g)
        .map((x) => `        "${x.n}": "var(--${x.k})",`)
        .join("\n")}\n      },`,
    );
    return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n${parts.join("\n")}\n    },\n  },\n};`;
  }, [all, format, prefix, groupPrefix, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = rows[tab];
  const upd = (i: number, p: Partial<Row>) => setRows({ ...rows, [tab]: rows[tab].map((r, j) => (j === i ? { ...r, ...p } : r)) });

  function doImport() {
    const found = [...importText.matchAll(/--([a-zA-Z0-9_-]+)\s*:\s*([^;}]+)/g)];
    if (!found.length) return setImportMsg(t.importNone);
    const next: Record<Group, Row[]> = { ...rows, color: [], font: [], radius: [], shadow: [], spacing: [], fontSize: [] };
    for (const [, k, v] of found) {
      const val = v.trim();
      const g: Group = parseColor(val) || /^(oklch|lab|lch|color)\(/.test(val)
        ? "color"
        : /shadow/.test(k) || /\d+px\s+\d+px/.test(val)
          ? "shadow"
          : /font|family/.test(k) && /[a-z]/i.test(val) && !/^[\d.]+(px|rem|em)$/.test(val)
            ? "font"
            : /radius|rounded/.test(k)
              ? "radius"
              : /text|size|fs/.test(k)
                ? "fontSize"
                : "spacing";
      const name = k.replace(new RegExp(`^(${clean(prefix) ? clean(prefix) + "-" : ""})?(${PREFIX[g]}-)?`), "");
      next[g].push({ name, value: val });
    }
    setRows(next);
    setImportMsg(fmt(t.imported, { n: found.length }));
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.prefix} htmlFor="cvg-prefix" className="w-full sm:w-40">
          <input id="cvg-prefix" className="field font-mono" dir="ltr" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="app" spellCheck={false} />
        </Field>
        <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={[{ value: "rem", label: "rem" }, { value: "px", label: "px" }]} />
        <Check label={t.groupPrefix} v={groupPrefix} set={setGroupPrefix} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="min-w-0 space-y-4">
          <Segmented label={t.group} value={tab} onChange={setTab} options={GROUPS.map((g) => ({ value: g, label: t[g] }))} />
          {tab === "spacing" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.baseUnit} htmlFor="cvg-sb">
                <input id="cvg-sb" className="field" inputMode="decimal" dir="ltr" value={spaceBase} onChange={(e) => setSpaceBase(e.target.value)} />
              </Field>
              <Field label={t.steps} htmlFor="cvg-sc">
                <input id="cvg-sc" className="field" inputMode="numeric" dir="ltr" value={spaceCount} onChange={(e) => setSpaceCount(e.target.value)} />
              </Field>
            </div>
          )}
          {tab === "fontSize" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.baseSize} htmlFor="cvg-tb">
                <input id="cvg-tb" className="field" inputMode="decimal" dir="ltr" value={typeBase} onChange={(e) => setTypeBase(e.target.value)} />
              </Field>
              <Select
                label={t.ratio}
                value={ratio}
                onChange={setRatio}
                options={[
                  ["1.067", t.minorSecond],
                  ["1.125", t.majorSecond],
                  ["1.2", t.minorThird],
                  ["1.25", t.majorThird],
                  ["1.333", t.perfectFourth],
                  ["1.414", t.augFourth],
                  ["1.5", t.perfectFifth],
                  ["1.618", t.golden],
                ].map(([value, label]) => ({ value, label: `${label} (${value})` }))}
              />
            </div>
          )}
          {(tab === "spacing" || tab === "fontSize") && (
            <ul className="max-h-56 space-y-1 overflow-auto rounded-xl border border-border bg-surface-section p-2 text-[13px]" dir="ltr">
              {all[tab].map((r) => (
                <li key={r.name} className="flex items-center justify-between gap-3 font-mono">
                  <span className="text-text-secondary">--{varName(tab, r.name)}</span>
                  <span className="text-text-primary" style={tab === "fontSize" ? { fontSize: `min(${r.value}, 28px)` } : undefined}>
                    {r.value}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(tab === "spacing" || tab === "fontSize") && <p className="text-xs text-text-tertiary">{t.extraHint}</p>}
          <div className="space-y-2">
            {list.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                {tab === "color" && (
                  <input type="color" aria-label={fmt(t.pickFor, { name: r.name })} className="color-input w-10 shrink-0" value={hex6(parseColor(r.value))} onChange={(e) => upd(i, { value: e.target.value })} />
                )}
                <input aria-label={t.name} className="field w-28 shrink-0 font-mono sm:w-36" dir="ltr" value={r.name} onChange={(e) => upd(i, { name: e.target.value })} spellCheck={false} />
                <input aria-label={t.value} className="field min-w-0 flex-1 font-mono" dir="ltr" value={r.value} onChange={(e) => upd(i, { value: e.target.value })} spellCheck={false} />
                <IconButton label={c.remove} variant="danger" onClick={() => setRows({ ...rows, [tab]: rows[tab].filter((_, j) => j !== i) })}>
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
              </div>
            ))}
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows({ ...rows, [tab]: [...rows[tab], { name: `${tab === "color" ? "accent" : "custom"}-${rows[tab].length + 1}`, value: tab === "color" ? "#f97316" : tab === "font" ? "sans-serif" : tab === "shadow" ? "0 2px 4px rgb(0 0 0 / 0.1)" : "1rem" }] })}>
              <Plus size={15} aria-hidden="true" />
              {t.addRow}
            </Button>
          </div>
          <MoreOptions c={c}>
            <div className="w-full space-y-2">
              <Textarea label={t.importLabel} value={importText} onChange={(e) => setImportText(e.target.value)} rows={4} dir="ltr" className="font-mono text-[13px]" placeholder={":root {\n  --color-primary: #2563eb;\n}"} />
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="secondary" disabled={!importText.trim()} onClick={doImport}>
                  {t.importBtn}
                </Button>
                <span className="text-xs text-text-tertiary" aria-live="polite">{importMsg}</span>
              </div>
            </div>
          </MoreOptions>
        </Panel>
        <Panel className="min-w-0 space-y-3">
          <Segmented
            label={t.format}
            value={format}
            onChange={setFormat}
            options={[
              { value: "css", label: "CSS" },
              { value: "scss", label: "SCSS" },
              { value: "json", label: t.tokens },
              { value: "tailwind", label: "Tailwind" },
              { value: "js", label: "JS" },
            ]}
          />
          <CodeOut code={code} c={c} maxH="max-h-[560px]" filename={format === "json" ? "tokens.json" : format === "scss" ? "_variables.scss" : format === "css" ? "variables.css" : format === "tailwind" ? "tailwind.config.js" : "tokens.js"} />
          {format === "json" && <p className="text-xs text-text-tertiary">{t.tokensHint}</p>}
        </Panel>
      </div>
      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.preview}</h3>
        <div className="flex flex-wrap gap-2">
          {rows.color.map((r, i) => (
            <div key={i} className="w-24 overflow-hidden rounded-xl border border-border">
              <div className="h-12" style={{ background: parseColor(r.value) ? r.value : "transparent" }} />
              <p className="truncate px-2 py-1 font-mono text-[11px] text-text-secondary" dir="ltr">
                {r.name}
              </p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
