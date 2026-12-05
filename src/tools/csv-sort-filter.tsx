"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { compareCells, isMissing, toNumber, type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { CsvInput, Seg, useCsv } from "./_data/ui";

type Op = "contains" | "notContains" | "eq" | "neq" | "starts" | "ends" | "gt" | "gte" | "lt" | "lte" | "empty" | "notEmpty" | "regex";
type Rule = { id: number; col: number; op: Op; value: string };
type Sort = { id: number; col: number; dir: "asc" | "desc"; mode: "auto" | "text" };

const OPS: Op[] = ["contains", "notContains", "eq", "neq", "starts", "ends", "gt", "gte", "lt", "lte", "empty", "notEmpty", "regex"];
const NO_VALUE: Op[] = ["empty", "notEmpty"];
let uid = 1;

export default function CsvSortFilter({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const { headers } = csv.table;
  const [sorts, setSorts] = useState<Sort[]>([{ id: uid++, col: 8, dir: "desc", mode: "auto" }]);
  const [rules, setRules] = useState<Rule[]>([{ id: uid++, col: 4, op: "eq", value: "USA" }]);
  const [match, setMatch] = useState<"all" | "any">("all");
  const [caseSensitive, setCaseSensitive] = useState(false);

  const colOpts = headers.map((h, i) => ({ value: String(i), label: h }));
  const opOpts = OPS.map((o) => ({ value: o, label: t[`op_${o}`] }));

  const { table, error, total } = useMemo((): { table: Table; error: string | null; total: number } => {
    let error: string | null = null;
    const cs = caseSensitive;
    const norm = (s: string) => (cs ? s : s.toLowerCase());
    const tests = rules
      .filter((r) => r.col < headers.length && (NO_VALUE.includes(r.op) || r.value !== ""))
      .map((r) => {
        const v = norm(r.value);
        const nv = toNumber(r.value);
        let re: RegExp | null = null;
        if (r.op === "regex") {
          try {
            re = new RegExp(r.value, cs ? "" : "i");
          } catch (e) {
            error = `${t.badRegex}: ${e instanceof Error ? e.message : ""}`;
            return () => true;
          }
        }
        const cmp = (cell: string) => {
          const n = toNumber(cell);
          if (n !== null && nv !== null) return n - nv;
          return compareCells(cell, r.value);
        };
        return (row: string[]) => {
          const raw = row[r.col] ?? "";
          const cell = norm(raw);
          switch (r.op) {
            case "contains": return cell.includes(v);
            case "notContains": return !cell.includes(v);
            case "eq": return cell.trim() === v.trim();
            case "neq": return cell.trim() !== v.trim();
            case "starts": return cell.startsWith(v);
            case "ends": return cell.endsWith(v);
            case "gt": return !isMissing(raw) && cmp(raw) > 0;
            case "gte": return !isMissing(raw) && cmp(raw) >= 0;
            case "lt": return !isMissing(raw) && cmp(raw) < 0;
            case "lte": return !isMissing(raw) && cmp(raw) <= 0;
            case "empty": return isMissing(raw);
            case "notEmpty": return !isMissing(raw);
            case "regex": return re!.test(raw);
          }
        };
      });
    let rows = tests.length ? csv.table.rows.filter((r) => (match === "all" ? tests.every((f) => f(r)) : tests.some((f) => f(r)))) : csv.table.rows;
    const active = sorts.filter((s) => s.col < headers.length);
    if (active.length) {
      const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: cs ? "variant" : "base" });
      rows = rows
        .map((r, i) => [r, i] as const)
        .sort(([a, ai], [b, bi]) => {
          for (const s of active) {
            const x = a[s.col] ?? "";
            const y = b[s.col] ?? "";
            let d = s.mode === "text" ? (isMissing(x) || isMissing(y) ? compareCells(x, y) : coll.compare(x, y)) : compareCells(x, y);
            if (s.dir === "desc" && !(isMissing(x) || isMissing(y))) d = -d;
            if (d) return d;
          }
          return ai - bi;
        })
        .map(([r]) => r);
    }
    return { table: { headers, rows }, error, total: csv.table.rows.length };
  }, [csv.table, headers, rules, sorts, match, caseSensitive, t.badRegex]);

  const upd = <T extends { id: number }>(set: (f: (l: T[]) => T[]) => void, id: number, patch: Partial<T>) => set((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <PaneHeader label={t.sortBy}>
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={sorts.length >= 5 || !headers.length} onClick={() => setSorts((l) => [...l, { id: uid++, col: 0, dir: "asc", mode: "auto" }])}>
              <Plus size={15} aria-hidden="true" />
              {t.addSort}
            </Button>
          </PaneHeader>
          {!sorts.length && <p className="text-sm text-text-tertiary">{t.noSort}</p>}
          {sorts.map((s, i) => (
            <div key={s.id} className="flex flex-wrap items-end gap-2">
              <span className="w-14 pb-2 text-xs text-text-tertiary">{i === 0 ? t.sortFirst : t.sortThen}</span>
              <Select aria-label={t.column} size="sm" containerClassName="min-w-36 flex-1" value={String(s.col)} onChange={(v) => upd(setSorts, s.id, { col: Number(v) })} options={colOpts} />
              <Select aria-label={t.direction} size="sm" containerClassName="w-36" value={s.dir} onChange={(v) => upd(setSorts, s.id, { dir: v as Sort["dir"] })} options={[{ value: "asc", label: t.asc }, { value: "desc", label: t.desc }]} />
              <Select aria-label={t.compareAs} size="sm" containerClassName="w-36" value={s.mode} onChange={(v) => upd(setSorts, s.id, { mode: v as Sort["mode"] })} options={[{ value: "auto", label: t.modeAuto }, { value: "text", label: t.modeText }]} />
              <IconButton label={c.remove} variant="danger" onClick={() => setSorts((l) => l.filter((x) => x.id !== s.id))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
        </Panel>
        <Panel className="space-y-3">
          <PaneHeader label={t.filters}>
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={rules.length >= 10 || !headers.length} onClick={() => setRules((l) => [...l, { id: uid++, col: 0, op: "contains", value: "" }])}>
              <Plus size={15} aria-hidden="true" />
              {t.addFilter}
            </Button>
          </PaneHeader>
          <div className="flex flex-wrap items-center gap-4">
            <Seg label={t.match} value={match} onChange={setMatch} options={[{ value: "all", label: t.matchAll }, { value: "any", label: t.matchAny }]} />
            <Check label={t.caseSensitive} v={caseSensitive} set={setCaseSensitive} />
          </div>
          {!rules.length && <p className="text-sm text-text-tertiary">{t.noFilter}</p>}
          {rules.map((r) => (
            <div key={r.id} className="flex flex-wrap items-end gap-2">
              <Select aria-label={t.column} size="sm" containerClassName="min-w-32 flex-1" value={String(r.col)} onChange={(v) => upd(setRules, r.id, { col: Number(v) })} options={colOpts} />
              <Select aria-label={t.operator} size="sm" containerClassName="w-40" value={r.op} onChange={(v) => upd(setRules, r.id, { op: v as Op })} options={opOpts} />
              {!NO_VALUE.includes(r.op) && (
                <div className="min-w-28 flex-1">
                  <Input aria-label={t.value} placeholder={t.value} value={r.value} onChange={(e) => upd(setRules, r.id, { value: e.target.value })} dir="auto" className="py-1.5" />
                </div>
              )}
              <IconButton label={c.remove} variant="danger" onClick={() => setRules((l) => l.filter((x) => x.id !== r.id))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <ErrorText msg={error} />
        </Panel>
      </div>
      {headers.length > 0 && <CsvResult table={table} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-filtered" label={fmt(t.matched, { count: table.rows.length, total })} />}
    </div>
  );
}
