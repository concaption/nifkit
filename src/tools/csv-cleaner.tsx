"use client";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, DataTable, ErrorText, Panel, PaneHeader, Stat, Stats, type ToolProps } from "./kit";
import { uniqueNames, type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { HEADER_CASES, VALUE_OPS, applyValueOp, headerCase, type HeaderCase, type ValueOp } from "./_data/cleanops";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { CsvInput, Seg, useCsv } from "./_data/ui";

type Col = { keep: boolean; name: string; op: ValueOp };

export default function CsvCleaner({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const { headers, rows } = csv.table;
  const [trim, setTrim] = useState(true);
  const [collapse, setCollapse] = useState(true);
  const [stripCtl, setStripCtl] = useState(true);
  const [dropEmptyRows, setDropEmptyRows] = useState(true);
  const [dropEmptyCols, setDropEmptyCols] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [hCase, setHCase] = useState<HeaderCase>("snake");
  const [dateOrder, setDateOrder] = useState<"dmy" | "mdy">("dmy");
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [useRegex, setUseRegex] = useState(false);
  const [cols, setCols] = useState<Col[]>([]);

  const sig = headers.join("\u0000");
  useEffect(() => {
    setCols(headers.map((h) => ({ keep: true, name: "", op: "none" })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const setCol = (i: number, p: Partial<Col>) => setCols((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const res = useMemo((): { table: Table; error: string | null; stats: { trimmed: number; emptyRows: number; dupes: number; emptyCols: number; replaced: number } } => {
    let error: string | null = null;
    let re: RegExp | null = null;
    if (find) {
      try {
        re = useRegex ? new RegExp(find, "g") : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
      } catch (e) {
        error = `${t.badRegex}: ${e instanceof Error ? e.message : ""}`;
      }
    }
    const stats = { trimmed: 0, emptyRows: 0, dupes: 0, emptyCols: 0, replaced: 0 };
    const colCfg = headers.map((_, i) => cols[i] ?? { keep: true, name: "", op: "none" as ValueOp });
    let out = rows.map((r) =>
      r.map((v0, ci) => {
        let v = v0;
        if (stripCtl) v = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​﻿]/g, "");
        if (trim) {
          const tv = v.trim();
          if (tv !== v) stats.trimmed++;
          v = tv;
        }
        if (collapse) v = v.replace(/[ \t ]{2,}/g, " ");
        if (re) {
          const nv = v.replace(re, repl);
          if (nv !== v) stats.replaced++;
          v = nv;
        }
        return applyValueOp(v, colCfg[ci].op, dateOrder);
      }),
    );
    if (dropEmptyRows) {
      const before = out.length;
      out = out.filter((r) => r.some((v) => v.trim() !== ""));
      stats.emptyRows = before - out.length;
    }
    if (dedupe) {
      const seen = new Set<string>();
      const before = out.length;
      out = out.filter((r) => {
        const k = r.join("\u0001");
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      stats.dupes = before - out.length;
    }
    let keepIdx = headers.map((_, i) => i).filter((i) => colCfg[i].keep);
    if (dropEmptyCols) {
      const before = keepIdx.length;
      keepIdx = keepIdx.filter((i) => out.some((r) => (r[i] ?? "").trim() !== ""));
      stats.emptyCols = before - keepIdx.length;
    }
    const hs = uniqueNames(keepIdx.map((i) => headerCase(colCfg[i].name.trim() || headers[i], hCase)));
    return { table: { headers: hs, rows: out.map((r) => keepIdx.map((i) => r[i] ?? "")) }, error, stats };
  }, [rows, headers, cols, trim, collapse, stripCtl, dropEmptyRows, dropEmptyCols, dedupe, hCase, dateOrder, find, repl, useRegex, t.badRegex]);

  const opOptions = VALUE_OPS.map((o) => ({ value: o, label: t[`op_${o}`] }));

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <PaneHeader label={t.cleanup} />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Check label={t.trim} v={trim} set={setTrim} />
            <Check label={t.collapse} v={collapse} set={setCollapse} />
            <Check label={t.stripCtl} v={stripCtl} set={setStripCtl} />
            <Check label={t.dropEmptyRows} v={dropEmptyRows} set={setDropEmptyRows} />
            <Check label={t.dropEmptyCols} v={dropEmptyCols} set={setDropEmptyCols} />
            <Check label={t.dedupe} v={dedupe} set={setDedupe} />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Select label={t.headerCase} size="sm" containerClassName="w-48" value={hCase} onChange={(v) => setHCase(v as HeaderCase)} options={HEADER_CASES.map((h) => ({ value: h, label: t[`case_${h}`] }))} />
            <Seg label={t.dateOrder} value={dateOrder} onChange={setDateOrder} options={[{ value: "dmy", label: t.dmy }, { value: "mdy", label: t.mdy }]} />
          </div>
        </Panel>
        <Panel className="space-y-3">
          <PaneHeader label={t.findReplace} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t.find} value={find} onChange={(e) => setFind(e.target.value)} dir="auto" />
            <Input label={t.replaceWith} value={repl} onChange={(e) => setRepl(e.target.value)} dir="auto" />
          </div>
          <Check label={t.useRegex} v={useRegex} set={setUseRegex} />
          <ErrorText msg={res.error} />
        </Panel>
      </div>
      {headers.length > 0 && (
        <Panel>
          <PaneHeader label={t.columns} />
          <DataTable
            framed={false}
            dense
            className="overflow-hidden rounded-xl border border-border"
            rows={headers.map((h, i) => ({ h, i }))}
            columns={[
              { key: "keep", header: t.keep, width: "1%", render: ({ h, i }) => <Check label={<span className="sr-only">{h}</span>} v={cols[i]?.keep ?? true} set={(v) => setCol(i, { keep: v })} /> },
              { key: "col", header: t.column, render: ({ h }) => <span title={h} className="block max-w-40 truncate">{h}</span> },
              { key: "rename", header: t.rename, render: ({ h, i }) => <Input aria-label={`${t.rename}: ${h}`} value={cols[i]?.name ?? ""} placeholder={headerCase(h, hCase)} onChange={(e) => setCol(i, { name: e.target.value })} className="min-w-32 py-1.5" dir="auto" /> },
              { key: "op", header: t.convert, render: ({ h, i }) => <Select aria-label={`${t.convert}: ${h}`} size="sm" containerClassName="min-w-40" value={cols[i]?.op ?? "none"} onChange={(v) => setCol(i, { op: v as ValueOp })} options={opOptions} /> },
            ]}
          />
        </Panel>
      )}
      <Stats className="lg:grid-cols-5">
        <Stat label={t.statTrimmed} value={res.stats.trimmed} />
        <Stat label={t.statReplaced} value={res.stats.replaced} />
        <Stat label={t.statEmptyRows} value={res.stats.emptyRows} />
        <Stat label={t.statDupes} value={res.stats.dupes} />
        <Stat label={t.statEmptyCols} value={res.stats.emptyCols} />
      </Stats>
      {headers.length > 0 && <CsvResult table={res.table} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-clean" />}
    </div>
  );
}
