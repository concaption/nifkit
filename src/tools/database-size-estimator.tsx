"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseDDL } from "./_database/ddl";
import { ENGINE_INFO, STYPES, VARIABLE, estimate, fromSqlType, valueBytes, type Engine, type SCol, type SType } from "./_database/sizing";

type Col = SCol & { id: number };
type Ix = { id: number; cols: string };

const ENGINES: { value: Engine; label: string }[] = [
  { value: "postgres", label: "PostgreSQL" },
  { value: "mysql", label: "MySQL / MariaDB (InnoDB)" },
  { value: "sqlite", label: "SQLite" },
  { value: "sqlserver", label: "SQL Server" },
];

function human(n: number) {
  const u = ["B", "KB", "MB", "GB", "TB", "PB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i === 0 ? 0 : n < 10 ? 2 : n < 100 ? 1 : 0)} ${u[i]}`;
}

let nid = 100;
const INIT: Col[] = [
  { id: 1, name: "id", type: "bigint", avg: 0, nullPct: 0, pk: true },
  { id: 2, name: "customer_id", type: "bigint", avg: 0, nullPct: 0, pk: false },
  { id: 3, name: "status", type: "varchar", avg: 8, nullPct: 0, pk: false },
  { id: 4, name: "total", type: "decimal", avg: 8, nullPct: 0, pk: false },
  { id: 5, name: "note", type: "text", avg: 60, nullPct: 70, pk: false },
  { id: 6, name: "created_at", type: "timestamp", avg: 0, nullPct: 0, pk: false },
];

export default function DatabaseSizeEstimator({ t }: ToolProps) {
  const [engine, setEngine] = useState<Engine>("postgres");
  const [cols, setCols] = useState<Col[]>(INIT);
  const [ixs, setIxs] = useState<Ix[]>([
    { id: 1, cols: "customer_id" },
    { id: 2, cols: "status, created_at" },
  ]);
  const [rows, setRows] = useState<number | null>(1_000_000);
  const [monthly, setMonthly] = useState<number | null>(200_000);
  const [growthPct, setGrowthPct] = useState<number | null>(0);
  const [months, setMonths] = useState<number | null>(24);
  const [tableFill, setTableFill] = useState<number | null>(ENGINE_INFO.postgres.tableFill);
  const [indexFill, setIndexFill] = useState<number | null>(ENGINE_INFO.postgres.indexFill);
  const [ddl, setDdl] = useState("");
  const [ddlErr, setDdlErr] = useState<string | null>(null);

  const switchEngine = (e: Engine) => {
    setEngine(e);
    setTableFill(ENGINE_INFO[e].tableFill);
    setIndexFill(ENGINE_INFO[e].indexFill);
  };

  const upd = (id: number, p: Partial<Col>) => setCols((cs) => cs.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const importDdl = (text: string) => {
    setDdl(text);
    if (!text.trim()) return setDdlErr(null);
    try {
      const tables = parseDDL(text);
      if (!tables.length) throw new Error();
      const tb = tables[0];
      setCols(
        tb.columns.map((c) => {
          const m = fromSqlType(c.type);
          return { id: nid++, name: c.name, type: m.type, avg: m.avg, nullPct: c.nullable && !c.pk && !tb.primaryKey.includes(c.name) ? 10 : 0, pk: c.pk || tb.primaryKey.includes(c.name) };
        }),
      );
      setIxs([
        ...tb.indexes.map((i) => ({ id: nid++, cols: i.columns.join(", ") })),
        ...tb.columns.filter((c) => c.unique && !c.pk).map((c) => ({ id: nid++, cols: c.name })),
      ]);
      setDdlErr(tables.length > 1 ? fmt(t.firstTableOnly, { name: tb.name }) : null);
    } catch {
      setDdlErr(t.ddlError);
    }
  };

  const est = useMemo(
    () =>
      estimate(
        cols,
        ixs.map((i) => ({ columns: i.cols.split(",").map((x) => x.trim()) })),
        engine,
        tableFill ?? 100,
        indexFill ?? 90,
      ),
    [cols, ixs, engine, tableFill, indexFill],
  );

  const projection = useMemo(() => {
    const out: { m: number; rows: number; table: number; index: number; total: number }[] = [];
    let r = rows ?? 0;
    const g = (growthPct ?? 0) / 100;
    const n = Math.min(120, Math.max(0, months ?? 0));
    for (let m = 0; m <= n; m++) {
      if (m > 0) r = r * (1 + g) + (monthly ?? 0);
      const rr = Math.round(r);
      const table = est.tableBytes(rr);
      const index = est.indexes.reduce((s, i) => s + i.bytes(rr), 0);
      out.push({ m, rows: rr, table, index, total: table + index });
    }
    return out;
  }, [rows, monthly, growthPct, months, est]);

  const now = projection[0];
  const end = projection[projection.length - 1];
  const milestones = projection.filter((p) => [0, 1, 3, 6, 12, 18, 24, 36, 48, 60, 84, 120].includes(p.m) || p === end);
  const unknownIdx = ixs.flatMap((i) => i.cols.split(",").map((x) => x.trim()).filter((x) => x && !cols.some((c) => c.name.toLowerCase() === x.toLowerCase())));

  return (
    <div className="space-y-4">
      <div className="panel space-y-2">
        <label htmlFor="dbsize-ddl" className="block text-sm font-medium text-text-primary">
          {t.ddlLabel}
        </label>
        <textarea
          id="dbsize-ddl"
          dir="ltr"
          rows={3}
          value={ddl}
          onChange={(e) => importDdl(e.target.value)}
          placeholder="CREATE TABLE orders (id BIGSERIAL PRIMARY KEY, status VARCHAR(20) NOT NULL, ...);"
          className="w-full resize-y rounded-xl border border-border bg-surface-card px-4 py-3 font-mono text-sm text-text-primary placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
        />
        <ErrorText msg={ddlErr} />
      </div>

      <div className="panel space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Select label={t.engine} value={engine} onChange={(v) => switchEngine(v as Engine)} options={ENGINES} />
          <NumberField label={t.tableFill} value={tableFill} onChange={setTableFill} min={10} max={100} suffix="%" hint={t.tableFillHint} />
          <NumberField label={t.indexFill} value={indexFill} onChange={setIndexFill} min={10} max={100} suffix="%" />
        </div>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-medium text-text-primary">{t.columns}</legend>
          <p className="text-xs text-text-tertiary">{t.columnsHint}</p>
          {cols.map((c, i) => {
            const variable = VARIABLE.includes(c.type);
            return (
              <div key={c.id} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1.2fr_9rem_7rem_7rem_auto_auto] sm:border-0 sm:p-0">
                <Input aria-label={`${t.colName} ${i + 1}`} placeholder={t.colName} value={c.name} onChange={(e) => upd(c.id, { name: e.target.value })} dir="ltr" />
                <Select aria-label={`${t.colType} ${i + 1}`} value={c.type} onChange={(v) => upd(c.id, { type: v as SType, avg: VARIABLE.includes(v as SType) ? c.avg || fromSqlType(v).avg || 16 : 0 })} options={STYPES.map((s) => ({ value: s, label: t[`ty_${s}`] }))} />
                {variable ? (
                  <NumberField aria-label={`${t.avgBytes} ${i + 1}`} value={c.avg} onChange={(v) => upd(c.id, { avg: v ?? 0 })} min={0} suffix="B" />
                ) : (
                  <span className="self-center text-sm text-text-tertiary tabular-nums" aria-label={`${t.avgBytes} ${i + 1}`}>
                    {valueBytes(c, engine)} B
                  </span>
                )}
                <NumberField aria-label={`${t.nullPct} ${i + 1}`} value={c.nullPct} onChange={(v) => upd(c.id, { nullPct: v ?? 0 })} min={0} max={100} suffix="% NULL" />
                <div className="self-center">
                  <Check label={t.pk} v={c.pk} set={(b) => upd(c.id, { pk: b })} />
                </div>
                <div className="flex justify-end">
                  <IconButton label={`${t.remove} ${i + 1}`} onClick={() => setCols((cs) => cs.filter((x) => x.id !== c.id))}>
                    <Trash2 />
                  </IconButton>
                </div>
              </div>
            );
          })}
          <Button variant="secondary" size="sm" onClick={() => setCols((cs) => [...cs, { id: nid++, name: `col_${cs.length + 1}`, type: "integer", avg: 0, nullPct: 0, pk: false }])}>
            <Plus className="me-1.5 h-4 w-4" />
            {t.addColumn}
          </Button>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-medium text-text-primary">{t.indexes}</legend>
          <p className="text-xs text-text-tertiary">{est.pkClustered ? t.pkClustered : est.pkIsRowid ? t.pkRowid : t.pkSeparate}</p>
          {ixs.map((x, i) => (
            <div key={x.id} className="grid grid-cols-[1fr_auto] gap-2">
              <Input aria-label={`${t.indexCols} ${i + 1}`} placeholder={t.indexCols} value={x.cols} onChange={(e) => setIxs((s) => s.map((y) => (y.id === x.id ? { ...y, cols: e.target.value } : y)))} dir="ltr" />
              <IconButton label={`${t.remove} ${i + 1}`} onClick={() => setIxs((s) => s.filter((y) => y.id !== x.id))}>
                <Trash2 />
              </IconButton>
            </div>
          ))}
          {unknownIdx.length > 0 && <p className="text-sm text-semantic-warning-muted-foreground">{fmt(t.unknownIdx, { cols: unknownIdx.join(", ") })}</p>}
          <Button variant="secondary" size="sm" onClick={() => setIxs((s) => [...s, { id: nid++, cols: "" }])}>
            <Plus className="me-1.5 h-4 w-4" />
            {t.addIndex}
          </Button>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField label={t.rowsNow} value={rows} onChange={setRows} min={0} step={1000} />
          <NumberField label={t.rowsMonthly} value={monthly} onChange={setMonthly} min={0} step={1000} />
          <NumberField label={t.growthPct} value={growthPct} onChange={setGrowthPct} min={0} max={100} step={0.5} suffix="%" />
          <NumberField label={t.months} value={months} onChange={setMonths} min={0} max={120} />
        </div>
      </div>

      <Stats>
        <Stat label={t.rowSize} value={`${est.rowBytes} B`} hint={fmt(t.perPage, { n: est.rowsPerPage, page: human(ENGINE_INFO[engine].page) })} />
        <Stat label={t.tableNow} value={human(now.table)} />
        <Stat label={t.indexNow} value={human(now.index)} />
        <Stat label={fmt(t.totalAt, { m: end.m })} value={human(end.total)} hint={fmt(t.rowsAt, { n: end.rows.toLocaleString() })} live />
      </Stats>

      {est.indexes.length > 0 && (
        <div className="panel overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-text-secondary">
                <th className="px-4 py-2 text-start font-medium">{t.index}</th>
                <th className="px-4 py-2 text-end font-medium">{t.entry}</th>
                <th className="px-4 py-2 text-end font-medium">{t.now}</th>
                <th className="px-4 py-2 text-end font-medium">{fmt(t.atMonth, { m: end.m })}</th>
              </tr>
            </thead>
            <tbody>
              {est.indexes.map((ix) => (
                <tr key={ix.label} className="border-b border-border last:border-0">
                  <td className="px-4 py-2 font-mono text-xs" dir="ltr">
                    {ix.label}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">{Math.round(ix.entryBytes)} B</td>
                  <td className="px-4 py-2 text-end tabular-nums">{human(ix.bytes(now.rows))}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{human(ix.bytes(end.rows))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {projection.length > 1 && <GrowthChart data={projection} t={t} />}

      <div className="panel overflow-x-auto p-0">
        <table className="w-full text-sm">
          <caption className="sr-only">{t.projection}</caption>
          <thead>
            <tr className="border-b border-border text-text-secondary">
              <th className="px-4 py-2 text-start font-medium">{t.month}</th>
              <th className="px-4 py-2 text-end font-medium">{t.rowsCol}</th>
              <th className="px-4 py-2 text-end font-medium">{t.tableCol}</th>
              <th className="px-4 py-2 text-end font-medium">{t.indexCol}</th>
              <th className="px-4 py-2 text-end font-medium">{t.totalCol}</th>
            </tr>
          </thead>
          <tbody>
            {milestones.map((p) => (
              <tr key={p.m} className="border-b border-border last:border-0">
                <td className="px-4 py-2">{p.m === 0 ? t.now : p.m}</td>
                <td className="px-4 py-2 text-end tabular-nums">{p.rows.toLocaleString()}</td>
                <td className="px-4 py-2 text-end tabular-nums">{human(p.table)}</td>
                <td className="px-4 py-2 text-end tabular-nums">{human(p.index)}</td>
                <td className="px-4 py-2 text-end font-medium tabular-nums">{human(p.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}

function GrowthChart({ data, t }: { data: { m: number; table: number; total: number }[]; t: Record<string, string> }) {
  const W = 640;
  const H = 220;
  const P = { l: 64, r: 12, t: 12, b: 28 };
  const max = Math.max(1, ...data.map((d) => d.total));
  const n = data[data.length - 1].m || 1;
  const x = (m: number) => P.l + (m / n) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  const line = (k: "table" | "total") => data.map((d, i) => `${i ? "L" : "M"}${x(d.m).toFixed(1)},${y(d[k]).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const xt = Array.from(new Set([0, Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4), n]));
  return (
    <figure className="panel space-y-2">
      <figcaption className="flex flex-wrap items-center gap-4 text-sm text-text-secondary">
        <span className="font-medium text-text-primary">{t.projection}</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-brand-primary" />
          {t.totalCol}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-text-tertiary" />
          {t.tableCol}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t.projection}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
            <text x={P.l - 6} y={y(v) + 4} textAnchor="end" className="fill-text-tertiary" fontSize={11}>
              {human(v)}
            </text>
          </g>
        ))}
        {xt.map((m) => (
          <text key={m} x={x(m)} y={H - 8} textAnchor="middle" className="fill-text-tertiary" fontSize={11}>
            {m}
          </text>
        ))}
        <path d={line("table")} fill="none" className="stroke-text-tertiary" strokeWidth={2} strokeDasharray="4 3" />
        <path d={line("total")} fill="none" className="stroke-brand-primary" strokeWidth={2.5} />
      </svg>
      <p className="text-xs text-text-tertiary">{t.monthsAxis}</p>
    </figure>
  );
}
