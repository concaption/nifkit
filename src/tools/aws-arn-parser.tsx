"use client";
import { useMemo, useState } from "react";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { Output, type ToolProps } from "./kit";
import { PARTITIONS, REGIONS, SERVICE_NAMES } from "./_devops/aws-data";
import { Grid, Pick, Section, Txt } from "./_devops/ui";

type Parsed = {
  arn: string;
  ok: boolean;
  error?: string;
  partition?: string;
  service?: string;
  region?: string;
  account?: string;
  resource?: string;
  type?: string;
  id?: string;
  qualifier?: string;
  notes: string[];
};

const SAMPLE = `arn:aws:s3:::my-bucket/reports/2026/q4.csv
arn:aws:lambda:us-east-1:123456789012:function:resize-image:prod
arn:aws:iam::123456789012:role/service-role/AppRunner
arn:aws:dynamodb:eu-west-1:123456789012:table/Orders/index/byCustomer
arn:aws:logs:us-west-2:123456789012:log-group:/aws/lambda/api:*
arn:aws:sns:ap-south-1:123456789012:alerts
arn:aws:iam::aws:policy/ReadOnlyAccess`;

function parseArn(raw: string): Parsed {
  const arn = raw.trim();
  const notes: string[] = [];
  const parts = arn.split(":");
  if (parts[0] !== "arn" || parts.length < 6) return { arn, ok: false, error: "format", notes };
  const [, partition, service, region, account] = parts;
  const resource = parts.slice(5).join(":");
  if (!PARTITIONS[partition]) notes.push("partition");
  if (!/^[a-z0-9-]+$/.test(service)) return { arn, ok: false, error: "service", notes };
  if (region && !REGIONS[region]) notes.push("region");
  if (account && !/^\d{12}$/.test(account) && account !== "aws") notes.push("account");
  if (!resource) return { arn, ok: false, error: "resource", notes };
  let type: string | undefined;
  let id = resource;
  let qualifier: string | undefined;
  if (service === "s3" && !region && !account) {
    type = resource.includes("/") ? "object" : "bucket";
    id = resource;
  } else if (/^[a-z-]+[:/]/.test(resource)) {
    const sep = resource.search(/[:/]/);
    type = resource.slice(0, sep);
    const rest = resource.slice(sep + 1);
    if (resource[sep] === ":" && rest.includes(":")) {
      const last = rest.lastIndexOf(":");
      id = rest.slice(0, last);
      qualifier = rest.slice(last + 1);
    } else id = rest;
  }
  if (service === "iam" && region) notes.push("iamRegion");
  if (account === "aws") notes.push("managed");
  return { arn, ok: true, partition, service, region, account, resource, type, id, qualifier, notes };
}

function consoleUrl(p: Parsed) {
  if (!p.ok || p.partition !== "aws") return null;
  const r = p.region || "us-east-1";
  const enc = encodeURIComponent;
  switch (p.service) {
    case "s3":
      if (p.type === "object") return `https://s3.console.aws.amazon.com/s3/object/${p.id!.split("/")[0]}?prefix=${enc(p.id!.split("/").slice(1).join("/"))}`;
      return p.type === "bucket" ? `https://s3.console.aws.amazon.com/s3/buckets/${p.id}` : null;
    case "lambda":
      return p.type === "function" ? `https://${r}.console.aws.amazon.com/lambda/home?region=${r}#/functions/${enc(p.id!)}` : null;
    case "iam":
      return p.type === "role" ? `https://console.aws.amazon.com/iam/home#/roles/details/${enc(p.id!.split("/").pop()!)}` : p.type === "user" ? `https://console.aws.amazon.com/iam/home#/users/details/${enc(p.id!.split("/").pop()!)}` : null;
    case "dynamodb":
      return p.type === "table" ? `https://${r}.console.aws.amazon.com/dynamodbv2/home?region=${r}#table?name=${enc(p.id!.split("/")[0])}` : null;
    case "sqs":
      return `https://${r}.console.aws.amazon.com/sqs/v3/home?region=${r}#/queues/${enc(`https://sqs.${r}.amazonaws.com/${p.account}/${p.resource}`)}`;
    case "sns":
      return `https://${r}.console.aws.amazon.com/sns/v3/home?region=${r}#/topic/${enc(p.arn)}`;
    case "logs":
      return p.type === "log-group" ? `https://${r}.console.aws.amazon.com/cloudwatch/home?region=${r}#logsV2:log-groups/log-group/${enc(enc(p.id!))}` : null;
    default:
      return null;
  }
}

function Parse({ t }: { t: Record<string, string> }) {
  const [text, setText] = useState(SAMPLE);
  const items = useMemo(() => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500).map(parseArn), [text]);
  return (
    <div className="space-y-4">
      <Section title={t.input}>
        <textarea aria-label={t.input} className="code-field min-h-40" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="arn:aws:service:region:account:resource" />
        <p className="text-xs text-text-tertiary">{t.inputHint}</p>
      </Section>
      {items.map((p, i) => {
        const url = consoleUrl(p);
        const rows: [string, string | undefined, string?][] = p.ok
          ? [
              [t.partition, p.partition, PARTITIONS[p.partition!]],
              [t.service, p.service, SERVICE_NAMES[p.service!]],
              [t.region, p.region || t.global, p.region ? REGIONS[p.region] : undefined],
              [t.account, p.account || t.none, p.account === "aws" ? t.awsOwned : undefined],
              [t.resource, p.resource],
              ...(p.type ? ([[t.type, p.type]] as [string, string][]) : []),
              [t.id, p.id],
              ...(p.qualifier ? ([[t.qualifier, p.qualifier]] as [string, string][]) : []),
            ]
          : [];
        return (
          <div key={i} className="panel space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className={cn("min-w-0 break-all font-mono text-[13px]", p.ok ? "text-text-primary" : "text-semantic-error")} dir="ltr">
                {p.arn}
              </p>
              <div className="flex gap-1.5">
                {url && (
                  <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] font-medium text-brand-primary hover:bg-brand-primary-light">
                    {t.console}
                  </a>
                )}
              </div>
            </div>
            {!p.ok && <p className="text-sm text-semantic-error">{t[`e_${p.error}`]}</p>}
            {p.ok && (
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {rows.map(([k, v, hint]) => (
                      <tr key={k} className="border-t border-border">
                        <td className="w-32 py-1.5 pe-3 text-text-secondary">{k}</td>
                        <td className="break-all py-1.5 font-mono text-[13px] text-text-primary" dir="ltr">
                          {v}
                          {hint && <span className="ms-2 font-sans text-xs text-text-tertiary">{hint}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {p.notes.length > 0 && (
              <ul className="space-y-0.5 text-xs text-semantic-warning">
                {p.notes.map((n) => (
                  <li key={n}>{t[`n_${n}`]}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Build({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const [b, setB] = useState({ partition: "aws", service: "lambda", region: "us-east-1", account: "123456789012", resource: "function:my-function" });
  const arn = `arn:${b.partition}:${b.service.trim()}:${b.region}:${b.account.trim()}:${b.resource.trim()}`;
  const p = parseArn(arn);
  return (
    <div className="space-y-4">
      <Section title={t.build}>
        <Grid>
          <Pick label={t.partition} value={b.partition} set={(partition) => setB({ ...b, partition })} options={Object.entries(PARTITIONS).map(([k, v]) => ({ value: k, label: `${k} - ${v}` }))} />
          <Pick label={t.service} value={b.service} set={(service) => setB({ ...b, service })} searchable options={Object.entries(SERVICE_NAMES).map(([k, v]) => ({ value: k, label: `${k} - ${v}` }))} />
          <Pick label={t.region} value={b.region} set={(region) => setB({ ...b, region })} searchable options={[{ value: "", label: t.global }, ...Object.entries(REGIONS).map(([k, v]) => ({ value: k, label: `${k} - ${v}` }))]} />
          <Txt label={t.account} value={b.account} set={(account) => setB({ ...b, account })} hint={t.accountHint} />
          <Txt label={t.resource} value={b.resource} set={(resource) => setB({ ...b, resource })} className="sm:col-span-2" hint={t.resourceHint} />
        </Grid>
      </Section>
      <Output value={arn} c={c} label="ARN" rows={2} />
      {p.notes.length > 0 && (
        <ul className="space-y-0.5 text-xs text-semantic-warning">
          {p.notes.map((n) => (
            <li key={n}>{t[`n_${n}`]}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AwsArnParser({ t, c }: ToolProps) {
  const [tab, setTab] = useState("parse");
  return (
    <div className="space-y-4">
      <Tabs tabs={[{ id: "parse", label: t.tabParse }, { id: "build", label: t.tabBuild }]} activeTab={tab} onChange={setTab} />
      {tab === "parse" ? <Parse t={t} /> : <Build t={t} c={c} />}
    </div>
  );
}
