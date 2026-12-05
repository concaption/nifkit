"use client";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Plus, Redo2, Trash2, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { compareCells, toCsv, uniqueNames, type Table } from "./_data/csv";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { CsvInput, DropTextarea, Seg, useCsv } from "./_data/ui";

const PAGE = 100;
const HISTORY = 50;
type Fmt = "csv" | "tsv" | "json";

function Cell({ value, onCommit, label, header }: { value: string; onCommit: (v: string) => void; label: string; header?: boolean }) {
  return (
    <input
      key={value}
      defaultValue={value}
      aria-label={label}
      dir="auto"
      spellCheck={false}
      onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          (e.target as HTMLInputElement).value = value;
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={`w-full min-w-24 rounded-md bg-transparent px-2 py-1 text-sm outline-none focus:bg-surface-card focus:shadow-focus ${header ? "font-medium text-text-primary" : "text-text-secondary"}`}
    />
  );
}

export default function CsvStudio({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const [past, setPast] = useState<Table[]>([]);
  const [future, setFuture] = useState<Table[]>([]);
  const [data, setData] = useState<Table>(csv.table);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [format, setFormat] = useState<Fmt>("csv");
  const [outDelim, setOutDelim] = useState(",");
  const [onlyVisible, setOnlyVisible] = useState(false);

  useEffect(() => {
    setData(csv.table);
    setPast([]);
    setFuture([]);
    setSort(null);
    setPage(0);
  }, [csv.table]);

  const commit = (next: Table) => {
    setPast((p) => [...p.slice(-HISTORY + 1), data]);
    setFuture([]);
    setData(next);
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [data, ...f]);
    setData(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, data]);
    setData(future[0]);
    setFuture((f) => f.slice(1));
  };

  // View: indices into data.rows after filter and sort.
  const view = useMemo(() => {
    let idx = data.rows.map((_, i) => i);
    const needle = q.trim().toLowerCase();
    if (needle) idx = idx.filter((i) => data.rows[i].some((v) => v.toLowerCase().includes(needle)));
    if (sort) idx = [...idx].sort((a, b) => compareCells(data.rows[a][sort.col] ?? "", data.rows[b][sort.col] ?? "") * sort.dir || a - b);
    return idx;
  }, [data, q, sort]);

  const pages = Math.max(1, Math.ceil(view.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const shown = view.slice(pg * PAGE, pg * PAGE + PAGE);

  const setCell = (r: number, ci: number, v: string) => {
    const rows = [...data.rows];
    rows[r] = rows[r].map((x, j) => (j === ci ? v : x));
    commit({ headers: data.headers, rows });
  };
  const renameCol = (ci: number, v: string) => commit({ headers: uniqueNames(data.headers.map((h, j) => (j === ci ? v.trim() || h : h))), rows: data.rows });
  const deleteCol = (ci: number) => {
    commit({ headers: data.headers.filter((_, j) => j !== ci), rows: data.rows.map((r) => r.filter((_, j) => j !== ci)) });
    if (sort?.col === ci) setSort(null);
  };
  const addCol = () => commit({ headers: uniqueNames([...data.headers, `column_${data.headers.length + 1}`]), rows: data.rows.map((r) => [...r, ""]) });
  const deleteRow = (r: number) => commit({ headers: data.headers, rows: data.rows.filter((_, i) => i !== r) });
  const addRow = () => {
    commit({ headers: data.headers, rows: [...data.rows, data.headers.map(() => "")] });
    setQ("");
    setSort(null);
    setPage(Math.floor(data.rows.length / PAGE));
  };
  const trimAll = () => commit({ headers: data.headers.map((h) => h.trim()), rows: data.rows.map((r) => r.map((v) => v.trim())) });
  const dropEmpty = () => commit({ headers: data.headers, rows: data.rows.filter((r) => r.some((v) => v.trim())) });
  const dedupe = () => {
    const seen = new Set<string>();
    commit({
      headers: data.headers,
      rows: data.rows.filter((r) => {
        const k = r.join("\u0001");
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }),
    });
  };
  const applySort = () => {
    if (!sort) return;
    commit({ headers: data.headers, rows: [...data.rows].sort((a, b) => compareCells(a[sort.col] ?? "", b[sort.col] ?? "") * sort.dir) });
    setSort(null);
  };

  const exportRows = useMemo(
    () => (onlyVisible ? view.map((i) => data.rows[i]) : sort ? [...data.rows].sort((a, b) => compareCells(a[sort.col] ?? "", b[sort.col] ?? "") * sort.dir) : data.rows),
    [onlyVisible, view, data.rows, sort],
  );
  const output = useMemo(() => {
    if (format === "json") return JSON.stringify(exportRows.map((r) => Object.fromEntries(data.headers.map((h, i) => [h, r[i] ?? ""]))), null, 2);
    return toCsv([data.headers, ...exportRows], format === "tsv" ? "\t" : outDelim, { eol: "\n" });
  }, [format, outDelim, data.headers, exportRows]);
  const ext = format === "json" ? "json" : format === "tsv" ? "tsv" : "csv";
  const mime = format === "json" ? "application/json" : format === "tsv" ? "text/tab-separated-values" : "text/csv";

  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Y) outside a text field undo and redo table edits.
  const onKeys = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (!(e.ctrlKey || e.metaKey) || tag === "INPUT" || tag === "TEXTAREA") return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) (e.preventDefault(), undo());
    else if (k === "y" || (k === "z" && e.shiftKey)) (e.preventDefault(), redo());
  };

  const sortIcon = (ci: number) => (sort?.col === ci ? sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} /> : <ArrowUpDown size={13} className="opacity-40" />);
  const cycleSort = (ci: number) => setSort((s) => (s?.col !== ci ? { col: ci, dir: 1 } : s.dir === 1 ? { col: ci, dir: -1 } : null));

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} compact />
        <p className="mt-2 text-xs text-text-tertiary">{t.sourceNote}</p>
      </Panel>
      <div className="panel space-y-3" onKeyDown={onKeys}>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label={t.undo} variant="secondary" disabled={!past.length} onClick={undo}>
            <Undo2 size={16} />
          </IconButton>
          <IconButton label={t.redo} variant="secondary" disabled={!future.length} onClick={redo}>
            <Redo2 size={16} />
          </IconButton>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={addRow}>
            <Plus size={15} aria-hidden="true" />
            {t.addRow}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={addCol}>
            <Plus size={15} aria-hidden="true" />
            {t.addColumn}
          </Button>
          <Button size="sm" variant="ghost" onClick={trimAll}>
            {t.trimAll}
          </Button>
          <Button size="sm" variant="ghost" onClick={dropEmpty}>
            {t.dropEmpty}
          </Button>
          <Button size="sm" variant="ghost" onClick={dedupe}>
            {t.dedupe}
          </Button>
          {sort && (
            <Button size="sm" variant="ghost" onClick={applySort}>
              {t.applySort}
            </Button>
          )}
          <div className="ms-auto w-full sm:w-64">
            <SearchInput size="sm" value={q} onChange={(v) => (setQ(v), setPage(0))} placeholder={t.search} ariaLabel={t.search} />
          </div>
        </div>
        <div className="max-h-[36rem] overflow-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[1] bg-surface-section">
              <tr>
                <th className="w-10 border-b border-border px-2 text-end text-xs font-medium text-text-muted">#</th>
                {data.headers.map((h, ci) => (
                  <th key={`${ci}-${h}`} scope="col" className="border-b border-s border-border p-1 text-start align-middle">
                    <div className="flex items-center gap-0.5">
                      <Cell value={h} header label={fmt(t.columnName, { n: ci + 1 })} onCommit={(v) => renameCol(ci, v)} />
                      <IconButton label={fmt(t.sortBy, { name: h })} size="sm" onClick={() => cycleSort(ci)}>
                        {sortIcon(ci)}
                      </IconButton>
                      <IconButton label={fmt(t.deleteColumn, { name: h })} size="sm" variant="danger" onClick={() => deleteCol(ci)}>
                        <Trash2 size={13} />
                      </IconButton>
                    </div>
                  </th>
                ))}
                <th className="w-10 border-b border-border" />
              </tr>
            </thead>
            <tbody>
              {shown.map((ri) => (
                <tr key={ri} className="group border-b border-border last:border-0 hover:bg-surface-section/60">
                  <td className="px-2 text-end text-xs tabular-nums text-text-muted">{ri + 1}</td>
                  {data.headers.map((h, ci) => (
                    <td key={ci} className="border-s border-border p-0.5">
                      <Cell value={data.rows[ri][ci] ?? ""} label={`${h} ${ri + 1}`} onCommit={(v) => setCell(ri, ci, v)} />
                    </td>
                  ))}
                  <td className="px-1">
                    <IconButton label={fmt(t.deleteRow, { n: ri + 1 })} size="sm" variant="danger" className="opacity-60 group-hover:opacity-100" onClick={() => deleteRow(ri)}>
                      <Trash2 size={13} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <p className="p-6 text-center text-sm text-text-tertiary">{q ? t.noMatches : t.empty}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
          <span>{fmt(t.summary, { rows: data.rows.length, cols: data.headers.length, shown: view.length })}</span>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <IconButton label={t.prevPage} size="sm" disabled={pg === 0} onClick={() => setPage(pg - 1)}>
                <ChevronLeft size={15} className="rtl:rotate-180" />
              </IconButton>
              <span className="tabular-nums">{fmt(t.page, { page: pg + 1, pages })}</span>
              <IconButton label={t.nextPage} size="sm" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>
                <ChevronRight size={15} className="rtl:rotate-180" />
              </IconButton>
            </div>
          )}
        </div>
      </div>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <Seg label={t.exportAs} value={format} onChange={setFormat} options={[{ value: "csv", label: "CSV" }, { value: "tsv", label: "TSV" }, { value: "json", label: "JSON" }]} />
          {format === "csv" && (
            <Select
              label={t.delimiter}
              size="sm"
              containerClassName="w-44"
              value={outDelim}
              onChange={setOutDelim}
              options={[
                { value: ",", label: ", (comma)" },
                { value: ";", label: "; (semicolon)" },
                { value: "|", label: "| (pipe)" },
              ]}
            />
          )}
          <Check label={t.onlyVisible} v={onlyVisible} set={setOnlyVisible} />
        </div>
        <PaneHeader label={t.export}>
          <DownloadButton data={output} filename={`${csv.fileName ?? "data"}-edited.${ext}`} type={`${mime};charset=utf-8`} c={c} variant="primary" />
          <CopyButton text={output} c={c} />
        </PaneHeader>
        <DropTextarea readOnly value={output.length > 200_000 ? `${output.slice(0, 200_000)}\n…` : output} rows={8} dir="ltr" label={t.export} className="min-h-40" />
      </Panel>
    </div>
  );
}
