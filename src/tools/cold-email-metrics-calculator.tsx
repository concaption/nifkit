"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, DownloadButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { LevelBadge, Table, type Level } from "./_outreach/ui";

const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const p1 = (n: number) => `${n.toFixed(n < 10 ? 2 : 1)}%`;
const money = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: n < 100 ? 2 : 0 })}`;

export default function ColdEmailMetricsCalculator({ t, c }: ToolProps) {
  const [sent, setSent] = useState<number | null>(5000);
  const [bounced, setBounced] = useState<number | null>(75);
  const [opens, setOpens] = useState<number | null>(null);
  const [replies, setReplies] = useState<number | null>(150);
  const [positive, setPositive] = useState<number | null>(45);
  const [meetings, setMeetings] = useState<number | null>(20);
  const [deals, setDeals] = useState<number | null>(3);
  const [deal, setDeal] = useState<number | null>(5000);
  const [cost, setCost] = useState<number | null>(500);
  const [goal, setGoal] = useState<number | null>(30);

  const r = useMemo(() => {
    const S = sent ?? 0;
    const delivered = Math.max(0, S - (bounced ?? 0));
    const rev = (deals ?? 0) * (deal ?? 0);
    const k = delivered / 1000;
    const meetPerEmail = delivered ? (meetings ?? 0) / delivered : 0;
    return {
      delivered,
      bounce: pct(bounced ?? 0, S),
      delivery: pct(delivered, S),
      open: opens == null ? null : pct(opens, delivered),
      reply: pct(replies ?? 0, delivered),
      positiveOfReplies: pct(positive ?? 0, replies ?? 0),
      positiveRate: pct(positive ?? 0, delivered),
      meetingOfPositive: pct(meetings ?? 0, positive ?? 0),
      close: pct(deals ?? 0, meetings ?? 0),
      revenue: rev,
      perK: k ? rev / k : 0,
      meetingsPerK: k ? (meetings ?? 0) / k : 0,
      repliesPerK: k ? (replies ?? 0) / k : 0,
      costPerMeeting: meetings ? (cost ?? 0) / meetings : 0,
      costPerDeal: deals ? (cost ?? 0) / deals : 0,
      roi: cost ? ((rev - cost) / cost) * 100 : null,
      needed: meetPerEmail ? Math.ceil((goal ?? 0) / meetPerEmail / (delivered / Math.max(1, S))) : 0,
    };
  }, [sent, bounced, opens, replies, positive, meetings, deals, deal, cost, goal]);

  const grade = (v: number, good: number, ok: number, lowerBetter = false): Level => (lowerBetter ? (v <= good ? "ok" : v <= ok ? "warn" : "bad") : v >= good ? "ok" : v >= ok ? "warn" : "bad");
  const label: Record<Level, string> = { ok: t.good, warn: t.fair, bad: t.poor, info: "", none: "" };

  const rows: [string, string, string, Level | null][] = [
    [t.bounceRate, p1(r.bounce), t.bounceNote, grade(r.bounce, 2, 5, true)],
    [t.deliveryRate, p1(r.delivery), t.ofSent, null],
    ...(r.open == null ? [] : ([[t.openRate, p1(r.open), t.openNote, null]] as [string, string, string, null][])),
    [t.replyRate, p1(r.reply), t.replyNote, grade(r.reply, 3, 1)],
    [t.positiveShare, p1(r.positiveOfReplies), t.ofReplies, null],
    [t.positiveRate, p1(r.positiveRate), t.ofDelivered, grade(r.positiveRate, 1, 0.4)],
    [t.meetingRate, p1(r.meetingOfPositive), t.ofPositive, null],
    [t.closeRate, p1(r.close), t.ofMeetings, null],
  ];

  const funnel: [string, number][] = [
    [t.sent, sent ?? 0],
    [t.delivered, r.delivered],
    ...(opens != null ? ([[t.opens, opens]] as [string, number][]) : []),
    [t.replies, replies ?? 0],
    [t.positive, positive ?? 0],
    [t.meetings, meetings ?? 0],
    [t.deals, deals ?? 0],
  ];
  const top = Math.max(1, sent ?? 0);

  const csv = toCsv([
    [t.metric, t.value, t.basis],
    ...rows.map(([a, b, cc]) => [a, b, cc]),
    [t.revenue, r.revenue, ""],
    [t.perK, r.perK.toFixed(2), ""],
    [t.meetingsPerK, r.meetingsPerK.toFixed(2), ""],
    [t.costPerMeeting, r.costPerMeeting.toFixed(2), ""],
    [t.costPerDeal, r.costPerDeal.toFixed(2), ""],
    [t.roi, r.roi == null ? "" : `${r.roi.toFixed(0)}%`, ""],
  ]);

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField className="w-full sm:w-36" label={t.sent} value={sent} onChange={setSent} min={0} step={100} />
        <NumberField className="w-full sm:w-36" label={t.bounced} value={bounced} onChange={setBounced} min={0} />
        <NumberField className="w-full sm:w-36" label={t.opensOpt} value={opens} onChange={setOpens} min={0} allowEmpty placeholder={t.optional} />
        <NumberField className="w-full sm:w-36" label={t.replies} value={replies} onChange={setReplies} min={0} />
        <NumberField className="w-full sm:w-36" label={t.positive} value={positive} onChange={setPositive} min={0} />
        <NumberField className="w-full sm:w-36" label={t.meetings} value={meetings} onChange={setMeetings} min={0} />
        <NumberField className="w-full sm:w-36" label={t.deals} value={deals} onChange={setDeals} min={0} />
        <NumberField className="w-full sm:w-40" label={t.dealSize} value={deal} onChange={setDeal} min={0} step={100} prefix="$" />
        <NumberField className="w-full sm:w-40" label={t.cost} value={cost} onChange={setCost} min={0} step={50} prefix="$" />
      </Controls>

      <Stats>
        <Stat label={t.replyRate} value={p1(r.reply)} live />
        <Stat label={t.meetingsPerK} value={r.meetingsPerK.toFixed(2)} />
        <Stat label={t.perK} value={money(r.perK)} />
        <Stat label={t.roi} value={r.roi == null ? "-" : `${r.roi.toFixed(0)}%`} hint={fmt(t.revenueHint, { n: money(r.revenue) })} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.rates}</h3>
            <DownloadButton data={csv} filename="cold-email-metrics.csv" type="text/csv" c={c} label="CSV" />
          </div>
          <Table
            head={[t.metric, t.value, t.basis, ""]}
            rows={rows.map(([a, b, cc, lv]) => [a, <span key="v" className="tabular-nums">{b}</span>, <span key="c" className="text-text-tertiary">{cc}</span>, lv ? <LevelBadge key="l" level={lv}>{label[lv]}</LevelBadge> : ""])}
          />
          <Table
            head={[t.metric, t.value]}
            rows={[
              [t.repliesPerK, r.repliesPerK.toFixed(1)],
              [t.costPerMeeting, money(r.costPerMeeting)],
              [t.costPerDeal, money(r.costPerDeal)],
              [t.revenue, money(r.revenue)],
            ]}
          />
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.funnel}</h3>
          <div className="space-y-2">
            {funnel.map(([name, v]) => (
              <div key={name} className="space-y-1">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-text-secondary">{name}</span>
                  <span className="tabular-nums text-text-primary">{v.toLocaleString()}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-sm bg-surface-section">
                  <div className="h-full rounded-sm bg-brand-primary" style={{ width: `${Math.max(v ? 0.8 : 0, Math.sqrt(v / top) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.funnelNote}</p>
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.plannerTitle}</h3>
            <NumberField className="w-full sm:w-44" label={t.goal} value={goal} onChange={setGoal} min={1} />
            <p className="text-sm text-text-primary">{r.needed ? fmt(t.plannerResult, { n: r.needed.toLocaleString(), m: goal ?? 0 }) : t.plannerEmpty}</p>
          </div>
        </Panel>
      </div>
      <p className="text-xs text-text-tertiary">{t.benchNote}</p>
    </div>
  );
}
