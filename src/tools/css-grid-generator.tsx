"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Minus, Plus, Trash2 } from "@/components/icons";
import { ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { Chips, CodeOut, Sl } from "./_frontend/ui";

type Area = { name: string; r1: number; c1: number; r2: number; c2: number };
type Layout = { cols: string[]; rows: string[]; areas: Area[] };

const COLORS = ["#f97316", "#3b82f6", "#10b981", "#a855f7", "#ef4444", "#eab308", "#06b6d4", "#ec4899", "#64748b", "#84cc16"];

const PRESETS: Record<string, Layout> = {
  holyGrail: {
    cols: ["200px", "1fr", "200px"],
    rows: ["auto", "1fr", "auto"],
    areas: [
      { name: "header", r1: 0, c1: 0, r2: 0, c2: 2 },
      { name: "nav", r1: 1, c1: 0, r2: 1, c2: 0 },
      { name: "main", r1: 1, c1: 1, r2: 1, c2: 1 },
      { name: "aside", r1: 1, c1: 2, r2: 1, c2: 2 },
      { name: "footer", r1: 2, c1: 0, r2: 2, c2: 2 },
    ],
  },
  sidebar: {
    cols: ["240px", "1fr"],
    rows: ["64px", "1fr"],
    areas: [
      { name: "sidebar", r1: 0, c1: 0, r2: 1, c2: 0 },
      { name: "header", r1: 0, c1: 1, r2: 0, c2: 1 },
      { name: "content", r1: 1, c1: 1, r2: 1, c2: 1 },
    ],
  },
  dashboard: {
    cols: ["1fr", "1fr", "1fr", "1fr"],
    rows: ["auto", "1fr", "1fr"],
    areas: [
      { name: "kpis", r1: 0, c1: 0, r2: 0, c2: 3 },
      { name: "chart", r1: 1, c1: 0, r2: 2, c2: 2 },
      { name: "feed", r1: 1, c1: 3, r2: 2, c2: 3 },
    ],
  },
  gallery: { cols: ["repeat(auto-fill, minmax(160px, 1fr))"], rows: ["auto"], areas: [] },
  twelve: { cols: Array(12).fill("1fr"), rows: ["auto", "auto"], areas: [] },
};

/** Collapse repeated equal tracks into repeat(). */
function tracks(list: string[]) {
  if (list.length > 1 && list.every((x) => x === list[0])) return `repeat(${list.length}, ${list[0]})`;
  return list.join(" ");
}
const ident = (s: string) => s.trim().replace(/[^a-zA-Z0-9_-]/g, "-").replace(/^(\d)/, "a$1") || "area";

function TrackList({ label, list, set, t }: { label: string; list: string[]; set: (l: string[]) => void; t: Record<string, string> }) {
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-text-primary">
          {label} ({list.length})
        </span>
        <div className="flex gap-1">
          <IconButton label={fmt(t.removeTrack, { what: label })} variant="secondary" size="sm" disabled={list.length <= 1} onClick={() => set(list.slice(0, -1))}>
            <Minus size={14} />
          </IconButton>
          <IconButton label={fmt(t.addTrack, { what: label })} variant="secondary" size="sm" disabled={list.length >= 12} onClick={() => set([...list, list[list.length - 1] ?? "1fr"])}>
            <Plus size={14} />
          </IconButton>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {list.map((v, i) => (
          <input key={i} className="field h-9 px-2 font-mono text-[13px]" dir="ltr" value={v} aria-label={`${label} ${i + 1}`} onChange={(e) => set(list.map((x, j) => (j === i ? e.target.value : x)))} />
        ))}
      </div>
    </div>
  );
}

export default function CssGridGenerator({ t, c }: ToolProps) {
  const [cols, setCols] = useState<string[]>(PRESETS.holyGrail.cols);
  const [rows, setRows] = useState<string[]>(PRESETS.holyGrail.rows);
  const [areas, setAreas] = useState<Area[]>(PRESETS.holyGrail.areas);
  const [rowGap, setRowGap] = useState(12);
  const [colGap, setColGap] = useState(12);
  const [preset, setPreset] = useState<string | undefined>("holyGrail");
  const [drag, setDrag] = useState<{ r: number; c: number; r2: number; c2: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Columns that are a single repeat()/auto-fill track cannot hold drawn areas.
  const auto = cols.some((x) => /auto-(fill|fit)/.test(x));
  const nC = auto ? 0 : cols.length;
  const nR = rows.length;

  useEffect(() => {
    setAreas((a) => a.filter((x) => x.r2 < nR && x.c2 < nC));
  }, [nR, nC]);

  const owner = (r: number, cc: number) => areas.findIndex((a) => r >= a.r1 && r <= a.r2 && cc >= a.c1 && cc <= a.c2);

  function finish() {
    if (!drag) return;
    const a = { r1: Math.min(drag.r, drag.r2), r2: Math.max(drag.r, drag.r2), c1: Math.min(drag.c, drag.c2), c2: Math.max(drag.c, drag.c2) };
    setDrag(null);
    for (let r = a.r1; r <= a.r2; r++) for (let cc = a.c1; cc <= a.c2; cc++) if (owner(r, cc) >= 0) return setErr(t.overlap);
    setErr(null);
    let n = areas.length + 1;
    while (areas.some((x) => x.name === `area${n}`)) n++;
    setAreas([...areas, { name: `area${n}`, ...a }]);
    setPreset(undefined);
  }
  function cellAt(x: number, y: number) {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const r = el?.dataset.r,
      cc = el?.dataset.c;
    return r !== undefined && cc !== undefined ? { r: +r, c: +cc } : null;
  }

  const templateAreas = nC
    ? rows.map((_, r) => `"${Array.from({ length: nC }, (_, cc) => { const i = owner(r, cc); return i >= 0 ? ident(areas[i].name) : "."; }).join(" ")}"`)
    : [];
  const gap = rowGap === colGap ? `${rowGap}px` : `${rowGap}px ${colGap}px`;
  const css = [
    `.grid {\n  display: grid;\n  grid-template-columns: ${tracks(cols)};\n  grid-template-rows: ${tracks(rows)};${areas.length ? `\n  grid-template-areas:\n    ${templateAreas.join("\n    ")};` : ""}\n  gap: ${gap};\n}`,
    ...areas.map((a) => `.${ident(a.name)} { grid-area: ${ident(a.name)}; }`),
  ].join("\n\n");
  const html = `<div class="grid">\n${(areas.length ? areas.map((a) => `  <div class="${ident(a.name)}">${a.name}</div>`) : Array.from({ length: Math.max(6, nC * nR) }, (_, i) => `  <div>${i + 1}</div>`)).join("\n")}\n</div>`;

  function load(p: string) {
    setPreset(p);
    setCols([...PRESETS[p].cols]);
    setRows([...PRESETS[p].rows]);
    setAreas(PRESETS[p].areas.map((a) => ({ ...a })));
    setErr(null);
  }
  return (
    <div className="space-y-4">
      <Panel>
        <Chips label={t.presets} items={Object.keys(PRESETS).map((p) => ({ v: p, name: t[p] ?? p }))} onPick={load} active={preset} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Panel className="space-y-4 lg:self-start">
          <TrackList label={t.columns} list={cols} set={(l) => (setCols(l), setPreset(undefined))} t={t} />
          <TrackList label={t.rows} list={rows} set={(l) => (setRows(l), setPreset(undefined))} t={t} />
          <p className="text-xs text-text-tertiary">{t.trackHint}</p>
          <Sl label={t.rowGap} v={rowGap} set={setRowGap} min={0} max={48} unit="px" />
          <Sl label={t.colGap} v={colGap} set={setColGap} min={0} max={48} unit="px" />
        </Panel>
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-text-secondary">{auto ? t.autoHint : t.drawHint}</p>
          <div className="overflow-auto rounded-2xl border border-border bg-surface-section p-3">
            <div
              ref={box}
              dir="ltr"
              className="relative min-h-80 touch-none select-none"
              style={{ display: "grid", gridTemplateColumns: cols.join(" "), gridTemplateRows: rows.map((r) => (r === "auto" ? "minmax(56px, auto)" : r)).join(" "), gap: `${rowGap}px ${colGap}px`, minWidth: 320 }}
              onPointerMove={(e) => {
                if (!drag) return;
                const cell = cellAt(e.clientX, e.clientY);
                if (cell && (cell.r !== drag.r2 || cell.c !== drag.c2)) setDrag({ ...drag, r2: cell.r, c2: cell.c });
              }}
              onPointerUp={finish}
              onPointerLeave={() => drag && finish()}
            >
              {auto
                ? Array.from({ length: 8 }, (_, i) => <div key={i} className="grid min-h-16 place-items-center rounded-lg border border-dashed border-border-hover bg-surface-card text-sm text-text-tertiary">{i + 1}</div>)
                : rows.flatMap((_, r) =>
                    Array.from({ length: nC }, (_, cc) => {
                      const inDrag = drag && r >= Math.min(drag.r, drag.r2) && r <= Math.max(drag.r, drag.r2) && cc >= Math.min(drag.c, drag.c2) && cc <= Math.max(drag.c, drag.c2);
                      return (
                        <div
                          key={`${r}-${cc}`}
                          data-r={r}
                          data-c={cc}
                          onPointerDown={(e) => {
                            (e.target as Element).releasePointerCapture?.(e.pointerId);
                            setDrag({ r, c: cc, r2: r, c2: cc });
                          }}
                          className={`min-h-14 cursor-crosshair rounded-lg border border-dashed ${inDrag ? "border-brand-primary bg-brand-primary-light" : "border-border-hover bg-surface-card/60"}`}
                          style={{ gridRow: r + 1, gridColumn: cc + 1 }}
                        />
                      );
                    }),
                  )}
              {!auto &&
                areas.map((a, i) => (
                  <div
                    key={a.name + i}
                    className="pointer-events-none flex items-center justify-center rounded-lg p-2 text-sm font-semibold text-white"
                    style={{ gridRow: `${a.r1 + 1} / ${a.r2 + 2}`, gridColumn: `${a.c1 + 1} / ${a.c2 + 2}`, background: COLORS[i % COLORS.length] + "dd" }}
                  >
                    {a.name}
                  </div>
                ))}
            </div>
          </div>
          <ErrorText msg={err} />
          {areas.length > 0 && (
            <Panel className="space-y-2">
              <span className="text-sm font-semibold text-text-primary">{t.areas}</span>
              {areas.map((a, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="h-4 w-4 shrink-0 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                  <input className="field h-9 min-w-0 flex-1 font-mono text-[13px]" dir="ltr" value={a.name} aria-label={t.areaName} onChange={(e) => setAreas(areas.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <span className="hidden font-mono text-xs text-text-tertiary sm:inline" dir="ltr">
                    {a.r1 + 1}/{a.c1 + 1} - {a.r2 + 1}/{a.c2 + 1}
                  </span>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setAreas(areas.filter((_, j) => j !== i))}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setAreas([])}>
                {t.clearAreas}
              </Button>
            </Panel>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeOut c={c} label="CSS" code={css} filename="grid.css" />
        <CodeOut c={c} label="HTML" code={html} />
      </div>
    </div>
  );
}
