"use client";
import { useMemo, useState } from "react";
import { Check, DownloadButton, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { delimExt, tableToCsv, type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { CsvInput, DataTable, Seg, outFile, useCsv } from "./_data/ui";

export default function CsvDuplicates({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const { headers, rows } = csv.table;
  const [scope, setScope] = useState<"all" | "some">("some");
  const [cols, setCols] = useState<Set<number>>(new Set([1, 2]));
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [ignoreSpace, setIgnoreSpace] = useState(true);
  const [keep, setKeep] = useState<"first" | "last" | "none">("first");
  const [view, setView] = useState<"deduped" | "dupes" | "groups">("groups");

  const keyCols = scope === "all" ? headers.map((_, i) => i) : [...cols].filter((i) => i < headers.length).sort((a, b) => a - b);

  const res = useMemo(() => {
    const keyOf = (r: string[]) =>
      keyCols
        .map((i) => {
          let v = r[i] ?? "";
          if (ignoreSpace) v = v.trim().replace(/\s+/g, " ");
          if (ignoreCase) v = v.toLowerCase();
          return v;
        })
        .join("\u0001");
    const groups = new Map<string, number[]>();
    rows.forEach((r, i) => {
      const k = keyOf(r);
      const g = groups.get(k);
      if (g) g.push(i);
      else groups.set(k, [i]);
    });
    const dupGroups = [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length || a[0] - b[0]);
    const keepIdx = new Set<number>();
    for (const g of groups.values()) {
      if (g.length === 1) keepIdx.add(g[0]);
      else if (keep === "first") keepIdx.add(g[0]);
      else if (keep === "last") keepIdx.add(g[g.length - 1]);
    }
    const deduped: Table = { headers, rows: rows.filter((_, i) => keepIdx.has(i)) };
    const dupes: Table = { headers, rows: rows.filter((_, i) => !keepIdx.has(i)) };
    const groupTable: Table = {
      headers: [t.count, t.rowNumbers, ...keyCols.map((i) => headers[i])],
      rows: dupGroups.map((g) => [String(g.length), g.map((i) => i + 1).join(", "), ...keyCols.map((i) => rows[g[0]][i] ?? "")]),
    };
    const extra = dupGroups.reduce((s, g) => s + g.length - 1, 0);
    return { deduped, dupes, groupTable, groups: dupGroups.length, extra, unique: groups.size };
  }, [rows, headers, keyCols.join(","), ignoreCase, ignoreSpace, keep, t.count, t.rowNumbers]);

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <Seg label={t.compare} value={scope} onChange={setScope} options={[{ value: "all", label: t.allColumns }, { value: "some", label: t.chosenColumns }]} />
          <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
          <Check label={t.ignoreSpace} v={ignoreSpace} set={setIgnoreSpace} />
          <Seg label={t.keep} value={keep} onChange={setKeep} options={[{ value: "first", label: t.keepFirst }, { value: "last", label: t.keepLast }, { value: "none", label: t.keepNone }]} />
        </div>
        {scope === "some" && (
          <div>
            <p className="label">{t.keyColumns}</p>
            <div className="flex flex-wrap gap-x-4">
              {headers.map((h, i) => (
                <Check
                  key={i}
                  label={h}
                  v={cols.has(i)}
                  set={(v) =>
                    setCols((p) => {
                      const n = new Set(p);
                      if (v) n.add(i);
                      else n.delete(i);
                      return n;
                    })
                  }
                />
              ))}
            </div>
          </div>
        )}
      </Panel>
      <Stats>
        <Stat label={t.totalRows} value={rows.length} />
        <Stat label={t.uniqueRows} value={res.unique} />
        <Stat label={t.dupGroups} value={res.groups} />
        <Stat label={t.extraRows} value={res.extra} />
      </Stats>
      {keyCols.length > 0 && (
        <div className="space-y-2">
          <Seg
            label={t.show}
            value={view}
            onChange={setView}
            options={[
              { value: "groups", label: t.viewGroups },
              { value: "deduped", label: t.viewDeduped },
              { value: "dupes", label: t.viewDupes },
            ]}
          />
          {view === "groups" ? (
            <div>
              <PaneHeader label={fmt(t.groupsTitle, { count: res.groups })}>
                <DownloadButton
                  data={res.groups ? tableToCsv(res.deduped, csv.eff) : null}
                  filename={outFile(csv.fileName, "-deduped", delimExt(csv.eff))}
                  type="text/csv;charset=utf-8"
                  c={c}
                  label={t.downloadDeduped}
                  variant="primary"
                />
              </PaneHeader>
              {res.groups ? <DataTable headers={res.groupTable.headers} rows={res.groupTable.rows} t={t} rowNumbers={false} /> : <p className="text-sm text-text-tertiary">{t.noDupes}</p>}
            </div>
          ) : view === "deduped" ? (
            <CsvResult table={res.deduped} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-deduped" label={fmt(t.dedupedTitle, { count: res.deduped.rows.length })} />
          ) : (
            <CsvResult table={res.dupes} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-duplicates" label={fmt(t.dupesTitle, { count: res.dupes.rows.length })} />
          )}
        </div>
      )}
    </div>
  );
}
