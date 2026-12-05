"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LeadSource, Preview, ProgressBar, useLeads } from "./_outreach-2/LeadSource";
import { splitFull } from "./_outreach-2/names";
import { SAMPLE_LEADS } from "./_outreach-2/samples";
import { domainOf, findCol, mapChunked, outName, tableToCsvAsync, type Table } from "./_outreach-2/table";

type Kind = "email" | "first" | "last" | "full" | "company" | "title" | "phone" | "website" | "domain" | "linkedin" | "city" | "state" | "country" | "industry" | "timezone" | "location" | "icebreaker" | "companyLinkedin" | "employees" | "status";
type Col = { name: string; kind?: Kind };

const K: Record<Kind, string[]> = {
  email: ["email", "emailaddress", "workemail", "businessemail", "mail", "contactemail", "email1"],
  first: ["firstname", "first", "fname", "givenname"],
  last: ["lastname", "last", "lname", "surname", "familyname"],
  full: ["fullname", "name", "contactname"],
  company: ["company", "companyname", "organization", "organisation", "account", "accountname", "employer"],
  title: ["title", "jobtitle", "position", "role"],
  phone: ["phone", "phonenumber", "mobile", "mobilephone", "directphone", "workphone", "companyphone", "tel"],
  website: ["website", "companywebsite", "url", "companyurl", "site", "web"],
  domain: ["domain", "companydomain", "emaildomain"],
  linkedin: ["linkedin", "linkedinurl", "personlinkedinurl", "linkedinprofile", "linkedinprofileurl", "profileurl"],
  city: ["city", "town"],
  state: ["state", "region", "province", "county"],
  country: ["country", "countrycode"],
  industry: ["industry", "sector", "vertical"],
  timezone: ["timezone", "tz", "time zone"],
  location: ["location", "address", "personlocation"],
  icebreaker: ["icebreaker", "personalization", "personalisation", "opener", "firstline", "intro", "customline"],
  companyLinkedin: ["companylinkedinurl", "companylinkedin"],
  employees: ["employees", "numberofemployees", "companysize", "headcount", "employeecount"],
  status: ["emailstatus", "status", "verificationstatus"],
};

const c = (name: string, kind?: Kind): Col => ({ name, kind });
const TEMPLATES: Record<string, Col[]> = {
  foxreach: [c("email", "email"), c("first_name", "first"), c("last_name", "last"), c("company", "company"), c("title", "title"), c("phone", "phone"), c("website", "website"), c("linkedin_url", "linkedin"), c("city", "city"), c("state", "state"), c("country", "country"), c("industry", "industry"), c("timezone", "timezone")],
  instantly: [c("email", "email"), c("first_name", "first"), c("last_name", "last"), c("company_name", "company"), c("personalization", "icebreaker"), c("phone", "phone"), c("website", "website"), c("job_title", "title"), c("linkedin_url", "linkedin"), c("location", "location")],
  smartlead: [c("email", "email"), c("first_name", "first"), c("last_name", "last"), c("company_name", "company"), c("phone_number", "phone"), c("website", "website"), c("location", "location"), c("linkedin_profile", "linkedin"), c("company_url", "domain")],
  lemlist: [c("email", "email"), c("firstName", "first"), c("lastName", "last"), c("companyName", "company"), c("companyDomain", "domain"), c("jobTitle", "title"), c("icebreaker", "icebreaker"), c("phone", "phone"), c("linkedinUrl", "linkedin")],
  apollo: [c("First Name", "first"), c("Last Name", "last"), c("Title", "title"), c("Company", "company"), c("Email", "email"), c("Email Status", "status"), c("Person Linkedin Url", "linkedin"), c("Website", "website"), c("Company Linkedin Url", "companyLinkedin"), c("# Employees", "employees"), c("Industry", "industry"), c("City", "city"), c("State", "state"), c("Country", "country"), c("Mobile Phone", "phone")],
};
const TEMPLATE_NAMES: Record<string, string> = { foxreach: "FoxReach", instantly: "Instantly", smartlead: "Smartlead", lemlist: "lemlist", apollo: "Apollo (export format)" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const STORE = "nifkit:lead-csv-mapper:custom";
type Saved = { cols: string[]; map: Record<string, string> };
function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function kindOfName(name: string): Kind | undefined {
  const n = norm(name);
  for (const [k, list] of Object.entries(K) as [Kind, string[]][]) if (list.includes(n)) return k;
  return undefined;
}

/** Best source for a target column. Returns a source key: "3", "3:first", "3:last", "3:domain" or "". */
function guess(col: Col, headers: string[], rows: string[][]): string {
  const hn = headers.map(norm);
  const exact = hn.indexOf(norm(col.name));
  if (exact >= 0) return String(exact);
  const kind = col.kind ?? kindOfName(col.name);
  if (!kind) return "";
  for (const a of K[kind]) {
    const i = hn.indexOf(a);
    if (i >= 0) return String(i);
  }
  if (kind === "email") {
    const i = findCol(headers, "email", rows);
    if (i >= 0) return String(i);
  }
  const full = findCol(headers, "full");
  if ((kind === "first" || kind === "last") && full >= 0) return `${full}:${kind}`;
  if (kind === "domain") {
    const w = findCol(headers, "website");
    if (w >= 0) return `${w}:domain`;
    const e = findCol(headers, "email", rows);
    if (e >= 0) return `${e}:domain`;
  }
  if (kind === "website") {
    const d = findCol(headers, "domain");
    if (d >= 0) return String(d);
  }
  return "";
}

function valueOf(src: string, r: string[]): string {
  if (!src) return "";
  const [i, mod] = src.split(":");
  const v = r[Number(i)] ?? "";
  if (mod === "first") return splitFull(v).first;
  if (mod === "last") return splitFull(v).last;
  if (mod === "domain") return domainOf(v);
  return v;
}

export default function LeadCsvMapper({ t, c: cm }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS);
  const { table } = leads;
  const [tpl, setTpl] = useState("foxreach");
  const [customCols, setCustomCols] = useState("email\nfirst_name\nlast_name\ncompany\ncustom_line");
  const [map, setMap] = useState<Record<string, string>>({});
  const [keepExtra, setKeepExtra] = useState(false);
  const [trim, setTrim] = useState(true);
  const [lowerEmail, setLowerEmail] = useState(true);
  const [needEmail, setNeedEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [csv, setCsv] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);

  useEffect(() => {
    const s = loadSaved();
    if (s?.cols?.length) setCustomCols(s.cols.join("\n"));
  }, []);

  const cols: Col[] = useMemo(() => (tpl === "custom" ? customCols.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((n) => c(n)) : TEMPLATES[tpl]), [tpl, customCols]);

  // Re-guess the mapping when the template or file changes; custom mappings come back from storage by header name.
  useEffect(() => {
    const saved = tpl === "custom" ? loadSaved() : null;
    const next: Record<string, string> = {};
    for (const col of cols) {
      const byName = saved?.map?.[col.name];
      const idx = byName ? table.headers.indexOf(byName.split(":")[0]) : -1;
      next[col.name] = idx >= 0 ? (byName!.includes(":") ? `${idx}:${byName!.split(":")[1]}` : String(idx)) : guess(col, table.headers, table.rows);
    }
    setMap(next);
    setCsv(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tpl, leads.version, cols.map((x) => x.name).join("\n")]);

  function setOne(name: string, v: string) {
    const next = { ...map, [name]: v };
    setMap(next);
    setCsv(null);
    if (tpl === "custom") {
      try {
        const byName: Record<string, string> = {};
        for (const [k, src] of Object.entries(next)) {
          if (!src) continue;
          const [i, mod] = src.split(":");
          byName[k] = table.headers[Number(i)] + (mod ? `:${mod}` : "");
        }
        localStorage.setItem(STORE, JSON.stringify({ cols: cols.map((x) => x.name), map: { ...(loadSaved()?.map ?? {}), ...byName } } satisfies Saved));
        setSavedNote(true);
      } catch {
        setSavedNote(false);
      }
    }
  }

  function saveCols(v: string) {
    setCustomCols(v);
    try {
      localStorage.setItem(STORE, JSON.stringify({ cols: v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), map: loadSaved()?.map ?? {} } satisfies Saved));
    } catch {}
  }

  const used = new Set(Object.values(map).filter(Boolean).map((s) => s.split(":")[0]));
  const extra = table.headers.map((h, i) => [h, i] as const).filter(([, i]) => !used.has(String(i)));
  const emailTarget = cols.find((x) => (x.kind ?? kindOfName(x.name)) === "email")?.name;

  const sourceOptions = useMemo(() => {
    const opts = [{ value: "", label: t.leaveEmpty }, ...table.headers.map((h, i) => ({ value: String(i), label: h }))];
    const full = findCol(table.headers, "full");
    if (full >= 0) opts.push({ value: `${full}:first`, label: fmt(t.splitFirst, { col: table.headers[full] }) }, { value: `${full}:last`, label: fmt(t.splitLast, { col: table.headers[full] }) });
    table.headers.forEach((h, i) => {
      const k = kindOfName(h);
      if (k === "website" || k === "email" || k === "domain") opts.push({ value: `${i}:domain`, label: fmt(t.domainFrom, { col: h }) });
    });
    return opts;
  }, [table.headers, t]);

  const build = (rows: string[][]) => {
    const headers = [...cols.map((x) => x.name), ...(keepExtra ? extra.map(([h]) => h) : [])];
    const out: string[][] = [];
    for (const r of rows) {
      const row = cols.map((col) => {
        let v = valueOf(map[col.name] ?? "", r);
        if (trim) v = v.trim();
        if (lowerEmail && col.name === emailTarget) v = v.toLowerCase();
        return v;
      });
      if (keepExtra) for (const [, i] of extra) row.push(trim ? (r[i] ?? "").trim() : r[i] ?? "");
      if (needEmail && emailTarget && !row[cols.findIndex((x) => x.name === emailTarget)]) continue;
      out.push(row);
    }
    return { headers, rows: out } as Table;
  };
  const preview = useMemo(() => build(table.rows.slice(0, 50)), [table, map, cols, keepExtra, trim, lowerEmail, needEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  async function exportCsv() {
    setBusy(true);
    const chunks = await mapChunked(
      Array.from({ length: Math.ceil(table.rows.length / 2000) }, (_, i) => i),
      (i) => build(table.rows.slice(i * 2000, i * 2000 + 2000)).rows,
      setProgress,
      1,
    );
    const out: Table = { headers: preview.headers, rows: chunks.flat() };
    setCsv(await tableToCsvAsync(out, ","));
    setBusy(false);
  }

  useEffect(() => setCsv(null), [keepExtra, trim, lowerEmail, needEmail]);

  const mapped = cols.filter((x) => map[x.name]).length;
  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={cm} sample={SAMPLE_LEADS} />
      </Panel>
      <Controls>
        <Select
          label={t.template}
          options={[...Object.keys(TEMPLATES).map((k) => ({ value: k, label: TEMPLATE_NAMES[k] })), { value: "custom", label: t.custom }]}
          value={tpl}
          onChange={setTpl}
          containerClassName="w-full sm:w-64"
        />
        <Check label={t.keepExtra} v={keepExtra} set={setKeepExtra} />
        <Check label={t.trim} v={trim} set={setTrim} />
        <Check label={t.lowerEmail} v={lowerEmail} set={setLowerEmail} />
        <Check label={t.needEmail} v={needEmail} set={setNeedEmail} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel className="space-y-3">
          {tpl === "custom" && (
            <div>
              <label className="label" htmlFor="o2-cols">
                {t.customCols}
              </label>
              <textarea id="o2-cols" className="code-field min-h-28" value={customCols} onChange={(e) => saveCols(e.target.value)} spellCheck={false} dir="auto" />
              <p className="mt-1 text-xs text-text-tertiary">{savedNote ? t.saved : t.customHint}</p>
            </div>
          )}
          <p className="text-sm font-medium text-text-primary">{fmt(t.mapped, { n: mapped, total: cols.length })}</p>
          <div className="space-y-2">
            {cols.map((col) => (
              <div key={col.name} className="grid grid-cols-1 items-center gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
                <span className="truncate font-mono text-[13px] text-text-primary" dir="ltr" title={col.name}>
                  {col.name}
                </span>
                <Select size="sm" options={sourceOptions} value={map[col.name] ?? ""} onChange={(v) => setOne(col.name, v)} aria-label={col.name} searchable />
              </div>
            ))}
          </div>
          {extra.length > 0 && <p className="text-xs text-text-tertiary">{fmt(keepExtra ? t.extraKept : t.extraDropped, { cols: extra.map(([h]) => h).join(", ") })}</p>}
        </Panel>
        <Panel className="min-w-0 space-y-3">
          <PaneHeader label={t.preview}>
            {csv ? (
              <DownloadButton data={csv} filename={outName(leads.fileName, `-${tpl}`)} type="text/csv;charset=utf-8" c={cm} variant="primary" />
            ) : (
              <Button size="sm" onClick={exportCsv} isLoading={busy} disabled={!table.rows.length}>
                {t.export}
              </Button>
            )}
          </PaneHeader>
          <Preview headers={preview.headers} rows={preview.rows} t={t} max={20} />
          <Stats className="lg:grid-cols-3">
            <Stat label={t.rowsIn} value={table.rows.length.toLocaleString()} />
            <Stat label={t.colsOut} value={preview.headers.length} />
          </Stats>
          {busy && <ProgressBar value={progress} label={fmt(t.working, { pct: Math.round(progress * 100) })} />}
        </Panel>
      </div>
    </div>
  );
}

