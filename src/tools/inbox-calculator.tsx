"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, DownloadButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { Table } from "./_outreach/ui";

// Example list prices (USD, monthly per mailbox). Users should edit them to match their own quote.
const PRESETS: Record<string, number> = { google: 7, microsoft: 6, zoho: 1, custom: 3 };

const n0 = (n: number) => Math.round(n).toLocaleString();
const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function InboxCalculator({ t, c }: ToolProps) {
  const [perDay, setPerDay] = useState<number | null>(1000);
  const [limit, setLimit] = useState<number | null>(30);
  const [perDomain, setPerDomain] = useState<number | null>(3);
  const [buffer, setBuffer] = useState<number | null>(20);
  const [days, setDays] = useState<number | null>(22);
  const [steps, setSteps] = useState<number | null>(3);
  const [provider, setProvider] = useState("google");
  const [mailboxPrice, setMailboxPrice] = useState<number | null>(PRESETS.google);
  const [domainPrice, setDomainPrice] = useState<number | null>(12);
  const [toolPrice, setToolPrice] = useState<number | null>(0);

  const r = useMemo(() => {
    const target = Math.max(0, perDay ?? 0);
    const lim = Math.max(1, limit ?? 1);
    const pd = Math.max(1, perDomain ?? 1);
    const active = Math.ceil(target / lim);
    const mailboxes = Math.ceil(active * (1 + Math.max(0, buffer ?? 0) / 100));
    const domains = Math.ceil(mailboxes / pd);
    const monthly = target * Math.max(0, days ?? 0);
    const mailboxCost = mailboxes * (mailboxPrice ?? 0);
    const domainMonthly = (domains * (domainPrice ?? 0)) / 12;
    const tool = toolPrice ?? 0;
    const total = mailboxCost + domainMonthly + tool;
    const leads = monthly / Math.max(1, steps ?? 1);
    return {
      active,
      mailboxes,
      domains,
      spare: mailboxes - active,
      monthly,
      leads,
      mailboxCost,
      domainMonthly,
      tool,
      total,
      perK: monthly ? (total / monthly) * 1000 : 0,
      perLead: leads ? total / leads : 0,
      firstYear: mailboxCost * 12 + domains * (domainPrice ?? 0) + tool * 12,
      actualPerBox: mailboxes ? target / mailboxes : 0,
    };
  }, [perDay, limit, perDomain, buffer, days, steps, mailboxPrice, domainPrice, toolPrice]);

  const rows: [string, string][] = [
    [t.mailboxesNeeded, n0(r.mailboxes)],
    [t.domainsNeeded, n0(r.domains)],
    [t.spare, n0(r.spare)],
    [t.monthlyEmails, n0(r.monthly)],
    [t.newLeads, n0(r.leads)],
    [t.mailboxCost, money(r.mailboxCost)],
    [t.domainCost, money(r.domainMonthly)],
    [t.toolCost, money(r.tool)],
    [t.totalMonthly, money(r.total)],
    [t.perK, money(r.perK)],
    [t.perLead, money(r.perLead)],
    [t.firstYear, money(r.firstYear)],
  ];
  const csv = toCsv([
    [t.item, t.value],
    [t.perDay, perDay ?? 0],
    [t.limit, limit ?? 0],
    [t.perDomain, perDomain ?? 0],
    [t.buffer, `${buffer ?? 0}%`],
    ...rows,
  ]);

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField className="w-full sm:w-44" label={t.perDay} value={perDay} onChange={setPerDay} min={1} max={1_000_000} step={50} />
        <NumberField className="w-full sm:w-44" label={t.limit} value={limit} onChange={setLimit} min={1} max={500} hint={t.limitHint} />
        <NumberField className="w-full sm:w-44" label={t.perDomain} value={perDomain} onChange={setPerDomain} min={1} max={50} hint={t.perDomainHint} />
        <NumberField className="w-full sm:w-44" label={t.buffer} value={buffer} onChange={setBuffer} min={0} max={200} step={5} suffix="%" hint={t.bufferHint} />
        <NumberField className="w-full sm:w-44" label={t.days} value={days} onChange={setDays} min={1} max={31} />
        <NumberField className="w-full sm:w-44" label={t.steps} value={steps} onChange={setSteps} min={1} max={20} />
      </Controls>
      <Controls>
        <div className="w-full sm:w-52">
          <Select
            label={t.provider}
            value={provider}
            onChange={(v) => {
              setProvider(v);
              setMailboxPrice(PRESETS[v]);
            }}
            options={[
              { value: "google", label: "Google Workspace" },
              { value: "microsoft", label: "Microsoft 365" },
              { value: "zoho", label: "Zoho Mail" },
              { value: "custom", label: t.customProvider },
            ]}
          />
        </div>
        <NumberField className="w-full sm:w-44" label={t.mailboxPrice} value={mailboxPrice} onChange={setMailboxPrice} min={0} max={1000} step={0.5} prefix="$" />
        <NumberField className="w-full sm:w-44" label={t.domainPrice} value={domainPrice} onChange={setDomainPrice} min={0} max={1000} step={1} prefix="$" />
        <NumberField className="w-full sm:w-44" label={t.toolPrice} value={toolPrice} onChange={setToolPrice} min={0} max={100000} step={1} prefix="$" />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.priceNote}</p>

      <Stats>
        <Stat label={t.mailboxesNeeded} value={n0(r.mailboxes)} hint={fmt(t.activeHint, { a: n0(r.active), s: n0(r.spare) })} live />
        <Stat label={t.domainsNeeded} value={n0(r.domains)} live />
        <Stat label={t.totalMonthly} value={money(r.total)} live />
        <Stat label={t.perK} value={money(r.perK)} />
      </Stats>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.breakdown}</h3>
          <DownloadButton data={csv} filename="inbox-plan.csv" type="text/csv" c={c} label="CSV" />
        </div>
        <Table head={[t.item, t.value]} rows={rows.map(([a, b]) => [a, <span key="v" className="tabular-nums" dir="ltr">{b}</span>])} />
        <p className="text-xs text-text-tertiary">{fmt(t.actual, { n: r.actualPerBox.toFixed(1) })}</p>
      </Panel>
    </div>
  );
}
