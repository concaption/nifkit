"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LOOKUP_TERMS } from "./_outreach/spf";
import { quotedTxt, splitTxt } from "./_outreach/records";
import { CheckList, RecordBox, type Level } from "./_outreach/ui";

// include, and the DNS lookups it costs in total (itself + nested), measured 2026-12-05.
const PROVIDERS: { id: string; name: string; include: string; cost: number }[] = [
  { id: "google", name: "Google Workspace", include: "_spf.google.com", cost: 1 },
  { id: "microsoft", name: "Microsoft 365", include: "spf.protection.outlook.com", cost: 1 },
  { id: "zoho", name: "Zoho Mail (US)", include: "zohomail.com", cost: 2 },
  { id: "zohoeu", name: "Zoho Mail (EU)", include: "zohomail.eu", cost: 2 },
  { id: "sendgrid", name: "SendGrid", include: "sendgrid.net", cost: 2 },
  { id: "mailgun", name: "Mailgun", include: "mailgun.org", cost: 5 },
  { id: "ses", name: "Amazon SES", include: "amazonses.com", cost: 1 },
  { id: "mailchimp", name: "Mailchimp", include: "servers.mcsv.net", cost: 1 },
  { id: "postmark", name: "Postmark", include: "spf.mtasv.net", cost: 1 },
  { id: "brevo", name: "Brevo", include: "spf.brevo.com", cost: 1 },
  { id: "mailjet", name: "Mailjet", include: "spf.mailjet.com", cost: 1 },
  { id: "sparkpost", name: "SparkPost", include: "sparkpostmail.com", cost: 2 },
  { id: "proton", name: "Proton Mail", include: "_spf.protonmail.ch", cost: 2 },
  { id: "fastmail", name: "Fastmail", include: "spf.messagingengine.com", cost: 1 },
  { id: "zendesk", name: "Zendesk", include: "mail.zendesk.com", cost: 1 },
  { id: "salesforce", name: "Salesforce", include: "_spf.salesforce.com", cost: 2 },
  { id: "namecheap", name: "Namecheap Private Email", include: "spf.privateemail.com", cost: 4 },
  { id: "godaddy", name: "GoDaddy Email", include: "secureserver.net", cost: 3 },
];

const lines = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
const IP4 = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;
const IP6 = /^[0-9a-f:]+(\/\d{1,3})?$/i;
const DOMAIN = /^([a-z0-9_-]+\.)+[a-z0-9-]{2,}$/i;

export default function SpfRecordGenerator({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("example.com");
  const [picked, setPicked] = useState<string[]>(["google"]);
  const [includes, setIncludes] = useState("");
  const [ip4, setIp4] = useState("");
  const [ip6, setIp6] = useState("");
  const [useA, setUseA] = useState(false);
  const [useMx, setUseMx] = useState(false);
  const [policy, setPolicy] = useState<"-all" | "~all" | "?all">("~all");

  const r = useMemo(() => {
    const terms: string[] = [];
    let lookups = 0;
    const bad: string[] = [];
    if (useA) {
      terms.push("a");
      lookups++;
    }
    if (useMx) {
      terms.push("mx");
      lookups++;
    }
    for (const x of lines(ip4)) {
      if (IP4.test(x) && x.split("/")[0].split(".").every((n) => Number(n) <= 255)) terms.push(`ip4:${x}`);
      else bad.push(x);
    }
    for (const x of lines(ip6)) {
      if (IP6.test(x) && x.includes(":")) terms.push(`ip6:${x}`);
      else bad.push(x);
    }
    for (const p of PROVIDERS) {
      if (picked.includes(p.id)) {
        terms.push(`include:${p.include}`);
        lookups += p.cost;
      }
    }
    let unknownCustom = 0;
    for (const raw of lines(includes)) {
      const x = raw.replace(/^include:/i, "");
      if (DOMAIN.test(x)) {
        if (!terms.includes(`include:${x}`)) {
          terms.push(`include:${x}`);
          lookups++;
          unknownCustom++;
        }
      } else bad.push(raw);
    }
    const record = ["v=spf1", ...terms, policy].join(" ");
    return { record, lookups, bad, unknownCustom, chunks: splitTxt(record) };
  }, [picked, includes, ip4, ip6, useA, useMx, policy]);

  const host = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || "example.com";
  const checks: { level: Level; text: string }[] = [];
  if (r.lookups > 10) checks.push({ level: "bad", text: fmt(t.tooMany, { n: r.lookups }) });
  else if (r.lookups >= 8) checks.push({ level: "warn", text: fmt(t.nearLimit, { n: r.lookups }) });
  else checks.push({ level: "ok", text: fmt(t.underLimit, { n: r.lookups }) });
  if (r.unknownCustom) checks.push({ level: "info", text: fmt(t.customCount, { n: r.unknownCustom }) });
  if (r.chunks.length > 1) checks.push({ level: "info", text: fmt(t.split, { n: r.record.length }) });
  if (r.record.length > 450) checks.push({ level: "warn", text: t.tooLong });
  if (r.bad.length) checks.push({ level: "bad", text: fmt(t.invalid, { list: r.bad.join(", ") }) });
  if (policy === "?all") checks.push({ level: "warn", text: t.neutralWarn });
  if (policy === "-all") checks.push({ level: "info", text: t.hardFailNote });
  if (r.record === `v=spf1 ${policy}`) checks.push({ level: "info", text: t.noSenders });
  checks.push({ level: "info", text: t.oneRecord });

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-64">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" placeholder="example.com" aria-label={t.domain} />
        </Field>
        <Segmented
          label={t.policy}
          showLabel
          value={policy}
          onChange={setPolicy}
          options={[
            { value: "~all", label: t.soft },
            { value: "-all", label: t.hard },
            { value: "?all", label: t.neutral },
          ]}
        />
      </Controls>

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.providers}</h3>
        <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {PROVIDERS.map((p) => (
            <Check
              key={p.id}
              v={picked.includes(p.id)}
              set={(on) => setPicked((s) => (on ? [...s, p.id] : s.filter((x) => x !== p.id)))}
              label={
                <span>
                  {p.name} <span className="text-xs text-text-tertiary">({fmt(p.cost === 1 ? t.lookup1 : t.lookupN, { n: p.cost })})</span>
                </span>
              }
            />
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.providersNote}</p>
      </Panel>

      <Panel className="space-y-4">
        <h3 className="text-sm font-semibold text-text-primary">{t.custom}</h3>
        <div className="grid gap-4 lg:grid-cols-3">
          <Textarea label={t.includes} value={includes} onChange={(e) => setIncludes(e.target.value)} rows={3} dir="ltr" placeholder="_spf.vendor.com" className="font-mono text-[13px]" />
          <Textarea label={t.ip4} value={ip4} onChange={(e) => setIp4(e.target.value)} rows={3} dir="ltr" placeholder="203.0.113.10&#10;198.51.100.0/24" className="font-mono text-[13px]" />
          <Textarea label={t.ip6} value={ip6} onChange={(e) => setIp6(e.target.value)} rows={3} dir="ltr" placeholder="2001:db8::/32" className="font-mono text-[13px]" />
        </div>
        <div className="flex flex-wrap gap-x-6">
          <Check v={useA} set={setUseA} label={t.useA} />
          <Check v={useMx} set={setUseMx} label={t.useMx} />
        </div>
      </Panel>

      <Stats>
        <Stat label={t.lookups} value={`${r.lookups} / 10`} live />
        <Stat label={t.length} value={r.record.length} hint={t.chars} />
        <Stat label={t.strings} value={r.chunks.length} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecordBox c={c} type="TXT" host={host} value={r.record} hostLabel={t.host} valueLabel={t.value} note={t.hostNote} />
        <RecordBox c={c} type="TXT" host={`${host}.`} value={quotedTxt(r.record)} hostLabel={t.host} valueLabel={t.zoneValue} note={t.zoneNote} />
      </div>

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.checks}</h3>
        <CheckList items={checks} />
      </Panel>

      {r.lookups > 10 && (
        <Panel className="space-y-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.flattenTitle}</h3>
          <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
            <li>{t.flatten1}</li>
            <li>{t.flatten2}</li>
            <li>{t.flatten3}</li>
            <li>{t.flatten4}</li>
          </ul>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{fmt(t.counted, { list: LOOKUP_TERMS.join(", ") })}</p>
    </div>
  );
}
