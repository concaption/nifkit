"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, Disclosure, ErrorText, FileDrop, MiniStats, ProgressBar, baseName, copyText, download, fmt, formatBytes, type ToolProps } from "./kit";
import { quoteCell } from "./_data/csv";
import type { CsvIn, CsvOut } from "./_tk-dev/csv.worker";

const ROW_H = 32;
const NUM_W = 64;
const OVERSCAN = 60;

type Meta = { headers: string[]; rows: number; cols: number; delim: string; numeric: boolean[] };
type Source = { file?: File; text?: string; name: string; size: number };
type Win = { q: number; start: number; rows: string[][]; index: number[] };

const DELIM_NAME: Record<string, string> = { ",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe" };

/** A realistic sample CSV, generated in code (20,000 orders). */
function sampleFile(): File {
  const cities = ["Berlin", "Lagos", "Austin", "Osaka", "Lima", "Paris", "Pune", "Oslo", "Cairo", "Perth"];
  const products = ["Desk lamp", "Notebook", "Water bottle", "Backpack", "Headphones", "Mug", "Keyboard", "Plant pot"];
  const status = ["paid", "shipped", "refunded", "pending"];
  let seed = 7;
  const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const lines = ["order_id,date,customer,city,product,quantity,unit_price,total,status"];
  for (let i = 1; i <= 20000; i++) {
    const q = 1 + Math.floor(r() * 5);
    const p = Math.round((5 + r() * 120) * 100) / 100;
    const d = new Date(Date.UTC(2025, 0, 1) + Math.floor(r() * 365) * 86400000).toISOString().slice(0, 10);
    const name = `Customer ${1000 + Math.floor(r() * 9000)}`;
    lines.push([10000 + i, d, name, cities[Math.floor(r() * cities.length)], `"${products[Math.floor(r() * products.length)]}"`, q, p.toFixed(2), (p * q).toFixed(2), status[Math.floor(r() * status.length)]].join(","));
  }
  return new File([lines.join("\n")], "sample-orders.csv", { type: "text/csv" });
}

export default function CsvViewer({ t, c }: ToolProps) {
  const worker = useRef<Worker | null>(null);
  const jobRef = useRef(0);
  const qRef = useRef(0);
  const [src, setSrc] = useState<Source | null>(null);
  const [delim, setDelim] = useState("auto");
  const [header, setHeader] = useState(true);
  const [phase, setPhase] = useState<"empty" | "loading" | "ready">("empty");
  const [progress, setProgress] = useState({ bytes: 0, total: 0, rows: 0 });
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [searchCol, setSearchCol] = useState("-1");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 | 0 }>({ col: -1, dir: 0 });
  const [count, setCount] = useState(0);
  const [queryMs, setQueryMs] = useState(0);
  const [win, setWin] = useState<Win | null>(null);
  const [widths, setWidths] = useState<number[]>([]);
  const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
  const [jump, setJump] = useState<number | null>(1);
  const [paste, setPaste] = useState("");
  const [exporting, setExporting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, h: 480 });
  const pendingCopy = useRef<((row: string[]) => void) | null>(null);
  const exportName = useRef("data.csv");

  const send = (m: CsvIn) => worker.current?.postMessage(m);

  const onMessage = useCallback((e: MessageEvent<CsvOut>) => {
    const m = e.data;
    if (m.job !== jobRef.current) return;
    if (m.type === "progress") setProgress({ bytes: m.bytes, total: m.total, rows: m.rows });
    else if (m.type === "error") {
      setError(m.message);
      setPhase("empty");
    } else if (m.type === "ready") {
      if (box.current) box.current.scrollTop = 0;
      setMeta({ headers: m.headers, rows: m.rows, cols: m.cols, delim: m.delim, numeric: m.numeric });
      setWidths([]);
      setPhase("ready");
      setSel(null);
      // Run the current sort/search against the new data.
      qRef.current++;
      setWin(null);
      setCount(m.rows);
    } else if (m.type === "view") {
      if (m.q !== qRef.current) return;
      setCount(m.count);
      setQueryMs(m.ms);
      setWin(null);
    } else if (m.type === "rows") {
      if (m.q !== qRef.current) return;
      setWin({ q: m.q, start: m.start, rows: m.rows, index: m.index });
    } else if (m.type === "row") {
      pendingCopy.current?.(m.row);
      pendingCopy.current = null;
    } else if (m.type === "export") {
      download(m.blob, exportName.current, "text/csv;charset=utf-8");
      setExporting(false);
    }
  }, []);

  const ensureWorker = () => {
    if (!worker.current) {
      worker.current = new Worker(new URL("./_tk-dev/csv.worker.ts", import.meta.url));
      worker.current.onmessage = onMessage as (e: MessageEvent) => void;
    }
    return worker.current;
  };
  useEffect(() => () => worker.current?.terminate(), []);

  const load = (s: Source, d = delim) => {
    ensureWorker();
    const job = ++jobRef.current;
    setSrc(s);
    setError("");
    setPhase("loading");
    setProgress({ bytes: 0, total: s.size, rows: 0 });
    setSort({ col: -1, dir: 0 });
    setSearch("");
    setSearchCol("-1");
    box.current?.scrollTo({ top: 0, left: 0 });
    send({ type: "load", job, file: s.file, text: s.text, delim: d, header });
  };
  const cancel = () => {
    worker.current?.terminate();
    worker.current = null;
    jobRef.current++;
    setPhase("empty");
    setSrc(null);
    setMeta(null);
  };

  // Sort or search changed (or new data): ask the worker for a new view, debounced for typing.
  useEffect(() => {
    if (phase !== "ready" || !meta) return;
    const id = setTimeout(() => {
      const q = ++qRef.current;
      setWin(null);
      send({ type: "query", job: jobRef.current, q, sortCol: sort.col, sortDir: sort.dir, search, searchCol: Number(searchCol), caseSensitive });
    }, 120);
    return () => clearTimeout(id);
  }, [phase, meta, sort, search, searchCol, caseSensitive]);

  // Fetch the window of rows around the scroll position.
  const first = Math.floor(scroll.top / ROW_H);
  const visible = Math.ceil(scroll.h / ROW_H) + 1;
  useEffect(() => {
    if (phase !== "ready" || !count) return;
    if (win && win.q === qRef.current && first >= win.start && first + visible <= win.start + win.rows.length) return;
    if (win && win.q === qRef.current && win.start + win.rows.length >= count && first >= win.start) return;
    const start = Math.max(0, first - OVERSCAN);
    send({ type: "rows", job: jobRef.current, q: qRef.current, start, end: Math.min(count, first + visible + OVERSCAN) });
  }, [phase, count, first, visible, win]);

  // Column widths from the header and the first rows seen.
  useEffect(() => {
    if (!meta || widths.length || !win) return;
    const w = meta.headers.map((h, i) => {
      let len = h.length + 3;
      for (const r of win.rows.slice(0, 80)) len = Math.max(len, Math.min(60, (r[i] ?? "").length));
      return Math.max(72, Math.min(360, Math.round(len * 7.5 + 24)));
    });
    setWidths(w);
  }, [meta, win, widths.length]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScroll((s) => ({ ...s, h: el.clientHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phase]);

  const rowAt = (r: number) => (win && r >= win.start && r < win.start + win.rows.length ? win.rows[r - win.start] : null);
  const numAt = (r: number) => (win && r >= win.start && r < win.start + win.index.length ? win.index[r - win.start] : null);

  const toggleSort = (col: number) =>
    setSort((s) => (s.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : { col: -1, dir: 0 }));

  const scrollToRow = (r: number) => {
    const el = box.current;
    if (!el) return;
    const top = r * ROW_H;
    const head = ROW_H;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_H > el.scrollTop + el.clientHeight - head) el.scrollTop = top + ROW_H - el.clientHeight + head;
  };
  const goTo = () => {
    if (!jump || !count) return;
    const r = Math.min(count, Math.max(1, Math.round(jump))) - 1;
    if (box.current) box.current.scrollTop = r * ROW_H;
    setSel({ r, c: 0 });
    box.current?.focus();
  };

  const withRow = (r: number, f: (row: string[]) => void) => {
    const row = rowAt(r);
    if (row) return f(row);
    pendingCopy.current = f;
    send({ type: "row", job: jobRef.current, index: r });
  };
  const copyCell = () => sel && withRow(sel.r, (row) => void copyText(row[sel.c] ?? ""));
  const copyRow = () => sel && meta && withRow(sel.r, (row) => void copyText(Array.from({ length: meta.cols }, (_, i) => quoteCell(row[i] ?? "", meta.delim)).join(meta.delim)));

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!meta || !count) return;
    const cur = sel ?? { r: first, c: 0 };
    const page = Math.max(1, visible - 2);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    let next: { r: number; c: number } | null = null;
    if (e.key === "ArrowDown") next = { ...cur, r: Math.min(count - 1, cur.r + 1) };
    else if (e.key === "ArrowUp") next = { ...cur, r: Math.max(0, cur.r - 1) };
    else if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = { ...cur, c: Math.min(meta.cols - 1, cur.c + 1) };
    else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = { ...cur, c: Math.max(0, cur.c - 1) };
    else if (e.key === "PageDown") next = { ...cur, r: Math.min(count - 1, cur.r + page) };
    else if (e.key === "PageUp") next = { ...cur, r: Math.max(0, cur.r - page) };
    else if (e.key === "Home" && (e.ctrlKey || e.metaKey)) next = { r: 0, c: 0 };
    else if (e.key === "End" && (e.ctrlKey || e.metaKey)) next = { r: count - 1, c: cur.c };
    else if ((e.ctrlKey || e.metaKey) && e.key === "c" && sel && !window.getSelection()?.toString()) {
      e.preventDefault();
      copyCell();
      return;
    }
    if (!next) return;
    e.preventDefault();
    setSel(next);
    scrollToRow(next.r);
  };

  const exportView = () => {
    if (!meta || !src) return;
    exportName.current = `${baseName(src.name)}${count !== meta.rows ? "-filtered" : ""}.csv`;
    setExporting(true);
    send({ type: "export", job: jobRef.current, delim: meta.delim });
  };

  const cols = meta?.cols ?? 0;
  const colW = (i: number) => widths[i] ?? 140;
  const totalW = NUM_W + Array.from({ length: cols }, (_, i) => colW(i)).reduce((a, b) => a + b, 0);
  const gridCols = `${NUM_W}px ${Array.from({ length: cols }, (_, i) => `${colW(i)}px`).join(" ")}`;
  const selRow = sel ? rowAt(sel.r) : null;

  const delimOptions = [
    { value: "auto", label: t.auto },
    { value: ",", label: t.comma },
    { value: ";", label: t.semicolon },
    { value: "\t", label: t.tab },
    { value: "|", label: t.pipe },
  ];

  return (
    <div className="space-y-4">
      {phase === "empty" && (
        <>
          <FileDrop
            accept=".csv,.tsv,.txt,.tab,text/csv,text/tab-separated-values,text/plain"
            onFiles={([f]) => f && load({ file: f, name: f.name, size: f.size })}
            c={c}
            hint={t.dropHint}
            sample={() => [sampleFile()]}
          />
          <Disclosure summary={t.pasteTitle}>
            <div className="space-y-2">
              <textarea className="code-field" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t.pastePlaceholder} aria-label={t.pasteTitle} spellCheck={false} dir="auto" />
              <Button type="button" variant="primary" disabled={!paste.trim()} onClick={() => load({ text: paste, name: "pasted.csv", size: paste.length })}>
                {t.open}
              </Button>
            </div>
          </Disclosure>
          <ErrorText msg={error ? fmt(t.readError, { msg: error }) : ""} />
        </>
      )}

      {phase === "loading" && src && (
        <div className="panel space-y-3" aria-live="polite">
          <ProgressBar value={progress.total ? progress.bytes / progress.total : null} label={fmt(t.loading, { name: src.name })} showValue minFill />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
            <span>{fmt(t.loadingRows, { n: progress.rows.toLocaleString(), size: formatBytes(progress.bytes), total: formatBytes(progress.total) })}</span>
            <Button type="button" size="sm" variant="secondary" onClick={cancel}>
              {t.cancel}
            </Button>
          </div>
        </div>
      )}

      {phase === "ready" && meta && src && (
        <>
          <Controls>
            <div className="flex min-w-0 flex-1 basis-60 items-end gap-2">
              <div className="min-w-0 flex-1">
                <span className="label">{t.search}</span>
                <SearchInput value={search} onChange={setSearch} placeholder={t.searchPlaceholder} ariaLabel={t.search} debounceMs={150} />
              </div>
            </div>
            <Select
              label={t.searchIn}
              value={searchCol}
              onChange={setSearchCol}
              containerClassName="w-full sm:w-48"
              options={[{ value: "-1", label: t.allColumns }, ...meta.headers.map((h, i) => ({ value: String(i), label: h }))]}
            />
            <Check label={t.caseSensitive} v={caseSensitive} set={setCaseSensitive} />
          </Controls>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <MiniStats
              items={[
                [t.rows, count === meta.rows ? meta.rows.toLocaleString() : fmt(t.ofRows, { n: count.toLocaleString(), total: meta.rows.toLocaleString() })],
                [t.columns, meta.cols.toLocaleString()],
                [t.delimiter, t[DELIM_NAME[meta.delim] ?? "custom"] ?? meta.delim],
              ]}
            />
            <div className="flex flex-wrap items-end gap-2">
              <NumberField label={t.goToRow} value={jump} onChange={setJump} min={1} max={Math.max(1, count)} className="w-28" />
              <Button type="button" variant="secondary" onClick={goTo} disabled={!count}>
                {t.go}
              </Button>
              <Button type="button" variant="primary" className="gap-1.5" onClick={exportView} isLoading={exporting} disabled={!count}>
                <Download size={16} aria-hidden="true" />
                {count === meta.rows ? t.downloadCsv : t.downloadFiltered}
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface-card shadow-xs">
            <div
              ref={box}
              tabIndex={0}
              role="grid"
              aria-label={src.name}
              aria-rowcount={count + 1}
              aria-colcount={cols + 1}
              onKeyDown={onKey}
              onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight })}
              className="relative h-[60vh] min-h-72 overflow-auto outline-none focus-visible:shadow-focus"
            >
              <div style={{ width: totalW, height: (count + 1) * ROW_H }} className="relative">
                <div role="row" className="sticky top-0 z-10 grid border-b border-border bg-surface-section text-[13px] font-medium text-text-primary" style={{ gridTemplateColumns: gridCols, height: ROW_H }}>
                  <div role="columnheader" className="sticky start-0 z-10 flex items-center justify-end border-e border-border bg-surface-section px-2 text-text-tertiary">
                    #
                  </div>
                  {meta.headers.map((h, i) => {
                    const on = sort.col === i && sort.dir !== 0;
                    return (
                      <div role="columnheader" key={i} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="min-w-0 border-e border-border">
                        <button type="button" onClick={() => toggleSort(i)} title={fmt(t.sortBy, { col: h })} className={cn("flex h-full w-full items-center gap-1 px-2 text-start hover:bg-surface-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary", meta.numeric[i] && "justify-end")}>
                          <span className="truncate" dir="auto">
                            {h}
                          </span>
                          {on ? sort.dir === 1 ? <ArrowUp size={13} className="shrink-0 text-brand-primary" aria-hidden="true" /> : <ArrowDown size={13} className="shrink-0 text-brand-primary" aria-hidden="true" /> : <ArrowUpDown size={13} className="shrink-0 opacity-30" aria-hidden="true" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {Array.from({ length: Math.min(visible + 2, Math.max(0, count - first)) }, (_, k) => {
                  const r = first + k;
                  const row = rowAt(r);
                  const num = numAt(r);
                  return (
                    <div
                      role="row"
                      aria-rowindex={r + 2}
                      key={r}
                      className={cn("absolute inset-x-0 grid border-b border-border/60 text-[13px]", r % 2 ? "bg-surface-section/40" : "bg-surface-card")}
                      style={{ top: (r + 1) * ROW_H, height: ROW_H, gridTemplateColumns: gridCols, width: totalW }}
                    >
                      <div role="rowheader" className={cn("sticky start-0 flex items-center justify-end border-e border-border px-2 tabular-nums text-text-tertiary", r % 2 ? "bg-surface-section" : "bg-surface-card")} dir="ltr">
                        {num ?? ""}
                      </div>
                      {Array.from({ length: cols }, (_, i) => {
                        const v = row?.[i] ?? "";
                        const active = sel?.r === r && sel.c === i;
                        return (
                          <div
                            role="gridcell"
                            key={i}
                            aria-selected={active}
                            onClick={() => setSel({ r, c: i })}
                            title={v.length > 30 ? v : undefined}
                            className={cn("flex min-w-0 cursor-default items-center border-e border-border/60 px-2", meta.numeric[i] && "justify-end tabular-nums", active && "bg-brand-primary-light/60 ring-2 ring-inset ring-brand-primary")}
                          >
                            {row ? (
                              <span className="truncate" dir={meta.numeric[i] ? "ltr" : "auto"}>
                                {v}
                              </span>
                            ) : (
                              <span className="h-2.5 w-2/3 rounded bg-surface-section" aria-hidden="true" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              {count === 0 && <p className="absolute inset-x-0 top-16 text-center text-sm text-text-secondary">{t.noMatches}</p>}
            </div>
          </div>

          <div className="flex min-h-10 flex-wrap items-center gap-2 text-[13px]" aria-live="polite">
            {sel && meta ? (
              <>
                <span className="text-text-secondary">{fmt(t.selected, { row: (numAt(sel.r) ?? sel.r + 1).toLocaleString(), col: meta.headers[sel.c] })}</span>
                <span className="min-w-0 max-w-full flex-1 basis-40 truncate font-mono text-text-primary" dir="auto">
                  {selRow?.[sel.c] ?? ""}
                </span>
                <Button type="button" size="sm" variant="secondary" onClick={copyCell}>
                  {t.copyCell}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={copyRow}>
                  {t.copyRow}
                </Button>
              </>
            ) : (
              <span className="text-text-tertiary">{t.tip}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-3 text-[13px] text-text-secondary">
              <span className="truncate font-medium text-text-primary">{src.name}</span>
              <span>{formatBytes(src.size)}</span>
              {queryMs > 0 && <span>{fmt(t.queryTime, { ms: queryMs })}</span>}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label={t.delimiter}
                value={delim}
                size="sm"
                onChange={(d) => {
                  setDelim(d);
                  load(src, d);
                }}
                containerClassName="w-36"
                options={delimOptions}
              />
              <Check
                label={t.header}
                v={header}
                set={(h) => {
                  setHeader(h);
                  send({ type: "header", job: jobRef.current, header: h });
                }}
              />
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={cancel}>
                <X size={15} aria-hidden="true" />
                {t.close}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
