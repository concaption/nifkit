"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";
import { CATEGORIES, ELEMENTS, gridPos, type Category, type Element } from "./_eng-reference/elements";

type View = "table" | "list";
type Color = "cat" | "block" | "state" | "en" | "mass" | "density" | "mp";

const HUE: Record<Category, number> = { alkali: 0, alkaline: 28, transition: 48, post: 150, metalloid: 175, nonmetal: 205, halogen: 265, noble: 290, lanthanide: 320, actinide: 340 };
const BLOCK_HUE: Record<string, number> = { s: 0, p: 205, d: 48, f: 300 };
const tint = (h: number, a = 0.26) => `hsl(${h} 75% 55% / ${a})`;

function stateAt(e: Element, T: number): "solid" | "liquid" | "gas" | "unknown" {
  if (e.mp === null && e.bp === null) return "unknown";
  if (e.bp !== null && T >= e.bp) return "gas";
  if (e.mp !== null && T >= e.mp) return "liquid";
  if (e.mp === null && e.bp !== null && T < e.bp) return "solid";
  return "solid";
}
const STATE_HUE = { solid: 220, liquid: 190, gas: 25, unknown: -1 };

const num = (v: number | null, d = 4) => (v === null ? "" : String(+v.toPrecision(d)));
const massText = (e: Element) => (e.standard ? String(e.mass) : `[${e.mass}]`);

export default function PeriodicTable({ t, c }: ToolProps) {
  const [view, setView] = useState<View>("table");
  const [color, setColor] = useState<Color>("cat");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [T, setT] = useState(298);
  const [sel, setSel] = useState<Element>(ELEMENTS[25]);

  const prop = (e: Element): number | null => (color === "en" ? e.en : color === "mass" ? e.mass : color === "density" ? e.density : color === "mp" ? e.mp : null);
  const range = useMemo(() => {
    const vals = ELEMENTS.map(prop).filter((v): v is number => v !== null && v > 0);
    const log = color === "density";
    const f = (v: number) => (log ? Math.log10(v) : v);
    return { lo: Math.min(...vals.map(f)), hi: Math.max(...vals.map(f)), f };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color]);

  const fill = (e: Element) => {
    if (color === "cat") return tint(HUE[e.cat]);
    if (color === "block") return tint(BLOCK_HUE[e.block]);
    if (color === "state") {
      const s = stateAt(e, T);
      return s === "unknown" ? "transparent" : tint(STATE_HUE[s], s === "solid" ? 0.18 : 0.45);
    }
    const v = prop(e);
    if (v === null || v <= 0) return "transparent";
    const k = (range.f(v) - range.lo) / (range.hi - range.lo || 1);
    return `hsl(${220 - 200 * k} 80% 52% / ${0.12 + 0.5 * k})`;
  };

  const needle = q.trim().toLowerCase();
  const matches = (e: Element) =>
    (cat === "all" || e.cat === cat) &&
    (!needle || e.name.toLowerCase().includes(needle) || e.sym.toLowerCase() === needle || String(e.z) === needle || e.sym.toLowerCase().startsWith(needle));

  const catOptions = [{ value: "all", label: t.allCategories }, ...CATEGORIES.map((k) => ({ value: k, label: t[`cat_${k}`] }))];
  const colorOptions = (["cat", "block", "state", "en", "mass", "density", "mp"] as Color[]).map((k) => ({ value: k, label: t[`color_${k}`] }));

  const details: [string, string][] = [
    [t.atomicNumber, String(sel.z)],
    [t.symbol, sel.sym],
    [t.atomicWeight, massText(sel) + (sel.standard ? "" : ` (${t.massNumberNote})`)],
    [t.category, t[`cat_${sel.cat}`]],
    [t.group, sel.group === null ? t.fBlock : String(sel.group)],
    [t.period, String(sel.period)],
    [t.block, sel.block],
    [t.config, sel.config],
    [t.electronegativity, num(sel.en, 3) || "-"],
    [t.meltingPoint, sel.mp === null ? "-" : `${num(sel.mp, 6)} K (${num(sel.mp - 273.15, 5)} °C)`],
    [t.boilingPoint, sel.bp === null ? "-" : `${num(sel.bp, 6)} K (${num(sel.bp - 273.15, 5)} °C)`],
    [t.density, sel.density === null ? "-" : `${num(sel.density, 4)} g/cm³`],
    [t.phase, t[`phase_${sel.phase}`]],
  ];

  const cols: Col[] = [
    { key: "z", label: "Z", num: true },
    { key: "sym", label: t.symbol, ltr: true },
    { key: "name", label: t.name },
    { key: "mass", label: t.atomicWeight, num: true, text: (r) => (r.standard ? String(r.mass) : `[${r.mass}]`) },
    { key: "cat", label: t.category, text: (r) => t[`cat_${r.cat}`] },
    { key: "group", label: t.group, num: true },
    { key: "period", label: t.period, num: true },
    { key: "block", label: t.block },
    { key: "en", label: t.electronegativity, num: true },
    { key: "mp", label: `${t.meltingPoint} (K)`, num: true },
    { key: "bp", label: `${t.boilingPoint} (K)`, num: true },
    { key: "density", label: `${t.density} (g/cm³)`, num: true },
    { key: "config", label: t.config, ltr: true },
  ];
  const rows: Row[] = ELEMENTS.filter((e) => cat === "all" || e.cat === cat).map((e) => ({ ...e, standard: e.standard ? 1 : 0 }) as unknown as Row);

  const legend =
    color === "cat"
      ? CATEGORIES.map((k) => ({ label: t[`cat_${k}`], bg: tint(HUE[k]) }))
      : color === "block"
        ? ["s", "p", "d", "f"].map((k) => ({ label: fmt(t.blockN, { b: k }), bg: tint(BLOCK_HUE[k]) }))
        : color === "state"
          ? (["solid", "liquid", "gas"] as const).map((k) => ({ label: t[`phase_${k}`], bg: tint(STATE_HUE[k], k === "solid" ? 0.18 : 0.45) }))
          : [
              { label: t.low, bg: "hsl(220 80% 52% / 0.12)" },
              { label: t.high, bg: "hsl(20 80% 52% / 0.62)" },
            ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "table", label: t.viewTable }, { value: "list", label: t.viewList }]} />
        {view === "table" && (
          <div className="w-full sm:w-64">
            <SearchInput value={q} onChange={setQ} placeholder={t.searchElements} ariaLabel={t.searchElements} size="sm" debounceMs={100} />
          </div>
        )}
        <Select size="sm" aria-label={t.category} value={cat} onChange={setCat} options={catOptions} containerClassName="w-full sm:w-52" />
        {view === "table" && <Select size="sm" aria-label={t.colorBy} value={color} onChange={(v) => setColor(v as Color)} options={colorOptions} containerClassName="w-full sm:w-52" />}
      </div>

      {view === "table" && color === "state" && (
        <div className="panel">
          <Slider label={fmt(t.temperature, { k: T, c: Math.round(T - 273.15) })} value={T} onChange={setT} min={0} max={6000} step={1} />
        </div>
      )}

      {view === "table" ? (
        <>
          <div className="panel overflow-x-auto p-2" dir="ltr">
            <div className="grid min-w-[760px] gap-[3px]" style={{ gridTemplateColumns: "repeat(18, minmax(0, 1fr))", gridTemplateRows: "repeat(7, auto) 10px repeat(2, auto)" }}>
              {ELEMENTS.map((e) => {
                const { row, col } = gridPos(e);
                const on = matches(e);
                return (
                  <button
                    key={e.z}
                    type="button"
                    onClick={() => setSel(e)}
                    aria-label={`${e.z} ${e.name}`}
                    aria-pressed={sel.z === e.z}
                    style={{ gridRow: row, gridColumn: col, background: fill(e) }}
                    className={cn(
                      "flex aspect-square min-w-0 flex-col items-center justify-center rounded-md border border-border leading-none transition-[opacity,box-shadow] focus-visible:shadow-focus focus-visible:outline-none",
                      sel.z === e.z && "ring-2 ring-brand-primary",
                      !on && "opacity-20",
                    )}
                  >
                    <span className="text-[9px] text-text-tertiary">{e.z}</span>
                    <span className="text-sm font-semibold text-text-primary">{e.sym}</span>
                    <span className="hidden max-w-full truncate px-0.5 text-[8px] text-text-secondary md:block">{color === "cat" || color === "block" || color === "state" ? massText(e) : num(prop(e), 3)}</span>
                  </button>
                );
              })}
              <div style={{ gridRow: 6, gridColumn: 3 }} className="flex items-center justify-center rounded-md border border-dashed border-border text-[9px] text-text-tertiary">
                57-71
              </div>
              <div style={{ gridRow: 7, gridColumn: 3 }} className="flex items-center justify-center rounded-md border border-dashed border-border text-[9px] text-text-tertiary">
                89-103
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-text-secondary">
            {legend.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm border border-border" style={{ background: l.bg }} aria-hidden="true" />
                {l.label}
              </span>
            ))}
          </div>

        </>
      ) : (
        <DataTable cols={cols} rows={rows} c={c} s={tableStrings(t)} filename="periodic-table" caption={t.viewList} onRowClick={(r) => setSel(ELEMENTS[Number(r.z) - 1])} />
      )}
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-border" style={{ background: tint(HUE[sel.cat]) }} dir="ltr">
              <span className="text-2xl font-semibold text-text-primary">{sel.sym}</span>
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-text-primary">{sel.name}</p>
              <p className="text-sm text-text-secondary">{t[`cat_${sel.cat}`]}</p>
            </div>
            <div className="ms-auto">
              <CopyButton text={details.map(([k, v]) => `${k}: ${v}`).join("\n")} c={c} />
            </div>
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {details.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-border py-1">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="text-end font-medium text-text-primary" dir="ltr">
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
