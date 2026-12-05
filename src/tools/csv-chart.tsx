"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Panel, PaneHeader, download, fmt, type ToolProps } from "./kit";
import { inferType, isMissing, toNumber } from "./_data/csv";
import { Chart, exportSvg, fmtNum, svgToPng, type ChartData } from "./_data/chart";
import { SAMPLE_SALES } from "./_data/sample-csv";
import { histogram } from "./_data/stats";
import { CsvInput, DataTable, useCsv } from "./_data/ui";

type Kind = "bar" | "line" | "hist" | "scatter" | "pie";
type Agg = "sum" | "avg" | "count" | "min" | "max";

const MAX_SERIES = 8;

function aggregate(vals: number[], agg: Agg, rows: number): number | null {
  if (agg === "count") return rows;
  if (!vals.length) return null;
  if (agg === "sum") return vals.reduce((a, b) => a + b, 0);
  if (agg === "avg") return vals.reduce((a, b) => a + b, 0) / vals.length;
  if (agg === "min") return Math.min(...vals);
  return Math.max(...vals);
}

export default function CsvChart({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_SALES);
  const { headers, rows } = csv.table;
  const [kind, setKind] = useState<Kind>("bar");
  const [xCol, setXCol] = useState(0);
  const [yCols, setYCols] = useState<Set<number>>(new Set([4]));
  const [agg, setAgg] = useState<Agg>("sum");
  const [sort, setSort] = useState("original");
  const [limit, setLimit] = useState<number | null>(30);
  const [bins, setBins] = useState(0);
  const [sx, setSx] = useState(3);
  const [sy, setSy] = useState(4);
  const [donut, setDonut] = useState(true);
  const [title, setTitle] = useState("");
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const types = useMemo(() => headers.map((_, i) => inferType(rows.map((r) => r[i] ?? ""))), [headers, rows]);
  const numericCols = headers.map((_, i) => i).filter((i) => types[i] === "integer" || types[i] === "number");

  // Keep picks valid when a new file arrives.
  const sig = headers.join("\u0000");
  useEffect(() => {
    const nums = numericCols;
    const firstText = headers.findIndex((_, i) => !nums.includes(i));
    setXCol(firstText >= 0 ? firstText : 0);
    setYCols(new Set(nums.slice(-1)));
    setSx(nums[0] ?? 0);
    setSy(nums[1] ?? nums[0] ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const colOpts = headers.map((h, i) => ({ value: String(i), label: h }));
  const numOpts = numericCols.map((i) => ({ value: String(i), label: headers[i] }));
  const ys = [...yCols].filter((i) => i < headers.length).sort((a, b) => a - b);

  const { data, table } = useMemo((): { data: ChartData | null; table: { headers: string[]; rows: string[][] } } => {
    const empty = { data: null, table: { headers: [], rows: [] } };
    if (!headers.length) return empty;
    if (kind === "hist") {
      const col = yCols.size ? ys[0] : numericCols[0];
      if (col === undefined) return empty;
      const nums = rows.map((r) => toNumber(r[col] ?? "")).filter((n): n is number => n !== null);
      const b = histogram(nums, bins || undefined);
      return {
        data: { kind: "hist", bins: b, name: headers[col] },
        table: { headers: [t.binFrom, t.binTo, t.count], rows: b.map((x) => [fmtNum(x.from), fmtNum(x.to), String(x.count)]) },
      };
    }
    if (kind === "scatter") {
      const pts: { x: number; y: number; label?: string }[] = [];
      const labelCol = headers.findIndex((_, i) => !numericCols.includes(i));
      for (const r of rows) {
        const x = toNumber(r[sx] ?? "");
        const y = toNumber(r[sy] ?? "");
        if (x !== null && y !== null) pts.push({ x, y, label: labelCol >= 0 ? r[labelCol] : undefined });
        if (pts.length >= 5000) break;
      }
      return {
        data: { kind: "scatter", points: pts, xName: headers[sx] ?? "", yName: headers[sy] ?? "" },
        table: { headers: [headers[sx] ?? "x", headers[sy] ?? "y"], rows: pts.map((p) => [String(p.x), String(p.y)]) },
      };
    }
    // Grouped: bar, line, pie
    const series = kind === "pie" ? ys.slice(0, 1) : ys.slice(0, MAX_SERIES);
    const useCount = agg === "count" || !series.length;
    const groups = new Map<string, { rows: number; vals: number[][] }>();
    for (const r of rows) {
      const raw = r[xCol] ?? "";
      const key = isMissing(raw) ? t.blank : raw.trim();
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { rows: 0, vals: series.map(() => []) }));
      g.rows++;
      series.forEach((ci, si) => {
        const n = toNumber(r[ci] ?? "");
        if (n !== null) g!.vals[si].push(n);
      });
    }
    let entries = [...groups].map(([label, g]) => ({ label, values: useCount ? [g.rows] : series.map((_, si) => aggregate(g.vals[si], agg, g.rows)) }));
    const xType = types[xCol];
    if (kind === "line" || sort === "label") {
      const numeric = xType === "integer" || xType === "number";
      const date = xType === "date";
      entries.sort((a, b) => (numeric ? (toNumber(a.label) ?? 0) - (toNumber(b.label) ?? 0) : date ? Date.parse(a.label) - Date.parse(b.label) : a.label.localeCompare(b.label, undefined, { numeric: true })));
    } else if (sort === "desc" || kind === "pie") entries.sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0));
    else if (sort === "asc") entries.sort((a, b) => (a.values[0] ?? 0) - (b.values[0] ?? 0));
    const seriesNames = useCount ? [t.rowCount] : series.map((ci) => (agg === "sum" ? headers[ci] : `${headers[ci]} (${t[`agg_${agg}`]})`));
    if (kind === "pie") {
      const top = entries.slice(0, 7);
      const rest = entries.slice(7);
      const slices = top.map((e) => ({ label: e.label, value: e.values[0] ?? 0 }));
      if (rest.length) slices.push({ label: "\u0000other", value: rest.reduce((s, e) => s + (e.values[0] ?? 0), 0) });
      return {
        data: { kind: "pie", slices, donut },
        table: { headers: [headers[xCol], seriesNames[0]], rows: slices.map((s) => [s.label === "\u0000other" ? t.other : s.label, fmtNum(s.value)]) },
      };
    }
    if (kind === "bar" && limit && entries.length > limit) entries = entries.slice(0, limit);
    const xNumeric = kind === "line" && (xType === "integer" || xType === "number") ? entries.map((e) => toNumber(e.label) ?? 0) : kind === "line" && xType === "date" ? entries.map((e) => Date.parse(e.label)) : undefined;
    return {
      data: { kind, labels: entries.map((e) => e.label), series: seriesNames.map((name, si) => ({ name, values: entries.map((e) => e.values[si]) })), xNumeric },
      table: { headers: [headers[xCol], ...seriesNames], rows: entries.map((e) => [e.label, ...e.values.map((v) => (v === null ? "" : fmtNum(v)))]) },
    };
  }, [headers, rows, kind, xCol, ys.join(","), agg, sort, limit, bins, sx, sy, donut, types, t]);

  const chartTitle = title || (data ? defaultTitle() : "");
  function defaultTitle() {
    if (kind === "hist") return fmt(t.titleHist, { col: headers[ys[0] ?? numericCols[0]] ?? "" });
    if (kind === "scatter") return fmt(t.titleScatter, { x: headers[sx] ?? "", y: headers[sy] ?? "" });
    const what = agg === "count" || !ys.length ? t.rowCount : ys.map((i) => headers[i]).join(", ");
    return fmt(t.titleBy, { what, by: headers[xCol] ?? "" });
  }
  const base = `${csv.fileName ?? "chart"}-${kind}`;

  const toggleY = (i: number, v: boolean) =>
    setYCols((p) => {
      const n = new Set(kind === "pie" || kind === "hist" ? [] : p);
      if (v) n.add(i);
      else n.delete(i);
      return n;
    });

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} compact />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Panel className="space-y-4 self-start lg:sticky lg:top-20">
        <div className="flex flex-wrap items-end gap-4 lg:flex-col lg:items-stretch lg:*:w-full">
          <Select
            label={t.chartType}
            size="sm"
            containerClassName="w-44"
            value={kind}
            onChange={(v) => setKind(v as Kind)}
            options={[
              { value: "bar", label: t.kindBar },
              { value: "line", label: t.kindLine },
              { value: "hist", label: t.kindHist },
              { value: "scatter", label: t.kindScatter },
              { value: "pie", label: t.kindPie },
            ]}
          />
          {(kind === "bar" || kind === "line" || kind === "pie") && (
            <>
              <Select label={kind === "line" ? t.xAxis : t.groupBy} size="sm" containerClassName="w-48" value={String(xCol)} onChange={(v) => setXCol(Number(v))} options={colOpts} />
              <Select
                label={t.aggregate}
                size="sm"
                containerClassName="w-40"
                value={agg}
                onChange={(v) => setAgg(v as Agg)}
                options={(["sum", "avg", "count", "min", "max"] as Agg[]).map((a) => ({ value: a, label: t[`agg_${a}`] }))}
              />
            </>
          )}
          {kind === "bar" && (
            <>
              <Select
                label={t.sort}
                size="sm"
                containerClassName="w-44"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "original", label: t.sortOriginal },
                  { value: "label", label: t.sortLabel },
                  { value: "desc", label: t.sortDesc },
                  { value: "asc", label: t.sortAsc },
                ]}
              />
              <div className="w-36">
                <NumberField label={t.maxBars} value={limit} onChange={setLimit} min={1} max={500} allowEmpty />
              </div>
            </>
          )}
          {kind === "hist" && (
            <>
              <Select label={t.column} size="sm" containerClassName="w-48" value={String(ys[0] ?? numericCols[0] ?? "")} onChange={(v) => setYCols(new Set([Number(v)]))} options={numOpts} />
              <div className="w-56">
                <Slider label={t.bins} min={0} max={50} value={bins} onChange={setBins} formatValue={(v) => (v ? String(v) : t.autoBins)} />
              </div>
            </>
          )}
          {kind === "scatter" && (
            <>
              <Select label={t.xAxis} size="sm" containerClassName="w-48" value={String(sx)} onChange={(v) => setSx(Number(v))} options={numOpts} />
              <Select label={t.yAxis} size="sm" containerClassName="w-48" value={String(sy)} onChange={(v) => setSy(Number(v))} options={numOpts} />
            </>
          )}
          {kind === "pie" && <Check label={t.donut} v={donut} set={setDonut} />}
          <div className="w-64">
            <Input label={t.title} value={title} placeholder={chartTitle} onChange={(e) => setTitle(e.target.value)} dir="auto" />
          </div>
        </div>
        {(kind === "bar" || kind === "line" || kind === "pie") && agg !== "count" && (
          <div>
            <p className="label">{kind === "pie" ? t.valueColumn : fmt(t.valueColumns, { max: MAX_SERIES })}</p>
            {numericCols.length ? (
              <div className="flex flex-wrap gap-x-4">
                {numericCols.map((i) => (
                  <Check key={i} label={headers[i]} v={yCols.has(i)} set={(v) => toggleY(i, v)} disabled={!yCols.has(i) && kind !== "pie" && yCols.size >= MAX_SERIES} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noNumeric}</p>
            )}
          </div>
        )}
      </Panel>
      <Panel className="min-w-0 space-y-3">
        <PaneHeader label={chartTitle || t.preview}>
          <Button
            size="sm"
            variant="secondary"
            className="gap-1.5"
            disabled={!data}
            onClick={() => svgRef.current && download(exportSvg(svgRef.current), `${base}.svg`, "image/svg+xml")}
          >
            <Download size={15} aria-hidden="true" />
            SVG
          </Button>
          <Button
            size="sm"
            variant="primary"
            className="gap-1.5"
            disabled={!data}
            onClick={async () => {
              if (!svgRef.current) return;
              download(await svgToPng(exportSvg(svgRef.current)), `${base}.png`);
            }}
          >
            <Download size={15} aria-hidden="true" />
            PNG
          </Button>
        </PaneHeader>
        {data ? <Chart data={data} title={chartTitle} svgRef={svgRef} emptyText={t.nothing} otherLabel={t.other} /> : <p className="py-16 text-center text-sm text-text-tertiary">{t.nothing}</p>}
        <Check label={t.showTable} v={showTable} set={setShowTable} />
        {showTable && table.headers.length > 0 && <DataTable headers={table.headers} rows={table.rows} t={t} rowNumbers={false} max={500} />}
      </Panel>
      </div>
    </div>
  );
}
