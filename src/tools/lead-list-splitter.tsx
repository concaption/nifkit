"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Download } from "@/components/icons";
import { Check, Controls, Field, Panel, PaneHeader, Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { ColPick, LeadSource, ProgressBar, useCol, useLeads } from "./_outreach-2/LeadSource";
import { SAMPLE_LEADS } from "./_outreach-2/samples";
import { rng } from "./_outreach-2/text";
import { outName, tableToCsv, type Table } from "./_outreach-2/table";

type Part = { name: string; rows: string[][] };

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "part";

export default function LeadListSplitter({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS);
  const { table } = leads;
  const [mode, setMode] = useState<"parts" | "size" | "column">("parts");
  const [parts, setParts] = useState<number | null>(3);
  const [size, setSize] = useState<number | null>(500);
  const [col, setCol] = useCol(leads, (h) => Math.max(0, h.findIndex((x) => /campaign|mailbox|sender|owner|segment|list|tag/i.test(x))));
  const [names, setNames] = useState("");
  const [order, setOrder] = useState<"block" | "round">("block");
  const [shuffle, setShuffle] = useState(false);
  const [seed, setSeed] = useState(1);
  const [header, setHeader] = useState(true);
  const [labelCol, setLabelCol] = useState(false);
  const [zipping, setZipping] = useState(false);

  const labels = useMemo(() => names.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), [names]);

  const result: Part[] = useMemo(() => {
    let rows = table.rows;
    if (!rows.length) return [];
    if (shuffle) {
      rows = [...rows];
      const r = rng(seed);
      for (let i = rows.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
    }
    const base = baseOf(leads.fileName);
    if (mode === "column") {
      const groups = new Map<string, string[][]>();
      for (const r of rows) {
        const k = (r[col] ?? "").trim() || t.blank;
        const g = groups.get(k);
        if (g) g.push(r);
        else groups.set(k, [r]);
      }
      return [...groups.entries()].map(([k, rs]) => ({ name: k, rows: rs }));
    }
    const n = mode === "parts" ? Math.max(1, Math.min(rows.length, labels.length && mode === "parts" ? labels.length : parts ?? 1)) : Math.max(1, Math.ceil(rows.length / Math.max(1, size ?? 1)));
    const out: Part[] = Array.from({ length: n }, (_, i) => ({ name: labels[i] ?? `${base}-${String(i + 1).padStart(String(n).length, "0")}`, rows: [] }));
    if (mode === "size") {
      const k = Math.max(1, size ?? 1);
      for (let i = 0; i < n; i++) out[i].rows = rows.slice(i * k, i * k + k);
    } else if (order === "round") rows.forEach((r, i) => out[i % n].rows.push(r));
    else {
      const per = Math.floor(rows.length / n);
      const extra = rows.length % n;
      let p = 0;
      for (let i = 0; i < n; i++) {
        const len = per + (i < extra ? 1 : 0);
        out[i].rows = rows.slice(p, p + len);
        p += len;
      }
    }
    return out;
  }, [table, mode, parts, size, col, labels, order, shuffle, seed, leads.fileName, t.blank]);

  const toCsvPart = (p: Part) => {
    const tb: Table = labelCol ? { headers: [...table.headers, "split_group"], rows: p.rows.map((r) => [...r, p.name]) } : { headers: table.headers, rows: p.rows };
    const s = tableToCsv(tb, leads.delim);
    return header ? s : s.slice(s.indexOf("\n") + 1);
  };

  async function zipAll() {
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const p of result) {
        let name = safe(p.name);
        while (used.has(name)) name += "_";
        used.add(name);
        zip.file(`${name}.csv`, toCsvPart(p));
        await new Promise((r) => setTimeout(r, 0));
      }
      download(await zip.generateAsync({ type: "blob" }), outName(leads.fileName, "-split", "zip"));
    } finally {
      setZipping(false);
    }
  }

  const sizes = result.map((p) => p.rows.length);
  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_LEADS} />
      </Panel>
      <Controls>
        <Segmented
          label={t.splitBy}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "parts", label: t.byParts },
            { value: "size", label: t.bySize },
            { value: "column", label: t.byColumn },
          ]}
        />
        {mode === "parts" && <NumberField label={t.parts} value={labels.length || parts} onChange={setParts} min={1} max={1000} disabled={labels.length > 0} className="w-32" />}
        {mode === "size" && <NumberField label={t.size} value={size} onChange={setSize} min={1} max={1_000_000} step={50} className="w-36" />}
        {mode === "column" && table.headers.length > 0 && <ColPick label={t.column} headers={table.headers} value={col} onChange={setCol} />}
        {mode === "parts" && (
          <Segmented
            label={t.order}
            showLabel
            value={order}
            onChange={setOrder}
            options={[
              { value: "block", label: t.block },
              { value: "round", label: t.round },
            ]}
          />
        )}
        <Check label={t.shuffle} v={shuffle} set={setShuffle} />
        {shuffle && (
          <Button size="sm" variant="ghost" onClick={() => setSeed((s) => s + 1)}>
            {t.reshuffle}
          </Button>
        )}
        <Check label={t.header} v={header} set={setHeader} />
        <Check label={t.labelCol} v={labelCol} set={setLabelCol} />
        {mode === "parts" && (
          <Field label={t.names} hint={t.namesHint} className="basis-full">
            <textarea className="code-field min-h-20" rows={3} value={names} onChange={(e) => setNames(e.target.value)} placeholder={t.namesPlaceholder} spellCheck={false} dir="auto" aria-label={t.names} />
          </Field>
        )}
      </Controls>
      {zipping && <ProgressBar value={0.5} label={t.zipping} />}
      <Stats>
        <Stat label={t.rows} value={table.rows.length.toLocaleString()} />
        <Stat label={t.files} value={result.length.toLocaleString()} />
        <Stat label={t.smallest} value={sizes.length ? Math.min(...sizes).toLocaleString() : "0"} />
        <Stat label={t.largest} value={sizes.length ? Math.max(...sizes).toLocaleString() : "0"} />
      </Stats>
      {result.length > 0 && (
        <Panel className="space-y-3">
          <PaneHeader label={fmt(t.filesTitle, { n: result.length })}>
            <Button size="sm" variant="primary" className="gap-1.5" onClick={zipAll} isLoading={zipping}>
              <Download size={15} aria-hidden="true" />
              {c.downloadAll}
            </Button>
          </PaneHeader>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {result.slice(0, 300).map((p, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate text-sm text-text-primary" dir="auto">
                  {safe(p.name)}.csv
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-xs tabular-nums text-text-tertiary">{fmt(t.rowsN, { n: p.rows.length.toLocaleString() })}</span>
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(toCsvPart(p), `${safe(p.name)}.csv`, "text/csv;charset=utf-8")}>
                    <Download size={15} aria-hidden="true" />
                    {c.download}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          {result.length > 300 && <p className="text-xs text-text-tertiary">{fmt(t.moreFiles, { n: (result.length - 300).toLocaleString() })}</p>}
        </Panel>
      )}
    </div>
  );
}

function baseOf(fileName: string) {
  return (fileName || "leads").replace(/\.[^.]+$/, "");
}
