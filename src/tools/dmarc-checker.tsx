"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, txtRecords, validDomain } from "./_network/doh";
import { parseTags } from "./_network/dkim";

type Finding = { sev: "error" | "warning" | "info" | "ok"; text: string };
type Res = { domain: string; queried: string; record: string | null; inherited: boolean; multiple: boolean; authz: Record<string, boolean> };
const SAMPLE = "v=DMARC1; p=quarantine; pct=50; rua=mailto:dmarc@example.com,mailto:reports@vendor.net; adkim=s; aspf=r; fo=1";

function analyze(record: string, t: Record<string, string>, domain: string, authz: Record<string, boolean>) {
  const tags = parseTags(record);
  const get = (k: string) => tags.find(([x]) => x.toLowerCase() === k)?.[1];
  const f: Finding[] = [];
  if (tags[0]?.[0] !== "v" || tags[0]?.[1] !== "DMARC1") f.push({ sev: "error", text: t.f_version });
  const p = get("p");
  if (!p) f.push({ sev: "error", text: t.f_noPolicy });
  else if (!["none", "quarantine", "reject"].includes(p)) f.push({ sev: "error", text: fmt(t.f_badValue, { k: "p", v: p }) });
  else if (p === "none") f.push({ sev: "warning", text: t.f_none });
  else f.push({ sev: "ok", text: fmt(t.f_enforced, { p }) });
  const sp = get("sp");
  if (sp && !["none", "quarantine", "reject"].includes(sp)) f.push({ sev: "error", text: fmt(t.f_badValue, { k: "sp", v: sp }) });
  if (sp === "none" && p && p !== "none") f.push({ sev: "warning", text: t.f_spNone });
  const pct = get("pct");
  if (pct !== undefined) {
    const n = Number(pct);
    if (!/^\d+$/.test(pct) || n > 100) f.push({ sev: "error", text: fmt(t.f_badValue, { k: "pct", v: pct }) });
    else if (n < 100 && p !== "none") f.push({ sev: "warning", text: fmt(t.f_pct, { n }) });
  }
  for (const k of ["adkim", "aspf"]) {
    const v = get(k);
    if (v && !["r", "s"].includes(v)) f.push({ sev: "error", text: fmt(t.f_badValue, { k, v }) });
  }
  const rua = get("rua");
  if (!rua) f.push({ sev: "warning", text: t.f_noRua });
  for (const k of ["rua", "ruf"]) {
    const v = get(k);
    if (!v) continue;
    for (const u of v.split(",")) {
      const m = /^mailto:([^@!]+)@([^!]+)(!\d+[kmgt]?)?$/i.exec(u.trim());
      if (!m) {
        f.push({ sev: "error", text: fmt(t.f_badUri, { k, v: u }) });
        continue;
      }
      const target = m[2].toLowerCase();
      if (domain && target !== domain && !target.endsWith("." + domain) && !domain.endsWith("." + target)) {
        if (authz[target] === false) f.push({ sev: "error", text: fmt(t.f_noAuthz, { d: target, rec: `${domain}._report._dmarc.${target}` }) });
        else if (authz[target]) f.push({ sev: "ok", text: fmt(t.f_authz, { d: target }) });
        else f.push({ sev: "info", text: fmt(t.f_external, { d: target }) });
      }
    }
  }
  const fo = get("fo");
  if (fo && !/^[01ds](:[01ds])*$/.test(fo)) f.push({ sev: "error", text: fmt(t.f_badValue, { k: "fo", v: fo }) });
  const ri = get("ri");
  if (ri && !/^\d+$/.test(ri)) f.push({ sev: "error", text: fmt(t.f_badValue, { k: "ri", v: ri }) });
  for (const [k] of tags) if (!["v", "p", "sp", "np", "pct", "rua", "ruf", "adkim", "aspf", "fo", "rf", "ri", "t", "psd"].includes(k.toLowerCase())) f.push({ sev: "warning", text: fmt(t.f_unknownTag, { k }) });
  return { tags, f, p: p ?? "", sp: sp ?? p ?? "", pct: pct ?? "100", adkim: get("adkim") ?? "r", aspf: get("aspf") ?? "r" };
}

export default function DmarcChecker({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"domain" | "record">("domain");
  const [domain, setDomain] = useState("");
  const [record, setRecord] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    const d = cleanDomain(domain);
    if (!validDomain(d)) return setErr(t.invalidDomain);
    setErr(null);
    setBusy(true);
    try {
      let queried = d;
      let r = await txtRecords(`_dmarc.${d}`);
      let recs = r.texts.filter((x) => /^v=DMARC1/i.test(x));
      let inherited = false;
      const labels = d.split(".");
      if (!recs.length && labels.length > 2) {
        // Fall back to the organizational domain (approximation: last two labels, or three for ccSLDs like co.uk).
        const org = /^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(labels.slice(-2).join(".")) ? labels.slice(-3).join(".") : labels.slice(-2).join(".");
        if (org !== d) {
          r = await txtRecords(`_dmarc.${org}`);
          recs = r.texts.filter((x) => /^v=DMARC1/i.test(x));
          if (recs.length) {
            inherited = true;
            queried = org;
          }
        }
      }
      const authz: Record<string, boolean> = {};
      if (recs[0]) {
        const targets = new Set<string>();
        for (const [k, v] of parseTags(recs[0])) if (k === "rua" || k === "ruf") for (const u of v.split(",")) {
          const m = /@([^!]+)/.exec(u);
          if (m) targets.add(m[1].toLowerCase());
        }
        await Promise.all(
          [...targets]
            .filter((x) => x !== queried && !x.endsWith("." + queried) && !queried.endsWith("." + x))
            .map(async (x) => {
              const a = await txtRecords(`${queried}._report._dmarc.${x}`).catch(() => null);
              authz[x] = !!a?.texts.some((s) => /^v=DMARC1/i.test(s));
            }),
        );
      }
      setRes({ domain: d, queried, record: recs[0] ?? null, inherited, multiple: recs.length > 1, authz });
    } catch (e) {
      setErr(fmt(t.failed, { m: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const rec = mode === "domain" ? res?.record ?? null : record.trim().replace(/^"|"$/g, "") || null;
  const a = useMemo(() => (rec ? analyze(rec, t, mode === "domain" ? res?.queried ?? "" : "", mode === "domain" ? res?.authz ?? {} : {}) : null), [rec, t, mode, res]);
  return (
    <div className="space-y-4">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "domain", label: t.byDomain },
          { value: "record", label: t.byRecord },
        ]}
      />
      {mode === "domain" ? (
        <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domain} service={t.viaDmarc} />
      ) : (
        <Panel className="space-y-2">
          <label className="label" htmlFor="dmarc-record">
            {t.recordLabel}
          </label>
          <textarea id="dmarc-record" className="code-field min-h-24" value={record} onChange={(e) => setRecord(e.target.value)} spellCheck={false} dir="ltr" placeholder="v=DMARC1; p=reject; rua=mailto:..." />
          <button type="button" className="text-sm font-medium text-brand-primary hover:underline" onClick={() => setRecord(SAMPLE)}>
            {t.sample}
          </button>
        </Panel>
      )}
      <ErrorText msg={err} />
      {mode === "domain" && res && !res.record && <Panel className="text-sm text-semantic-error">{fmt(t.noRecord, { d: res.domain })}</Panel>}
      {mode === "domain" && res?.multiple && <Panel className="text-sm text-semantic-error">{t.multiple}</Panel>}
      {mode === "domain" && res?.inherited && <Panel className="text-sm text-text-secondary">{fmt(t.inherited, { d: res.domain, org: res.queried })}</Panel>}
      {rec && a && (
        <div className="space-y-4" aria-live="polite">
          <Panel className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{mode === "domain" && res ? `_dmarc.${res.queried}` : t.record}</h3>
              <CopyButton text={rec} c={c} />
            </div>
            <p dir="ltr" className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
              {rec}
            </p>
          </Panel>
          <Stats>
            <Stat label={t.policy} value={a.p ? t[`p_${a.p}`] ?? a.p : "-"} />
            <Stat label={t.subPolicy} value={a.sp ? t[`p_${a.sp}`] ?? a.sp : "-"} />
            <Stat label={t.percent} value={`${a.pct}%`} />
            <Stat label={t.alignment} value={`DKIM ${a.adkim === "s" ? t.strict : t.relaxed}, SPF ${a.aspf === "s" ? t.strict : t.relaxed}`} />
          </Stats>
          <Panel className="space-y-1.5">
            {a.f.map((x, i) => (
              <p key={i} className={x.sev === "error" ? "text-sm text-semantic-error" : x.sev === "warning" ? "text-sm text-semantic-warning" : x.sev === "ok" ? "text-sm text-semantic-success" : "text-sm text-text-secondary"}>
                {x.text}
              </p>
            ))}
          </Panel>
          <Panel>
            <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.tags}</h3>
            <dl className="divide-y divide-border text-sm">
              {a.tags.map(([k, v], i) => (
                <div key={i} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 py-1.5">
                  <dt>
                    <Badge className="font-mono">{k}</Badge>
                  </dt>
                  <dd className="min-w-0">
                    <p className="text-xs text-text-tertiary">{t[`tag_${k.toLowerCase()}`] ?? t.tag_unknown}</p>
                    <p dir="ltr" className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
                      {v}
                    </p>
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      )}
    </div>
  );
}
