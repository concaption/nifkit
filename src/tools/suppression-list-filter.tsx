"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, FileDrop, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, Preview, ProgressBar, useCol, useJob, useLeads } from "./_outreach-2/LeadSource";
import { canonical, tidy } from "./_outreach-2/email";
import { SAMPLE_LEADS } from "./_outreach-2/samples";
import { domainOf, findCol, mapChunked, outName, type Table } from "./_outreach-2/table";

const SAMPLE_SUPPRESS = `# Existing customers and opt-outs
sarah.connor@cyberdyne-labs.com
@millerlogistics.com
nimbus-analytics.de
https://www.brightpath.io/about`;

type Reason = "email" | "domain" | null;

function parseSuppression(text: string) {
  const emails = new Set<string>();
  const domains = new Set<string>();
  for (const raw of text.split(/[\n,;\t]+/)) {
    const s = raw.trim();
    if (!s || s.startsWith("#")) continue;
    if (s.startsWith("@")) {
      const d = domainOf(s.slice(1));
      if (d) domains.add(d);
      continue;
    }
    const e = tidy(s);
    if (/^[^@\s]+@[^@\s]+$/.test(e)) emails.add(e);
    else {
      const d = domainOf(s);
      if (d) domains.add(d);
    }
  }
  return { emails, domains };
}

export default function SuppressionListFilter({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS);
  const { table } = leads;
  const [emailCol, setEmailCol] = useCol(leads, (h, r) => findCol(h, "email", r));
  const [domCol, setDomCol] = useCol(leads, (h) => {
    const d = findCol(h, "domain");
    return d >= 0 ? d : findCol(h, "website");
  });
  const [supText, setSupText] = useState(SAMPLE_SUPPRESS);
  const [supName, setSupName] = useState("");
  const [matchDomains, setMatchDomains] = useState(true);
  const [subdomains, setSubdomains] = useState(true);
  const [gmail, setGmail] = useState(true);
  const [emailDomainsToo, setEmailDomainsToo] = useState(false);
  const [view, setView] = useState<"kept" | "removed">("kept");

  const sup = useMemo(() => parseSuppression(supText), [supText]);

  const job = useJob<Reason[]>(
    (progress) => {
      const emails = gmail ? new Set([...sup.emails].map(canonical)) : sup.emails;
      const domains = new Set(sup.domains);
      if (emailDomainsToo) for (const e of sup.emails) domains.add(e.slice(e.lastIndexOf("@") + 1));
      const domHit = (d: string) => {
        if (!d) return false;
        if (domains.has(d)) return true;
        if (!subdomains) return false;
        const p = d.split(".");
        for (let i = 1; i < p.length - 1; i++) if (domains.has(p.slice(i).join("."))) return true;
        return false;
      };
      return mapChunked(
        table.rows,
        (r): Reason => {
          const e = emailCol >= 0 ? tidy(r[emailCol] ?? "") : "";
          if (e && emails.has(gmail ? canonical(e) : e)) return "email";
          if (matchDomains) {
            if (e && domHit(e.slice(e.lastIndexOf("@") + 1))) return "domain";
            if (domCol >= 0 && domHit(domainOf(r[domCol] ?? ""))) return "domain";
          }
          return null;
        },
        progress,
      );
    },
    [leads.version, emailCol, domCol, sup, matchDomains, subdomains, gmail, emailDomainsToo],
    [],
  );
  const reasons = job.value.length === table.rows.length ? job.value : [];

  const out = useMemo(() => {
    const kept: Table = { headers: table.headers, rows: [] };
    const removed: Table = { headers: [...table.headers, "suppressed_by"], rows: [] };
    let byEmail = 0;
    let byDomain = 0;
    reasons.forEach((x, i) => {
      if (!x) kept.rows.push(table.rows[i]);
      else {
        if (x === "email") byEmail++;
        else byDomain++;
        removed.rows.push([...table.rows[i], x === "email" ? t.byEmail : t.byDomain]);
      }
    });
    return { kept, removed, byEmail, byDomain };
  }, [reasons, table, t]);

  const shown = view === "kept" ? out.kept : out.removed;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <p className="mb-3 text-sm font-semibold text-text-primary">{t.leadsTitle}</p>
          <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_LEADS} />
        </Panel>
        <Panel className="space-y-3">
          <p className="text-sm font-semibold text-text-primary">{t.supTitle}</p>
          <FileDrop
            accept=".csv,.txt,text/csv,text/plain"
            compact
            c={c}
            hint={t.supHint}
            onFiles={(f) =>
              f[0]?.text().then((s) => {
                setSupName(f[0].name);
                setSupText(s);
              })
            }
          />
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-sm font-medium text-text-primary" htmlFor="o2-sup">
                {supName || t.supPaste}
              </label>
              <Button size="sm" variant="ghost" disabled={!supText} onClick={() => (setSupText(""), setSupName(""))}>
                {c.clear}
              </Button>
            </div>
            <textarea id="o2-sup" className="code-field min-h-32" rows={6} value={supText} onChange={(e) => setSupText(e.target.value)} placeholder={t.supPlaceholder} spellCheck={false} dir="ltr" />
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.supCount, { emails: sup.emails.size.toLocaleString(), domains: sup.domains.size.toLocaleString() })}</p>
          </div>
        </Panel>
      </div>
      <Controls>
        {table.headers.length > 0 && <ColPick label={t.emailCol} headers={table.headers} value={emailCol} onChange={setEmailCol} noneLabel={t.none} />}
        {table.headers.length > 0 && matchDomains && <ColPick label={t.domainCol} headers={table.headers} value={domCol} onChange={setDomCol} noneLabel={t.none} />}
        <Check label={t.matchDomains} v={matchDomains} set={setMatchDomains} />
        <Check label={t.subdomains} v={subdomains} set={setSubdomains} disabled={!matchDomains} />
        <Check label={t.emailDomainsToo} v={emailDomainsToo} set={setEmailDomainsToo} disabled={!matchDomains} />
        <Check label={t.gmail} v={gmail} set={setGmail} />
      </Controls>
      {job.busy && table.rows.length > 5000 && <ProgressBar value={job.progress} label={fmt(t.working, { pct: Math.round(job.progress * 100) })} />}
      <Stats>
        <Stat label={t.total} value={table.rows.length.toLocaleString()} />
        <Stat label={t.kept} value={out.kept.rows.length.toLocaleString()} />
        <Stat label={t.byEmail} value={out.byEmail.toLocaleString()} />
        <Stat label={t.byDomain} value={out.byDomain.toLocaleString()} />
      </Stats>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t.show}
            value={view}
            onChange={setView}
            options={[
              { value: "kept", label: fmt(t.viewKept, { n: out.kept.rows.length.toLocaleString() }) },
              { value: "removed", label: fmt(t.viewRemoved, { n: out.removed.rows.length.toLocaleString() }) },
            ]}
          />
          <CsvDownload table={shown} delim={leads.delim} filename={outName(leads.fileName, view === "kept" ? "-filtered" : "-suppressed")} c={c} variant="primary" />
        </div>
        <Preview headers={shown.headers} rows={shown.rows} t={t} />
      </Panel>
    </div>
  );
}
