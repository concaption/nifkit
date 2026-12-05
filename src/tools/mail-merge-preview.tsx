"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { ChevronLeft, ChevronRight, Shuffle } from "@/components/icons";
import { Check, Controls, CopyButton, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, ProgressBar, useLeads } from "./_outreach-2/LeadSource";
import { SAMPLE_EMAIL, SAMPLE_LEADS } from "./_outreach-2/samples";
import { mapChunked, outName, type Table } from "./_outreach-2/table";
import { findVars, renderVars, rng, safeSpin, varKey } from "./_outreach-2/text";

const ALIASES: Record<string, string[]> = {
  firstname: ["first", "fname", "givenname"],
  lastname: ["last", "lname", "surname"],
  company: ["companyname", "organization", "account"],
  companyname: ["company", "organization"],
  title: ["jobtitle", "position"],
  jobtitle: ["title", "position"],
  email: ["emailaddress", "workemail"],
};

function render(subject: string, body: string, row: string[], cols: Map<string, number>, seed: number, spin: boolean) {
  const missing = new Set<string>();
  const get = (k: string) => {
    const i = cols.get(k);
    return i === undefined ? undefined : row[i];
  };
  const r = rng(seed);
  // Variables first, so a spin option can contain a variable and fallbacks stay intact.
  let s = renderVars(subject, get, missing);
  let b = renderVars(body, get, missing);
  if (spin) {
    s = safeSpin(s, r);
    b = safeSpin(b, r);
  }
  return { subject: s, body: b, missing: [...missing] };
}

export default function MailMergePreview({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS);
  const { table } = leads;
  const [subject, setSubject] = useState("{quick question|an idea} for {{company}}");
  const [body, setBody] = useState(SAMPLE_EMAIL);
  const [manual, setManual] = useState<Record<string, number>>({});
  const [row, setRow] = useState(0);
  const [onlyBad, setOnlyBad] = useState(false);
  const [spin, setSpin] = useState(true);
  const [seed, setSeed] = useState(1);
  const [skipBad, setSkipBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exported, setExported] = useState<Table | null>(null);

  const vars = useMemo(() => findVars(`${subject}\n${body}`), [subject, body]);

  const cols = useMemo(() => {
    const keys = table.headers.map(varKey);
    const m = new Map<string, number>();
    for (const v of vars) {
      if (manual[v.key] !== undefined && manual[v.key] < table.headers.length) {
        if (manual[v.key] >= 0) m.set(v.key, manual[v.key]);
        continue;
      }
      let i = keys.indexOf(v.key);
      if (i < 0) for (const a of ALIASES[v.key] ?? []) if ((i = keys.indexOf(a)) >= 0) break;
      if (i >= 0) m.set(v.key, i);
    }
    return m;
  }, [vars, table.headers, manual]);

  // Per-variable report and the rows that would render with a hole in them.
  const report = useMemo(() => {
    const bad: number[] = [];
    const per = vars.map((v) => ({ ...v, col: cols.get(v.key), empty: 0 }));
    table.rows.forEach((r, i) => {
      let rowBad = false;
      for (const p of per) {
        const val = p.col === undefined ? "" : (r[p.col] ?? "").trim();
        if (!val) {
          p.empty++;
          if (p.fallback === null) rowBad = true;
        }
      }
      if (rowBad) bad.push(i);
    });
    return { per, bad, badSet: new Set(bad) };
  }, [vars, cols, table.rows]);

  const indexList = onlyBad ? report.bad : null;
  const count = indexList ? indexList.length : table.rows.length;
  const pos = Math.min(row, Math.max(0, count - 1));
  const rowIndex = indexList ? indexList[pos] ?? -1 : pos;
  const current = rowIndex >= 0 && table.rows[rowIndex] ? render(subject, body, table.rows[rowIndex], cols, seed * 100003 + rowIndex, spin) : null;

  async function exportAll() {
    setBusy(true);
    setExported(null);
    const rendered = await mapChunked(table.rows, (r, i) => render(subject, body, r, cols, seed * 100003 + i, spin), setProgress);
    const rows: string[][] = [];
    rendered.forEach((x, i) => {
      if (skipBad && x.missing.length) return;
      rows.push([...table.rows[i], x.subject, x.body, x.missing.join("; ")]);
    });
    setExported({ headers: [...table.headers, "merged_subject", "merged_body", "missing_variables"], rows });
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <Panel>
        <p className="mb-3 text-sm font-semibold text-text-primary">{t.leadsTitle}</p>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_LEADS} />
      </Panel>
      <Panel className="space-y-3">
        <p className="text-sm font-semibold text-text-primary">{t.templateTitle}</p>
        <Input label={t.subject} value={subject} onChange={(e) => (setSubject(e.target.value), setExported(null))} dir="auto" />
        <div>
          <label className="label" htmlFor="o2-tpl">
            {t.body}
          </label>
          <textarea id="o2-tpl" className="code-field min-h-56" value={body} onChange={(e) => (setBody(e.target.value), setExported(null))} spellCheck={false} dir="auto" />
          <p className="mt-1 text-xs text-text-tertiary">{t.syntax}</p>
        </div>
      </Panel>
      <Stats>
        <Stat label={t.rows} value={table.rows.length.toLocaleString()} />
        <Stat label={t.variables} value={vars.length} />
        <Stat label={t.unmatched} value={vars.filter((v) => !cols.has(v.key)).length} />
        <Stat label={t.badRows} value={report.bad.length.toLocaleString()} hint={t.badRowsHint} />
      </Stats>
      {vars.length > 0 && (
        <Panel className="space-y-2">
          <p className="text-sm font-semibold text-text-primary">{t.report}</p>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {report.per.map((v) => (
              <li key={v.key} className="flex flex-wrap items-end justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <span className="font-mono text-[13px] text-text-primary" dir="ltr">{`{{${v.name}${v.fallback !== null ? `|${v.fallback}` : ""}}}`}</span>
                  <p className="text-xs text-text-tertiary">
                    {v.col === undefined
                      ? t.notFound
                      : v.empty
                        ? fmt(v.fallback !== null ? t.emptyFallback : t.emptyMissing, { n: v.empty.toLocaleString(), fb: v.fallback ?? "" })
                        : t.allFilled}
                  </p>
                </div>
                <div className="flex items-end gap-2">
                  {v.col === undefined ? <Badge variant="error">{t.noColumn}</Badge> : v.empty && v.fallback === null ? <Badge variant="warning">{fmt(t.nEmpty, { n: v.empty })}</Badge> : <Badge variant="success">{t.ok}</Badge>}
                  {table.headers.length > 0 && <ColPick label={t.column} headers={table.headers} value={v.col ?? -1} onChange={(i) => setManual((m) => ({ ...m, [v.key]: i }))} noneLabel={t.none} />}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-end gap-2">
            <IconButton variant="secondary" label={t.prev} onClick={() => setRow(Math.max(0, pos - 1))} disabled={pos <= 0}>
              <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
            </IconButton>
            <NumberField label={fmt(t.rowOf, { n: count.toLocaleString() })} value={count ? pos + 1 : null} onChange={(v) => setRow(Math.max(0, (v ?? 1) - 1))} min={1} max={Math.max(1, count)} className="w-36" />
            <IconButton variant="secondary" label={t.next} onClick={() => setRow(Math.min(count - 1, pos + 1))} disabled={pos >= count - 1}>
              <ChevronRight size={18} aria-hidden="true" className="rtl:rotate-180" />
            </IconButton>
          </div>
          <div className="flex flex-wrap items-center gap-x-4">
            <Check label={t.onlyBad} v={onlyBad} set={(v) => (setOnlyBad(v), setRow(0))} />
            <Check label={t.spin} v={spin} set={setSpin} />
            {spin && (
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setSeed((s) => s + 1)}>
                <Shuffle size={15} aria-hidden="true" />
                {t.reshuffle}
              </Button>
            )}
          </div>
        </div>
        {current ? (
          <div className="space-y-2 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-text-tertiary">{fmt(t.previewRow, { n: rowIndex + 1 })}</p>
              <span className="flex items-center gap-2">
                {current.missing.length > 0 && <Badge variant="warning">{fmt(t.missingHere, { vars: current.missing.join(", ") })}</Badge>}
                <CopyButton text={`${current.subject}\n\n${current.body}`} c={c} />
              </span>
            </div>
            <p className="break-words text-[15px] font-semibold text-text-primary" dir="auto">
              {current.subject}
            </p>
            <div className="whitespace-pre-wrap break-words text-sm leading-6 text-text-primary" dir="auto">
              {current.body}
            </div>
          </div>
        ) : (
          <p className="text-sm text-text-tertiary">{onlyBad ? t.noBad : t.noRows}</p>
        )}
      </Panel>
      <Controls>
        <Check label={t.skipBad} v={skipBad} set={(v) => (setSkipBad(v), setExported(null))} />
        <Button onClick={exportAll} isLoading={busy} disabled={!table.rows.length}>
          {t.build}
        </Button>
        {exported && <CsvDownload table={exported} filename={outName(leads.fileName, "-merged")} c={c} variant="primary" label={fmt(t.downloadN, { n: exported.rows.length.toLocaleString() })} />}
      </Controls>
      {busy && <ProgressBar value={progress} label={fmt(t.working, { pct: Math.round(progress * 100) })} />}
    </div>
  );
}
