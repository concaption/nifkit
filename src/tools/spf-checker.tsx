"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, validDomain } from "./_network/doh";
import { checkSpf, parseSpf, type SpfNode, type Term } from "./_network/spf";

const QUAL: Record<string, "success" | "error" | "warning" | "default"> = { "+": "success", "-": "error", "~": "warning", "?": "default" };
const SAMPLE = "v=spf1 ip4:192.0.2.0/24 include:_spf.google.com include:sendgrid.net mx ~all";

function explain(term: Term, t: Record<string, string>) {
  const q = t[`q${term.qualifier === "+" ? "pass" : term.qualifier === "-" ? "fail" : term.qualifier === "~" ? "soft" : "neutral"}`];
  const key = `m_${term.kind}`;
  return fmt(t[key] ?? t.m_unknown, { v: term.value || "", q });
}

function TermList({ node, t, depth }: { node: SpfNode; t: Record<string, string>; depth: number }) {
  return (
    <ul className={depth ? "ms-4 border-s border-border ps-3" : ""}>
      {node.terms.map((term, i) => (
        <li key={i} className="space-y-1 py-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <code dir="ltr" className="rounded bg-surface-section px-1.5 py-0.5 font-mono text-[13px] text-text-primary">
              {term.raw}
            </code>
            {term.kind !== "exp" && term.kind !== "redirect" && <Badge variant={QUAL[term.qualifier]}>{t[`r${term.qualifier === "+" ? "pass" : term.qualifier === "-" ? "fail" : term.qualifier === "~" ? "soft" : "neutral"}`]}</Badge>}
            {term.lookups > 0 && <Badge variant="info">{fmt(t.lookupN, { n: term.lookups + (term.child?.lookups ?? 0) })}</Badge>}
          </div>
          <p className="text-sm text-text-secondary">{explain(term, t)}</p>
          {term.error && <p className="text-sm text-semantic-error">{t[`e_${term.error}`]}</p>}
          {term.child && (
            <div className="mt-1">
              {term.child.errors.map((e) => (
                <p key={e} className="text-sm text-semantic-error">
                  {fmt(t[`e_${e}`], { d: term.child!.domain })}
                </p>
              ))}
              {term.child.record && (
                <p dir="ltr" className="ms-4 font-mono text-xs text-text-tertiary [overflow-wrap:anywhere]">
                  {term.child.record}
                </p>
              )}
              <TermList node={term.child} t={t} depth={depth + 1} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function SpfChecker({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"domain" | "record">("domain");
  const [domain, setDomain] = useState("");
  const [record, setRecord] = useState(SAMPLE);
  const [busy, setBusy] = useState(false);
  const [node, setNode] = useState<SpfNode | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const offline = useMemo<SpfNode | null>(() => {
    if (mode !== "record" || !record.trim()) return null;
    const p = parseSpf(record.trim());
    return { domain: "", record: record.trim(), terms: p.terms, errors: p.errors, lookups: p.terms.reduce((s, x) => s + x.lookups, 0), voids: 0 };
  }, [mode, record]);
  const run = async () => {
    const d = cleanDomain(domain);
    if (!validDomain(d)) return setErr(t.invalidDomain);
    setErr(null);
    setBusy(true);
    try {
      setNode(await checkSpf(d));
    } catch (e) {
      setErr(fmt(t.failed, { m: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const n = mode === "domain" ? node : offline;
  const findings: { sev: "error" | "warning" | "info"; text: ReactNode }[] = [];
  if (n) {
    for (const e of n.errors) findings.push({ sev: e === "redirectIgnored" ? "warning" : "error", text: fmt(t[`e_${e}`], { d: n.domain }) });
    if (n.record) {
      if (n.lookups > 10) findings.push({ sev: "error", text: fmt(t.tooMany, { n: n.lookups }) });
      else if (n.lookups >= 8) findings.push({ sev: "warning", text: fmt(t.nearLimit, { n: n.lookups }) });
      if (n.voids > 2) findings.push({ sev: "error", text: fmt(t.voids, { n: n.voids }) });
      const all = n.terms.find((x) => x.kind === "all");
      const redirect = n.terms.find((x) => x.kind === "redirect");
      if (!all && !redirect) findings.push({ sev: "warning", text: t.noAll });
      if (all?.qualifier === "+") findings.push({ sev: "error", text: t.plusAll });
      if (all?.qualifier === "?") findings.push({ sev: "warning", text: t.neutralAll });
      if (n.terms.some((x) => x.kind === "ptr")) findings.push({ sev: "warning", text: t.ptr });
      if (n.record.length > 255) findings.push({ sev: "info", text: fmt(t.long, { n: n.record.length }) });
      if (n.record.length > 450) findings.push({ sev: "warning", text: t.tooLong });
      if (mode === "record" && n.terms.some((x) => x.kind === "include" || x.kind === "redirect")) findings.push({ sev: "info", text: t.offlineNote });
    }
  }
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
        <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domain} service={t.viaSpf} />
      ) : (
        <Panel className="space-y-2">
          <label className="label" htmlFor="spf-record">
            {t.recordLabel}
          </label>
          <textarea id="spf-record" className="code-field min-h-24" value={record} onChange={(e) => setRecord(e.target.value)} spellCheck={false} dir="ltr" />
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRecord(SAMPLE)}>
              {t.sample}
            </Button>
          </div>
        </Panel>
      )}
      <ErrorText msg={err} />
      {n && (
        <div className="space-y-4" aria-live="polite">
          {n.record && (
            <Panel className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text-primary">{n.domain ? fmt(t.recordFor, { d: n.domain }) : t.record}</h3>
                <CopyButton text={n.record} c={c} />
              </div>
              <p dir="ltr" className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
                {n.record}
              </p>
            </Panel>
          )}
          <Stats>
            <Stat label={t.lookups} value={`${n.lookups} / 10`} />
            <Stat label={t.voidLookups} value={mode === "domain" ? `${n.voids} / 2` : "-"} />
            <Stat label={t.mechanisms} value={n.terms.length} />
            <Stat label={t.policy} value={(() => {
              const a = n.terms.find((x) => x.kind === "all");
              return a ? t[`r${a.qualifier === "+" ? "pass" : a.qualifier === "-" ? "fail" : a.qualifier === "~" ? "soft" : "neutral"}`] : "-";
            })()} />
          </Stats>
          {findings.length > 0 && (
            <Panel className="space-y-1.5">
              {findings.map((f, i) => (
                <p key={i} className={f.sev === "error" ? "text-sm text-semantic-error" : f.sev === "warning" ? "text-sm text-semantic-warning" : "text-sm text-text-secondary"}>
                  {f.text}
                </p>
              ))}
            </Panel>
          )}
          {n.record && n.lookups <= 10 && !n.errors.length && findings.every((f) => f.sev === "info") && <Panel className="text-sm font-medium text-semantic-success">{t.allGood}</Panel>}
          {n.terms.length > 0 && (
            <Panel>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.breakdown}</h3>
              <TermList node={n} t={t} depth={0} />
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
