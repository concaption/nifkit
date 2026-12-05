"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Slider } from "@/components/ui/Slider";
import { Segmented, fmt, type ToolProps } from "./kit";
import { ALGORITHMS, CURVES, DATA_STRUCTURES, DS_COLS, HEAPS, SORTS, SORT_COLS, rank } from "./_utilities-3/bigo";

type Section = "ds" | "sort" | "algo" | "heap" | "chart";

const TONE = [
  "bg-semantic-success-muted text-semantic-success-muted-foreground",
  "bg-semantic-success-muted/60 text-semantic-success-muted-foreground",
  "bg-semantic-info-muted text-semantic-info-muted-foreground",
  "bg-semantic-warning-muted text-semantic-warning-muted-foreground",
  "bg-semantic-error-muted/70 text-semantic-error-muted-foreground",
  "bg-semantic-error-muted text-semantic-error-muted-foreground",
];
// Token colours per curve, with dashes so curves stay distinct without colour.
const LINE: { stroke: string; bg: string; dash?: string }[] = [
  { stroke: "stroke-semantic-success", bg: "bg-semantic-success" },
  { stroke: "stroke-semantic-success", bg: "bg-semantic-success", dash: "5 3" },
  { stroke: "stroke-semantic-info", bg: "bg-semantic-info" },
  { stroke: "stroke-brand-primary", bg: "bg-brand-primary" },
  { stroke: "stroke-semantic-warning", bg: "bg-semantic-warning", dash: "5 3" },
  { stroke: "stroke-semantic-error", bg: "bg-semantic-error" },
  { stroke: "stroke-text-primary", bg: "bg-text-primary", dash: "2 3" },
];

function Cx({ v }: { v: string }) {
  const r = rank(v);
  if (r < 0) return <span className="text-text-tertiary">-</span>;
  return (
    <span dir="ltr" className={`inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-xs ${TONE[r]}`}>
      O({v.replace(/\*$/, "")}){v.endsWith("*") ? "*" : ""}
    </span>
  );
}

function Table({ head, rows, caption }: { head: string[]; rows: React.ReactNode[][]; caption: string }) {
  return (
    <div className="panel overflow-x-auto p-0">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-text-secondary">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {r.map((cell, j) => (
                <td key={j} className={`px-3 py-1.5 ${j === 0 ? "font-medium text-text-primary" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chart({ n, t }: { n: number; t: Record<string, string> }) {
  const W = 640;
  const H = 300;
  const P = { l: 44, r: 12, t: 10, b: 28 };
  const ymax = Math.max(10, n * n);
  const steps = 80;
  const x = (v: number) => P.l + (v / n) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (Math.min(v, ymax) / ymax) * (H - P.t - P.b);
  return (
    <figure className="panel space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t.chartLabel}>
        <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} className="stroke-border" />
        <line x1={P.l} x2={P.l} y1={P.t} y2={H - P.b} className="stroke-border" />
        <text x={W - P.r} y={H - 8} textAnchor="end" fontSize={11} className="fill-text-tertiary">
          n = {n}
        </text>
        <text x={P.l - 6} y={P.t + 10} textAnchor="end" fontSize={11} className="fill-text-tertiary">
          {ymax.toLocaleString()}
        </text>
        {CURVES.map((cv, ci) => {
          const pts: string[] = [];
          for (let i = 0; i <= steps; i++) {
            const v = (i / steps) * n;
            const fy = cv.f(v);
            pts.push(`${i ? "L" : "M"}${x(v).toFixed(1)},${y(fy).toFixed(1)}`);
            if (fy > ymax) break;
          }
          return <path key={cv.id} d={pts.join(" ")} fill="none" className={LINE[ci].stroke} strokeDasharray={LINE[ci].dash} strokeWidth={2} />;
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary" dir="ltr">
        {CURVES.map((cv, ci) => (
          <span key={cv.id} className="inline-flex items-center gap-1.5">
            <span className={`inline-block h-0.5 w-4 ${LINE[ci].bg}`} />
            {cv.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export default function BigOCheatSheet({ t }: ToolProps) {
  const [section, setSection] = useState<Section>("ds");
  const [q, setQ] = useState("");
  const [n, setN] = useState(20);
  const match = (name: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase());

  const counts = useMemo(
    () =>
      [10, 100, 1000, 1_000_000].map((size) => [
        size.toLocaleString(),
        ...CURVES.map((cv) => {
          const v = cv.f(size);
          return !Number.isFinite(v) || v > 1e21 ? t.huge : v < 1e7 ? Math.round(v).toLocaleString() : v.toExponential(2);
        }),
      ]),
    [t.huge],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.section}
          value={section}
          onChange={setSection}
          options={(["ds", "sort", "algo", "heap", "chart"] as Section[]).map((s) => ({ value: s, label: t[`s_${s}`] }))}
        />
        {section !== "chart" && (
          <div className="w-full sm:w-64">
            <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} size="sm" />
          </div>
        )}
      </div>

      {section === "ds" && (
        <Table
          caption={t.s_ds}
          head={[t.structure, ...DS_COLS.map((k) => t[`c_${k}`])]}
          rows={DATA_STRUCTURES.filter((r) => match(r[0])).map(([name, ...cells]) => [name, ...cells.map((v, i) => <Cx key={i} v={v} />)])}
        />
      )}
      {section === "sort" && (
        <Table
          caption={t.s_sort}
          head={[t.algorithm, ...SORT_COLS.map((k) => t[`c_${k}`])]}
          rows={SORTS.filter((r) => match(r[0])).map(([name, b, a, w, sp, st]) => [name, <Cx key="b" v={b} />, <Cx key="a" v={a} />, <Cx key="w" v={w} />, <Cx key="s" v={sp} />, st ? t.yes : t.no])}
        />
      )}
      {section === "algo" && (
        <Table
          caption={t.s_algo}
          head={[t.algorithm, t.c_time, t.c_space, t.c_note]}
          rows={ALGORITHMS.filter((r) => match(r[0])).map(([name, time, space, note]) => [name, <Cx key="t" v={time} />, <Cx key="s" v={space} />, <span key="n" className="text-xs text-text-secondary">{note ? t[note] : ""}</span>])}
        />
      )}
      {section === "heap" && (
        <Table
          caption={t.s_heap}
          head={[t.structure, t.c_findMin, t.c_deleteMin, t.c_insert, t.c_decreaseKey, t.c_merge]}
          rows={HEAPS.filter((r) => match(r[0])).map(([name, ...cells]) => [name, ...cells.map((v, i) => <Cx key={i} v={v} />)])}
        />
      )}
      {section === "chart" && (
        <>
          <div className="panel">
            <Slider label={fmt(t.nLabel, { n })} value={n} onChange={setN} min={2} max={60} step={1} thumbLabel={t.nAria} />
          </div>
          <Chart n={n} t={t} />
          <Table caption={t.opsTable} head={["n", ...CURVES.map((cv) => cv.label)]} rows={counts} />
        </>
      )}

      {section !== "chart" && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          {["1", "log n", "n", "n log n", "n^2", "2^n"].map((v) => (
            <Cx key={v} v={v} />
          ))}
          <span>{t.legend}</span>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.notes}</p>
    </div>
  );
}
