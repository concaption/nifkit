"use client";
import { useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, PaneHeader, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, Preview, ProgressBar, useCol, useLeads } from "./_outreach-2/LeadSource";
import { GATEWAYS, lookupMx, pool, type MxResult } from "./_outreach-2/mx";
import { SAMPLE_DOMAINS } from "./_outreach-2/samples";
import { domainOf, findCol, outName, tableToCsv, type Table } from "./_outreach-2/table";

const LIMIT = 6;

export default function EmailProviderLookup({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_DOMAINS, "email");
  const { table } = leads;
  const [col, setCol] = useCol(leads, (h, r) => {
    const e = findCol(h, "email", r);
    if (e >= 0) return e;
    const d = findCol(h, "domain");
    return d >= 0 ? d : Math.max(0, findCol(h, "website"));
  });
  const [results, setResults] = useState<Map<string, MxResult>>(new Map());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const abort = useRef<AbortController | null>(null);

  const rowDomains = useMemo(() => (col < 0 ? [] : table.rows.map((r) => domainOf(r[col] ?? ""))), [table, col]);
  const domainCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of rowDomains) if (d) m.set(d, (m.get(d) ?? 0) + 1);
    return m;
  }, [rowDomains]);
  const todo = useMemo(() => [...domainCounts.keys()].filter((d) => !results.has(d)), [domainCounts, results]);

  const label = (r: MxResult | undefined) => (!r ? t.pending : r.status === "ok" ? r.provider === "Other" ? t.other : r.provider : r.status === "nomx" ? t.noMx : r.status === "nxdomain" ? t.nxdomain : t.failed);

  async function run() {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError(null);
    setDone(0);
    setTotal(todo.length);
    const next = new Map(results);
    let n = 0;
    let failures = 0;
    let lastPaint = 0;
    try {
      await pool(
        todo,
        LIMIT,
        async (d) => {
          try {
            const r = await lookupMx(d, ctrl.signal);
            if (r.status === "error") failures++;
            next.set(d, r);
          } catch {
            if (!ctrl.signal.aborted) next.set(d, { domain: d, provider: "", mx: [], status: "error" });
          }
          n++;
          const now = performance.now();
          if (now - lastPaint > 200) {
            lastPaint = now;
            setDone(n);
            setResults(new Map(next));
          }
        },
        ctrl.signal,
      );
    } finally {
      setDone(n);
      setResults(new Map(next));
      setBusy(false);
      if (failures && failures === n) setError(t.allFailed);
    }
  }

  const summary = useMemo(() => {
    const m = new Map<string, { emails: number; domains: number }>();
    for (const [d, count] of domainCounts) {
      const k = label(results.get(d));
      const cur = m.get(k) ?? { emails: 0, domains: 0 };
      cur.emails += count;
      cur.domains += 1;
      m.set(k, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].emails - a[1].emails);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domainCounts, results, t]);

  const domainTable: Table = useMemo(() => {
    const rows = [...domainCounts.entries()]
      .map(([d, n]) => {
        const r = results.get(d);
        return [d, label(r), r && GATEWAYS.has(r.provider) ? t.yes : "", r?.mx.slice(0, 3).join(" ") ?? "", String(n)];
      })
      .filter((r) => filter === "all" || r[1] === filter)
      .sort((a, b) => Number(b[4]) - Number(a[4]));
    return { headers: [t.colDomain, t.colProvider, t.colGateway, t.colMx, t.colCount], rows };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domainCounts, results, filter, t]);

  const enriched = (onlyProvider?: string): Table => {
    const headers = [...table.headers, "mail_provider", "mx_host"];
    const rows: string[][] = [];
    table.rows.forEach((r, i) => {
      const res = results.get(rowDomains[i]);
      const p = rowDomains[i] ? label(res) : t.noDomain;
      if (onlyProvider && p !== onlyProvider) return;
      rows.push([...r, p, res?.mx[0] ?? ""]);
    });
    return { headers, rows };
  };

  async function downloadZip() {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    for (const [p] of summary) {
      const tb = enriched(p);
      if (tb.rows.length) zip.file(`${p.replace(/[^\w.-]+/g, "-").replace(/-+$/, "")}.csv`, tableToCsv(tb, leads.delim));
    }
    download(await zip.generateAsync({ type: "blob" }), outName(leads.fileName, "-by-provider", "zip"));
  }

  const lookedUp = [...domainCounts.keys()].filter((d) => results.has(d)).length;
  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_DOMAINS} sampleName="sample-emails.txt" />
      </Panel>
      <Controls>
        {table.headers.length > 1 && <ColPick label={t.col} headers={table.headers} value={col} onChange={setCol} />}
        {busy ? (
          <Button variant="secondary" onClick={() => abort.current?.abort()}>
            {t.stop}
          </Button>
        ) : (
          <Button onClick={run} disabled={!todo.length}>
            {todo.length ? fmt(t.lookup, { n: todo.length.toLocaleString() }) : t.allDone}
          </Button>
        )}
        <p className="basis-full text-xs text-text-tertiary">{t.privacy}</p>
      </Controls>
      {busy && <ProgressBar value={total ? done / total : 1} label={fmt(t.progress, { done: done.toLocaleString(), total: total.toLocaleString() })} />}
      <ErrorText msg={error} />
      <Stats>
        <Stat label={t.rows} value={table.rows.length.toLocaleString()} />
        <Stat label={t.domains} value={domainCounts.size.toLocaleString()} />
        <Stat label={t.checked} value={lookedUp.toLocaleString()} />
      </Stats>
      {lookedUp > 0 && (
        <Panel className="space-y-3">
          <PaneHeader label={t.byProvider}>
            <Button size="sm" variant="secondary" onClick={downloadZip}>
              {t.zip}
            </Button>
            <CsvDownload table={enriched()} delim={leads.delim} filename={outName(leads.fileName, "-providers")} c={c} variant="primary" />
          </PaneHeader>
          <div className="flex flex-wrap gap-2">
            {summary.map(([p, v]) => (
              <button key={p} type="button" aria-pressed={filter === p} onClick={() => setFilter(filter === p ? "all" : p)} className="rounded-lg focus-visible:shadow-focus focus-visible:outline-none">
                <Badge variant={filter === p ? "brand" : p === t.noMx || p === t.nxdomain || p === t.failed ? "error" : "default"}>
                  {p}: {v.emails.toLocaleString()}
                </Badge>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Select label={t.filter} options={[{ value: "all", label: t.all }, ...summary.map(([p]) => ({ value: p, label: p }))]} value={filter} onChange={setFilter} containerClassName="w-full sm:w-64" />
            <CsvDownload table={domainTable} filename={outName(leads.fileName, "-domains")} c={c} label={t.downloadDomains} />
          </div>
          <Preview headers={domainTable.headers} rows={domainTable.rows} t={t} max={500} />
          <p className="text-xs text-text-tertiary">{t.gatewayNote}</p>
        </Panel>
      )}
    </div>
  );
}
