"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, MoreOptions, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, Preview, ProgressBar, useCol, useJob, useLeads } from "./_outreach-2/LeadSource";
import { cleanCompany } from "./_outreach-2/company";
import { COMPANY_SUFFIXES } from "./_outreach-2/data";
import { SAMPLE_COMPANIES } from "./_outreach-2/samples";
import { findCol, mapChunked, outName, type Table } from "./_outreach-2/table";

const COUNTRIES = Object.keys(COMPANY_SUFFIXES).filter((k) => k !== "other");

export default function CompanyNameCleaner({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_COMPANIES, "company");
  const { table } = leads;
  const [col, setCol] = useCol(leads, (h) => Math.max(0, findCol(h, "company")));
  const [legal, setLegal] = useState(true);
  const [the, setThe] = useState(true);
  const [tagline, setTagline] = useState(true);
  const [brackets, setBrackets] = useState(true);
  const [caps, setCaps] = useState(true);
  const [domain, setDomain] = useState(true);
  const [aggressive, setAggressive] = useState(false);
  const [country, setCountry] = useState("all");
  const [overwrite, setOverwrite] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);

  const job = useJob<string[]>(
    (progress) => mapChunked(table.rows, (r) => cleanCompany(r[col] ?? "", { legal, the, tagline, brackets, caps, domain, aggressive, country }), progress),
    [leads.version, col, legal, the, tagline, brackets, caps, domain, aggressive, country],
    [],
  );
  const res = job.value.length === table.rows.length ? job.value : [];

  const out = useMemo(() => {
    const headers = overwrite ? table.headers : [...table.headers, "company_casual"];
    const rows = table.rows.map((r, i) => {
      if (!overwrite) return [...r, res[i] ?? ""];
      const x = [...r];
      x[col] = res[i] ?? x[col];
      return x;
    });
    const changed = res.filter((v, i) => v !== (table.rows[i][col] ?? "").trim()).length;
    return { table: { headers, rows } as Table, changed };
  }, [res, table, overwrite, col]);

  const diff: Table = useMemo(() => {
    const rows = table.rows.map((r, i) => [r[col] ?? "", res[i] ?? ""]).filter((x) => !onlyChanged || x[0].trim() !== x[1]);
    return { headers: [t.before, t.after], rows };
  }, [table, res, col, onlyChanged, t]);

  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_COMPANIES} sampleName="companies.csv" />
      </Panel>
      <Controls>
        {table.headers.length > 1 && <ColPick label={t.col} headers={table.headers} value={col} onChange={setCol} />}
        <Select
          label={t.country}
          options={[{ value: "all", label: t.allCountries }, ...COUNTRIES.map((k) => ({ value: k, label: t[`c_${k}`] ?? k.toUpperCase() }))]}
          value={country}
          onChange={setCountry}
          containerClassName="w-full sm:w-56"
        />
        <Check label={t.legal} v={legal} set={setLegal} />
        <Check label={t.aggressive} v={aggressive} set={setAggressive} disabled={!legal} />
        <MoreOptions c={c}>
          <Check label={t.the} v={the} set={setThe} />
          <Check label={t.tagline} v={tagline} set={setTagline} />
          <Check label={t.brackets} v={brackets} set={setBrackets} />
          <Check label={t.caps} v={caps} set={setCaps} />
          <Check label={t.domain} v={domain} set={setDomain} />
          <Check label={t.overwrite} v={overwrite} set={setOverwrite} />
        </MoreOptions>
      </Controls>
      {job.busy && table.rows.length > 5000 && <ProgressBar value={job.progress} label={fmt(t.working, { pct: Math.round(job.progress * 100) })} />}
      <Stats>
        <Stat label={t.rows} value={table.rows.length.toLocaleString()} />
        <Stat label={t.changed} value={out.changed.toLocaleString()} />
      </Stats>
      <Panel className="space-y-3">
        <PaneHeader label={t.result}>
          <Check label={t.onlyChanged} v={onlyChanged} set={setOnlyChanged} />
          <CopyButton text={res.join("\n")} c={c} />
          <CsvDownload table={out.table} delim={leads.delim} filename={outName(leads.fileName, "-companies")} c={c} variant="primary" />
        </PaneHeader>
        <Preview headers={diff.headers} rows={diff.rows} t={t} max={200} />
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </Panel>
    </div>
  );
}
