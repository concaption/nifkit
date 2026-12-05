"use client";
import { useState, type ReactNode } from "react";
import { MailCheck } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Controls, CopyButton, ErrorText, Field, Panel, fmt, type ToolProps } from "./kit";
import { normalizeDomain, orgDomain, pool, records, txt } from "./_outreach/doh";
import { evaluateSpf, type SpfNode, type SpfReport } from "./_outreach/spf";
import { parseTags, rsaBits } from "./_outreach/records";
import { DKIM_SELECTORS, mxProvider } from "./_outreach/providers";
import { CheckList, LevelBadge, LevelIcon, NetNote, type Level } from "./_outreach/ui";

type Dkim = { selector: string; record: string; bits: number | null; type: string; revoked: boolean; testing: boolean };
type Report = {
  domain: string;
  resolver: string;
  mx: { hosts: { pref: number; host: string }[]; provider: string | null; nullMx: boolean; status: number };
  spf: SpfReport;
  dkim: Dkim[];
  dkimChecked: number;
  dmarc: { record: string | null; tags: Record<string, string>; from: string; multiple: boolean };
  bimi: { record: string | null; tags: Record<string, string> };
  mtaSts: { record: string | null; id: string | null };
  tlsRpt: { record: string | null };
};
type Item = { level: Level; text: string; fix?: string; weight: number };

async function run(domain: string, extra: string[], onStep: (n: number) => void): Promise<Report> {
  let step = 0;
  const tick = () => onStep(++step);
  const mxP = records(domain, "MX").then((r) => (tick(), r));
  const spfP = evaluateSpf(domain).then((r) => (tick(), r));
  const dmarcP = (async () => {
    let r = await txt(`_dmarc.${domain}`);
    let from = domain;
    let found = r.values.filter((v) => /^v=DMARC1/i.test(v.trim()));
    const org = orgDomain(domain);
    if (!found.length && org !== domain) {
      r = await txt(`_dmarc.${org}`);
      found = r.values.filter((v) => /^v=DMARC1/i.test(v.trim()));
      from = org;
    }
    tick();
    return { record: found[0] ?? null, tags: found[0] ? parseTags(found[0]) : {}, from, multiple: found.length > 1 };
  })();
  const bimiP = txt(`default._bimi.${domain}`).then((r) => {
    tick();
    const rec = r.values.find((v) => /^v=BIMI1/i.test(v.trim())) ?? null;
    return { record: rec, tags: rec ? parseTags(rec) : {} };
  });
  const stsP = txt(`_mta-sts.${domain}`).then((r) => {
    tick();
    const rec = r.values.find((v) => /^v=STSv1/i.test(v.trim())) ?? null;
    return { record: rec, id: rec ? (parseTags(rec).id ?? null) : null };
  });
  const rptP = txt(`_smtp._tls.${domain}`).then((r) => (tick(), { record: r.values.find((v) => /^v=TLSRPTv1/i.test(v.trim())) ?? null }));
  const selectors = [...new Set([...extra, ...DKIM_SELECTORS])];
  const dkimP = pool(selectors, 8, async (sel) => {
    try {
      const r = await txt(`${sel}._domainkey.${domain}`);
      const rec = r.values.find((v) => /(^|;)\s*(v=DKIM1|p=)/i.test(v)) ?? r.values.find((v) => /\bp=/.test(v));
      if (!rec) return null;
      const tags = parseTags(rec);
      const type = (tags.k ?? "rsa").toLowerCase();
      const p = (tags.p ?? "").replace(/\s+/g, "");
      return { selector: sel, record: rec, type, revoked: !p, bits: !p ? null : type === "ed25519" ? 256 : rsaBits(p), testing: /y/i.test(tags.t ?? "") } as Dkim;
    } catch {
      return null;
    }
  }).then((list) => (tick(), list.filter(Boolean) as Dkim[]));

  const [mx, spf, dmarc, bimi, mtaSts, tlsRpt, dkim] = await Promise.all([mxP, spfP, dmarcP, bimiP, stsP, rptP, dkimP]);
  const hosts = mx.values
    .map((v) => {
      const [p, ...h] = v.split(/\s+/);
      return { pref: Number(p), host: h.join(" ").replace(/\.$/, "") || "." };
    })
    .sort((a, b) => a.pref - b.pref);
  const nullMx = hosts.length === 1 && (hosts[0].host === "." || hosts[0].host === "");
  return { domain, resolver: mx.resolver, mx: { hosts, provider: mxProvider(hosts.map((h) => h.host)), nullMx, status: mx.status }, spf, dkim, dkimChecked: selectors.length, dmarc, bimi, mtaSts, tlsRpt };
}

function grade(r: Report, t: Record<string, string>) {
  const items: Record<string, Item[]> = { mx: [], spf: [], dkim: [], dmarc: [], bimi: [], sts: [], rpt: [] };
  let score = 0;
  // MX (10)
  if (r.mx.nullMx) items.mx.push({ level: "info", text: t.mxNull, weight: 1 });
  else if (r.mx.hosts.length) {
    score += 10;
    items.mx.push({ level: "ok", text: fmt(t.mxOk, { n: r.mx.hosts.length, p: r.mx.provider ?? t.otherProvider }), weight: 0 });
  } else items.mx.push({ level: "bad", text: r.mx.status === 3 ? t.nxdomain : t.mxMissing, fix: t.mxFix, weight: 8 });
  // SPF (20)
  const s = r.spf;
  if (!s.root.record) items.spf.push({ level: "bad", text: t.spfMissing, fix: t.spfMissingFix, weight: 9 });
  else {
    const bad = s.problems.length > 0;
    score += bad ? 8 : 20;
    items.spf.push({ level: s.lookups > 10 ? "bad" : s.lookups >= 8 ? "warn" : "ok", text: fmt(t.spfLookups, { n: s.lookups }), fix: s.lookups > 10 ? t.spfTooManyFix : undefined, weight: s.lookups > 10 ? 8 : 0 });
    for (const p of s.problems) if (p !== "spfTooMany" && p !== "spfMissing") items.spf.push({ level: "bad", text: t[p], fix: t[`${p}Fix`], weight: 7 });
    for (const w of s.warnings) if (w !== "spfNearLimit") items.spf.push({ level: "warn", text: t[w], fix: t[`${w}Fix`], weight: 3 });
    if (s.all) items.spf.push({ level: s.all.qualifier === "+" ? "bad" : s.all.qualifier === "?" ? "warn" : "ok", text: fmt(t.spfAll, { q: `${s.all.qualifier === "+" ? "+" : s.all.qualifier}all` }), weight: 0 });
    if (s.voidLookups) items.spf.push({ level: s.voidLookups > 2 ? "bad" : "info", text: fmt(t.spfVoidCount, { n: s.voidLookups }), weight: 0 });
  }
  // DKIM (20)
  const live = r.dkim.filter((d) => !d.revoked);
  if (live.length) {
    const minBits = Math.min(...live.map((d) => d.bits ?? 2048));
    score += minBits < 1024 ? 8 : minBits < 2048 ? 16 : 20;
    items.dkim.push({ level: "ok", text: fmt(t.dkimFound, { list: live.map((d) => d.selector).join(", ") }), weight: 0 });
    if (minBits < 1024) items.dkim.push({ level: "bad", text: fmt(t.dkimWeak, { n: minBits }), fix: t.dkimWeakFix, weight: 6 });
    else if (minBits < 2048) items.dkim.push({ level: "warn", text: fmt(t.dkim1024, { n: minBits }), fix: t.dkim1024Fix, weight: 2 });
    if (live.some((d) => d.testing)) items.dkim.push({ level: "warn", text: t.dkimTesting, fix: t.dkimTestingFix, weight: 2 });
  } else items.dkim.push({ level: "warn", text: fmt(t.dkimNone, { n: r.dkimChecked }), fix: t.dkimNoneFix, weight: 7 });
  if (r.dkim.some((d) => d.revoked)) items.dkim.push({ level: "info", text: fmt(t.dkimRevoked, { list: r.dkim.filter((d) => d.revoked).map((d) => d.selector).join(", ") }), weight: 0 });
  // DMARC (30)
  const dm = r.dmarc;
  if (!dm.record) items.dmarc.push({ level: "bad", text: t.dmarcMissing, fix: t.dmarcMissingFix, weight: 10 });
  else {
    const p = (dm.from !== r.domain ? dm.tags.sp ?? dm.tags.p : dm.tags.p)?.toLowerCase();
    const pct = Number(dm.tags.pct ?? 100);
    if (dm.from !== r.domain) items.dmarc.push({ level: "info", text: fmt(t.dmarcInherited, { d: dm.from }), weight: 0 });
    if (dm.multiple) items.dmarc.push({ level: "bad", text: t.dmarcMultiple, fix: t.dmarcMultipleFix, weight: 8 });
    if (p === "reject") score += pct >= 100 ? 30 : 26;
    else if (p === "quarantine") score += pct >= 100 ? 26 : 22;
    else if (p === "none") score += 15;
    items.dmarc.push({ level: p === "reject" || p === "quarantine" ? "ok" : p === "none" ? "warn" : "bad", text: fmt(t.dmarcPolicy, { p: p ?? "?", pct }), fix: p === "none" ? t.dmarcNoneFix : !p ? t.dmarcBadFix : undefined, weight: p === "none" ? 4 : p ? 0 : 8 });
    if (!dm.tags.rua) {
      score -= 3;
      items.dmarc.push({ level: "warn", text: t.dmarcNoRua, fix: t.dmarcNoRuaFix, weight: 3 });
    } else items.dmarc.push({ level: "ok", text: fmt(t.dmarcRua, { v: dm.tags.rua }), weight: 0 });
    if (dm.tags.sp && dm.tags.sp.toLowerCase() === "none" && p !== "none") items.dmarc.push({ level: "warn", text: t.dmarcSpNone, weight: 2 });
    if (pct < 100) items.dmarc.push({ level: "info", text: fmt(t.dmarcPct, { n: pct }), weight: 0 });
  }
  // BIMI (5)
  if (r.bimi.record) {
    score += 5;
    items.bimi.push({ level: "ok", text: fmt(t.bimiOk, { l: r.bimi.tags.l || "-" }), weight: 0 });
    if (!r.bimi.tags.a) items.bimi.push({ level: "info", text: t.bimiNoVmc, weight: 0 });
  } else items.bimi.push({ level: "info", text: t.bimiMissing, fix: t.bimiFix, weight: 1 });
  // MTA-STS (8) and TLS-RPT (7)
  if (r.mtaSts.record) {
    score += 8;
    items.sts.push({ level: "ok", text: fmt(t.stsOk, { id: r.mtaSts.id ?? "?" }), weight: 0 });
    items.sts.push({ level: "info", text: t.stsPolicyNote, weight: 0 });
  } else items.sts.push({ level: "info", text: t.stsMissing, fix: t.stsFix, weight: 1 });
  if (r.tlsRpt.record) {
    score += 7;
    items.rpt.push({ level: "ok", text: t.rptOk, weight: 0 });
  } else items.rpt.push({ level: "info", text: t.rptMissing, fix: t.rptFix, weight: 1 });
  return { score: Math.max(0, Math.min(100, score)), items };
}

function Tree({ node, depth = 0 }: { node: SpfNode; depth?: number }) {
  return (
    <div className="space-y-1" style={{ paddingInlineStart: depth ? 14 : 0 }}>
      <div className="flex flex-wrap items-center gap-2 text-xs" dir="ltr">
        <span className="font-mono font-semibold text-text-primary">{node.domain}</span>
        <span className="text-text-tertiary">+{node.own}</span>
        {node.error && node.error !== "multiple" && <span className="text-semantic-error">{node.error}</span>}
      </div>
      {node.children.map((ch, i) => (
        <Tree key={i} node={ch} depth={depth + 1} />
      ))}
    </div>
  );
}

function Section({ title, level, children, record, c }: { title: string; level: Level; children: ReactNode; record?: string | null; c: ToolProps["c"] }) {
  return (
    <Panel className="min-w-0 space-y-3">
      <div className="flex items-center gap-2">
        <LevelIcon level={level} />
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      </div>
      {children}
      {record && (
        <div className="flex items-start gap-2">
          <code dir="ltr" className="block min-w-0 flex-1 overflow-auto rounded-lg bg-surface-section px-3 py-2 font-mono text-xs text-text-primary [overflow-wrap:anywhere]">
            {record}
          </code>
          <CopyButton text={record} c={c} variant="ghost" />
        </div>
      )}
    </Panel>
  );
}

const worst = (items: Item[]): Level => (items.some((i) => i.level === "bad") ? "bad" : items.some((i) => i.level === "warn") ? "warn" : items.some((i) => i.level === "ok") ? "ok" : "info");

export default function EmailDeliverabilityChecker({ t, c }: ToolProps) {
  const [input, setInput] = useState("");
  const [selectors, setSelectors] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  async function check() {
    const d = normalizeDomain(input);
    if (!d) return setErr(t.badDomain);
    setErr(null);
    setBusy(true);
    setStep(0);
    try {
      const extra = selectors.split(/[\s,]+/).map((s) => s.trim().toLowerCase().replace(/\._domainkey.*$/, "")).filter((s) => /^[a-z0-9._-]+$/.test(s));
      setReport(await run(d, extra, setStep));
    } catch {
      setErr(t.netError);
    } finally {
      setBusy(false);
    }
  }

  const g = report ? grade(report, t) : null;
  const fixes = g ? Object.values(g.items).flat().filter((i) => i.fix).sort((a, b) => b.weight - a.weight) : [];
  const scoreLevel: Level = g ? (g.score >= 85 ? "ok" : g.score >= 60 ? "warn" : "bad") : "none";
  const summary = report && g ? [`${t.reportFor} ${report.domain}: ${g.score}/100`, ...Object.entries(g.items).flatMap(([k, list]) => list.map((i) => `[${k.toUpperCase()}] ${i.level.toUpperCase()}: ${i.text}`)), ...(fixes.length ? ["", t.fixList, ...fixes.map((f, i) => `${i + 1}. ${f.fix}`)] : [])].join("\n") : "";

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-72">
          <Input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && check()} dir="ltr" placeholder="example.com" aria-label={t.domain} />
        </Field>
        <Field label={t.selectors} className="w-full sm:w-64" hint={t.selectorsHint}>
          <Input value={selectors} onChange={(e) => setSelectors(e.target.value)} dir="ltr" placeholder="s1, mydkim" aria-label={t.selectors} />
        </Field>
        <Button type="button" onClick={check} isLoading={busy} disabled={!input.trim()} className="gap-1.5">
          <MailCheck size={16} aria-hidden="true" />
          {t.check}
        </Button>
      </Controls>
      <NetNote>{t.net}</NetNote>
      <ErrorText msg={err} />
      {busy && <p className="text-sm text-text-tertiary" aria-live="polite">{fmt(t.progress, { n: step, total: 7 })}</p>}

      {report && g && !busy && (
        <>
          <Panel className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="grid h-16 w-16 place-items-center rounded-full border-4 border-border text-xl font-bold tabular-nums text-text-primary" aria-label={fmt(t.scoreLabel, { n: g.score })}>
                {g.score}
              </div>
              <div>
                <p className="text-sm font-semibold text-text-primary" dir="ltr">{report.domain}</p>
                <LevelBadge level={scoreLevel}>{scoreLevel === "ok" ? t.good : scoreLevel === "warn" ? t.fair : t.poor}</LevelBadge>
                <p className="mt-1 text-xs text-text-tertiary">{fmt(t.via, { r: report.resolver })}</p>
              </div>
            </div>
            <CopyButton text={summary} c={c} />
          </Panel>

          {fixes.length > 0 && (
            <Panel className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.fixList}</h3>
              <ol className="list-decimal space-y-1.5 ps-5 text-sm text-text-primary">
                {fixes.map((f, i) => (
                  <li key={i}>{f.fix}</li>
                ))}
              </ol>
            </Panel>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={t.mx} level={worst(g.items.mx)} c={c}>
              <CheckList items={g.items.mx} />
              {report.mx.hosts.length > 0 && !report.mx.nullMx && (
                <ul className="space-y-0.5 font-mono text-xs text-text-secondary" dir="ltr">
                  {report.mx.hosts.map((h) => (
                    <li key={h.host + h.pref}>
                      {h.pref} {h.host}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="SPF" level={worst(g.items.spf)} record={report.spf.root.record} c={c}>
              <CheckList items={g.items.spf} />
              {report.spf.root.children.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-text-secondary">{t.spfTree}</summary>
                  <div className="mt-2">
                    <Tree node={report.spf.root} />
                  </div>
                </details>
              )}
            </Section>
            <Section title="DKIM" level={worst(g.items.dkim)} c={c}>
              <CheckList items={g.items.dkim} />
              {report.dkim.map((d) => (
                <div key={d.selector} className="space-y-1">
                  <p className="text-xs text-text-secondary" dir="ltr">
                    {d.selector}._domainkey: {d.type.toUpperCase()} {d.bits ? `${d.bits}-bit` : ""} {d.revoked ? `(${t.revoked})` : ""}
                  </p>
                  <code dir="ltr" className="block max-h-20 overflow-auto rounded-lg bg-surface-section px-3 py-2 font-mono text-[11px] text-text-tertiary [overflow-wrap:anywhere]">
                    {d.record}
                  </code>
                </div>
              ))}
            </Section>
            <Section title="DMARC" level={worst(g.items.dmarc)} record={report.dmarc.record} c={c}>
              <CheckList items={g.items.dmarc} />
            </Section>
            <Section title="BIMI" level={worst(g.items.bimi)} record={report.bimi.record} c={c}>
              <CheckList items={g.items.bimi} />
            </Section>
            <Section title="MTA-STS / TLS-RPT" level={worst([...g.items.sts, ...g.items.rpt])} c={c}>
              <CheckList items={[...g.items.sts, ...g.items.rpt]} />
              {[report.mtaSts.record, report.tlsRpt.record].filter(Boolean).map((r) => (
                <code key={r} dir="ltr" className="block overflow-auto rounded-lg bg-surface-section px-3 py-2 font-mono text-xs text-text-primary [overflow-wrap:anywhere]">
                  {r}
                </code>
              ))}
            </Section>
          </div>
          <p className="text-xs text-text-tertiary">{t.scoreNote}</p>
        </>
      )}
    </div>
  );
}
