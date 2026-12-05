"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Close } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented, fmt, type ToolProps } from "./kit";
import { Plot, SERIES_COLORS, type Marker } from "./eng-plot";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";
import { MATERIALS, MAT_CLASSES, PROPS, prop, type Material, type PropKey } from "./_eng-reference/materials";

type View = "table" | "compare" | "chart";
const NOTE_IDS = new Set(["grayCI", "cfrp", "gfrp", "concrete", "douglasFir", "redOak", "sugarMaple", "southernPine", "sitkaSpruce", "balsa", "abs", "pc", "pmma", "pvc", "epoxy", "rubber", "tungsten", "zinc", "alumina", "zirconia", "sic", "si3n4", "sodaLime", "borosilicate", "fusedSilica", "granite"]);
const classColor = (k: string) => `hsl(${(MAT_CLASSES.indexOf(k as never) * 360) / MAT_CLASSES.length} 70% 48%)`;
const fmtNum = (v: number | null) => (v === null ? "" : String(+v.toPrecision(4)));

export default function MaterialProperties({ t, c }: ToolProps) {
  const [view, setView] = useState<View>("table");
  const [cls, setCls] = useState("all");
  const [picked, setPicked] = useState<string[]>(["a36", "al6061", "ti64", "pa66"]);
  const [px, setPx] = useState<PropKey>("rho");
  const [py, setPy] = useState<PropKey>("E");

  const label = (k: PropKey) => {
    const u = PROPS.find((p) => p.key === k)!.unit;
    return u ? `${t[`p_${k}`]} (${u})` : t[`p_${k}`];
  };
  const list = MATERIALS.filter((m) => cls === "all" || m.cls === cls);
  const name = (m: Material) => t[`m_${m.id}`];

  const cols: Col[] = [
    { key: "name", label: t.material, className: "whitespace-normal min-w-44" },
    { key: "cls", label: t.class },
    ...PROPS.map((p) => ({ key: p.key, label: label(p.key), num: true }) as Col),
    { key: "note", label: t.notes, className: "whitespace-normal min-w-56 text-xs text-text-secondary" },
  ];
  const rows: Row[] = list.map((m) => {
    const r: Row = { id: m.id, name: name(m), cls: t[`c_${m.cls}`], note: NOTE_IDS.has(m.id) ? t[`n_${m.id}`] : "" };
    for (const p of PROPS) r[p.key] = prop(m, p.key) === null ? null : +(+prop(m, p.key)!).toPrecision(4);
    return r;
  });

  const compare = picked.map((id) => MATERIALS.find((m) => m.id === id)!).filter(Boolean);
  const matOptions = MATERIALS.map((m) => ({ value: m.id, label: name(m), description: t[`c_${m.cls}`] }));
  const propOptions = PROPS.map((p) => ({ value: p.key, label: label(p.key) }));

  const markers: Marker[] = useMemo(
    () =>
      list
        .map((m) => ({ m, x: prop(m, px), y: prop(m, py) }))
        .filter((p) => p.x !== null && p.y !== null && p.x > 0 && p.y > 0)
        .map((p, _i, all) => ({ x: p.x!, y: p.y!, label: all.length <= 24 ? name(p.m) : undefined, color: classColor(p.m.cls) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list.length, cls, px, py, t],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "table", label: t.viewTable }, { value: "compare", label: t.viewCompare }, { value: "chart", label: t.viewChart }]} />
        {view !== "compare" && (
          <Select size="sm" aria-label={t.class} value={cls} onChange={setCls} options={[{ value: "all", label: t.allClasses }, ...MAT_CLASSES.map((k) => ({ value: k, label: t[`c_${k}`] }))]} containerClassName="w-full sm:w-52" />
        )}
      </div>
      <p className="rounded-lg border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-sm text-text-primary">{t.typical}</p>

      {view === "table" && <DataTable cols={cols} rows={rows} c={c} s={tableStrings(t)} filename="material-properties" caption={t.viewTable} />}

      {view === "compare" && (
        <div className="space-y-4">
          <div className="panel space-y-3">
            <div className="flex flex-wrap gap-2">
              {compare.map((m, i) => (
                <span key={m.id} className="inline-flex items-center gap-1 rounded-full border border-border py-0.5 pe-1 ps-3 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES_COLORS[i] }} aria-hidden="true" />
                  {name(m)}
                  <IconButton label={fmt(t.remove, { name: name(m) })} size="sm" onClick={() => setPicked(picked.filter((x) => x !== m.id))}>
                    <Close aria-hidden="true" />
                  </IconButton>
                </span>
              ))}
            </div>
            {picked.length < 6 && (
              <Select label={t.addMaterial} placeholder={t.addMaterial} value="" onChange={(v) => v && !picked.includes(v) && setPicked([...picked, v])} options={matOptions} searchable containerClassName="sm:w-80" />
            )}
          </div>
          {compare.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {PROPS.map((p) => {
                const vals = compare.map((m) => prop(m, p.key));
                const max = Math.max(...vals.map((v) => (v === null ? 0 : Math.abs(v))), 1e-12);
                return (
                  <div key={p.key} className="panel space-y-2">
                    <h3 className="text-sm font-medium text-text-primary">{label(p.key)}</h3>
                    {compare.map((m, i) => {
                      const v = vals[i];
                      return (
                        <div key={m.id} className="flex items-center gap-2 text-xs">
                          <span className="w-28 shrink-0 truncate text-text-secondary">{name(m)}</span>
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-section">
                            {v !== null && <div className="h-full rounded-full" style={{ width: `${(Math.abs(v) / max) * 100}%`, background: SERIES_COLORS[i] }} />}
                          </div>
                          <span className="w-16 text-end tabular-nums text-text-primary" dir="ltr">
                            {v === null ? "-" : fmtNum(v)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {view === "chart" && (
        <div className="panel space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t.xAxis} value={px} onChange={(v) => setPx(v as PropKey)} options={propOptions} />
            <Select label={t.yAxis} value={py} onChange={(v) => setPy(v as PropKey)} options={propOptions} />
          </div>
          <Plot xLog yLog markers={markers} xLabel={label(px)} yLabel={label(py)} height={440} exportName={`materials-${px}-vs-${py}`} ariaLabel={t.viewChart} />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
            {MAT_CLASSES.filter((k) => list.some((m) => m.cls === k)).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: classColor(k) }} aria-hidden="true" />
                {t[`c_${k}`]}
              </span>
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.chartHint}</p>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
