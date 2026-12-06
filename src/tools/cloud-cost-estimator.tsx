"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, DataTable, DownloadButton, Output, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Grid, Pick, Rows, Section } from "./_devops/ui";

// Public on-demand list prices, us-east-1 (N. Virginia), Linux, USD. Last checked against AWS pricing pages in December 2025.
const PRICES_AS_OF = "2025-12";
const HOURS = 730;
// [type, $/hour, vCPU, GiB]
const EC2: [string, number, number, number][] = [
  ["t4g.nano", 0.0042, 2, 0.5],
  ["t4g.micro", 0.0084, 2, 1],
  ["t4g.small", 0.0168, 2, 2],
  ["t4g.medium", 0.0336, 2, 4],
  ["t4g.large", 0.0672, 2, 8],
  ["t4g.xlarge", 0.1344, 4, 16],
  ["t3.nano", 0.0052, 2, 0.5],
  ["t3.micro", 0.0104, 2, 1],
  ["t3.small", 0.0208, 2, 2],
  ["t3.medium", 0.0416, 2, 4],
  ["t3.large", 0.0832, 2, 8],
  ["t3.xlarge", 0.1664, 4, 16],
  ["t3.2xlarge", 0.3328, 8, 32],
  ["m7g.medium", 0.0408, 1, 4],
  ["m7g.large", 0.0816, 2, 8],
  ["m7g.xlarge", 0.1632, 4, 16],
  ["m7i.large", 0.1008, 2, 8],
  ["m7i.xlarge", 0.2016, 4, 16],
  ["m6i.large", 0.096, 2, 8],
  ["m6i.xlarge", 0.192, 4, 16],
  ["m6i.2xlarge", 0.384, 8, 32],
  ["c7g.large", 0.0725, 2, 4],
  ["c7g.xlarge", 0.145, 4, 8],
  ["c7i.large", 0.08925, 2, 4],
  ["c7i.xlarge", 0.1785, 4, 8],
  ["c6i.large", 0.085, 2, 4],
  ["c6i.xlarge", 0.17, 4, 8],
  ["r7g.large", 0.1071, 2, 16],
  ["r7g.xlarge", 0.2142, 4, 32],
  ["r6i.large", 0.126, 2, 16],
  ["r6i.xlarge", 0.252, 4, 32],
  ["g5.xlarge", 1.006, 4, 16],
];
const EBS = { gp3: 0.08, gp2: 0.1, io2: 0.125, st1: 0.045, sc1: 0.015 } as const;
const IPV4 = 0.005; // per public IPv4 address-hour
const LAMBDA = { req: 0.2 / 1e6, x86: 0.0000166667, arm: 0.0000133334, freeReq: 1e6, freeGbs: 400000 };
const S3 = { standard: [0.023, 0.022, 0.021], ia: [0.0125], glacierIr: [0.004] } as const;
const S3_PUT = 0.005 / 1000;
const S3_GET = 0.0004 / 1000;
const S3_GET_IA = 0.001 / 1000;
const S3_PUT_IA = 0.01 / 1000;
const ALB = { hour: 0.0225, lcu: 0.008 };
const NAT = { hour: 0.045, gb: 0.045 };
// Internet egress tiers after the 100 GB monthly free allowance.
const EGRESS: [number, number][] = [
  [10240, 0.09],
  [40960, 0.085],
  [102400, 0.07],
  [Infinity, 0.05],
];

type Inst = { type: string; count: number | null; hours: number | null; disk: number | null; vol: keyof typeof EBS };

function s3Storage(gb: number, cls: keyof typeof S3) {
  const t = S3[cls];
  if (t.length === 1) return gb * t[0];
  const a = Math.min(gb, 51200);
  const b = Math.min(Math.max(gb - 51200, 0), 460800);
  const c = Math.max(gb - 512000, 0);
  return a * t[0] + b * t[1] + c * t[2];
}

function egress(gb: number) {
  let left = Math.max(0, gb - 100);
  let cost = 0;
  for (const [size, price] of EGRESS) {
    const use = Math.min(left, size);
    cost += use * price;
    left -= use;
    if (left <= 0) break;
  }
  return cost;
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const v = (n: number | null) => (n && n > 0 ? n : 0);

export default function CloudCostEstimator({ t, c }: ToolProps) {
  const [insts, setInsts] = useState<Inst[]>([{ type: "t4g.medium", count: 2, hours: HOURS, disk: 30, vol: "gp3" }]);
  const [discount, setDiscount] = useState<number | null>(0);
  const [ips, setIps] = useState<number | null>(2);
  const [lambdaOn, setLambdaOn] = useState(true);
  const [lReq, setLReq] = useState<number | null>(5);
  const [lMs, setLMs] = useState<number | null>(120);
  const [lMem, setLMem] = useState<number | null>(512);
  const [lArch, setLArch] = useState<"x86" | "arm">("arm");
  const [lFree, setLFree] = useState(true);
  const [s3On, setS3On] = useState(true);
  const [s3Gb, setS3Gb] = useState<number | null>(500);
  const [s3Cls, setS3Cls] = useState<keyof typeof S3>("standard");
  const [s3Put, setS3Put] = useState<number | null>(1);
  const [s3Get, setS3Get] = useState<number | null>(10);
  const [egressGb, setEgressGb] = useState<number | null>(300);
  const [albs, setAlbs] = useState<number | null>(1);
  const [lcu, setLcu] = useState<number | null>(1);
  const [nats, setNats] = useState<number | null>(0);
  const [natGb, setNatGb] = useState<number | null>(50);

  const items = useMemo(() => {
    const L: { group: string; label: string; detail: string; cost: number }[] = [];
    const disc = Math.min(90, Math.max(0, v(discount))) / 100;
    for (const i of insts) {
      const spec = EC2.find((e) => e[0] === i.type)!;
      const hrs = Math.min(744, v(i.hours));
      const compute = spec[1] * v(i.count) * hrs * (1 - disc);
      L.push({ group: "EC2", label: `${v(i.count)} x ${i.type}`, detail: fmt(t.ec2Detail, { rate: `$${spec[1]}`, hours: hrs, disc: Math.round(disc * 100) }), cost: compute });
      if (v(i.disk)) L.push({ group: "EBS", label: `${v(i.count)} x ${v(i.disk)} GB ${i.vol}`, detail: `$${EBS[i.vol]}/GB-month`, cost: v(i.count) * v(i.disk) * EBS[i.vol] });
    }
    if (v(ips)) L.push({ group: "VPC", label: fmt(t.ipsLabel, { n: v(ips) }), detail: `$${IPV4}/h`, cost: v(ips) * IPV4 * HOURS });
    if (v(albs)) L.push({ group: "ELB", label: fmt(t.albLabel, { n: v(albs) }), detail: fmt(t.albDetail, { lcu: v(lcu) }), cost: v(albs) * HOURS * (ALB.hour + v(lcu) * ALB.lcu) });
    if (v(nats)) L.push({ group: "VPC", label: fmt(t.natLabel, { n: v(nats) }), detail: fmt(t.natDetail, { gb: v(natGb) }), cost: v(nats) * HOURS * NAT.hour + v(natGb) * NAT.gb });
    if (lambdaOn) {
      const req = v(lReq) * 1e6;
      const gbs = req * (v(lMs) / 1000) * (v(lMem) / 1024);
      const reqCost = Math.max(0, req - (lFree ? LAMBDA.freeReq : 0)) * LAMBDA.req;
      const durCost = Math.max(0, gbs - (lFree ? LAMBDA.freeGbs : 0)) * LAMBDA[lArch];
      L.push({ group: "Lambda", label: fmt(t.lambdaReq, { n: v(lReq) }), detail: "$0.20 / 1M", cost: reqCost });
      L.push({ group: "Lambda", label: fmt(t.lambdaDur, { gbs: Math.round(gbs).toLocaleString("en-US") }), detail: `$${LAMBDA[lArch]}/GB-s (${lArch === "arm" ? "Arm" : "x86"})`, cost: durCost });
    }
    if (s3On) {
      L.push({ group: "S3", label: fmt(t.s3Storage, { gb: v(s3Gb).toLocaleString("en-US") }), detail: t[`cls_${s3Cls}`], cost: s3Storage(v(s3Gb), s3Cls) });
      const ia = s3Cls !== "standard";
      L.push({ group: "S3", label: fmt(t.s3Req, { put: v(s3Put), get: v(s3Get) }), detail: t.s3ReqDetail, cost: v(s3Put) * 1e6 * (ia ? S3_PUT_IA : S3_PUT) + v(s3Get) * 1e6 * (ia ? S3_GET_IA : S3_GET) });
    }
    if (v(egressGb)) L.push({ group: t.transfer, label: fmt(t.egressLabel, { gb: v(egressGb).toLocaleString("en-US") }), detail: t.egressDetail, cost: egress(v(egressGb)) });
    return L;
  }, [insts, discount, ips, albs, lcu, nats, natGb, lambdaOn, lReq, lMs, lMem, lArch, lFree, s3On, s3Gb, s3Cls, s3Put, s3Get, egressGb, t]);

  const total = items.reduce((a, b) => a + b.cost, 0);
  const groups = [...new Set(items.map((i) => i.group))].map((g) => [g, items.filter((i) => i.group === g).reduce((a, b) => a + b.cost, 0)] as const);
  const summary = `${t.summaryTitle} (${fmt(t.asOf, { date: PRICES_AS_OF })})\n\n` + items.map((i) => `${i.group.padEnd(10)} ${i.label.padEnd(36)} ${money(i.cost).padStart(12)}`).join("\n") + `\n\n${t.total.padEnd(47)} ${money(total).padStart(12)}\n${t.perYear.padEnd(47)} ${money(total * 12).padStart(12)}\n`;
  const csv = "group,item,detail,monthly_usd\n" + items.map((i) => [i.group, i.label, i.detail, i.cost.toFixed(2)].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n") + `\n"","total","",${total.toFixed(2)}\n`;

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-semantic-warning/30 bg-semantic-warning-muted p-3 text-sm text-semantic-warning-muted-foreground">{fmt(t.disclaimer, { date: PRICES_AS_OF })}</p>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <Section title={t.ec2}>
            <Rows
              items={insts}
              set={setInsts}
              make={(): Inst => ({ type: "t4g.small", count: 1, hours: HOURS, disk: 20, vol: "gp3" })}
              addLabel={t.addInstance}
              c={c}
              render={(i, u) => (
                <Grid>
                  <Pick label={t.type} value={i.type} set={(type) => u({ type })} searchable options={EC2.map(([n, p, cpu, mem]) => ({ value: n, label: `${n} - ${cpu} vCPU, ${mem} GiB, $${p}/h` }))} />
                  <NumberField label={t.count} value={i.count} onChange={(count) => u({ count })} min={0} />
                  <NumberField label={t.hours} value={i.hours} onChange={(hours) => u({ hours })} min={0} max={744} hint={t.hoursHint} />
                  <NumberField label={t.disk} value={i.disk} onChange={(disk) => u({ disk })} min={0} suffix="GB" />
                  <Pick label={t.vol} value={i.vol} set={(vol) => u({ vol })} options={(Object.keys(EBS) as (keyof typeof EBS)[]).map((k) => ({ value: k, label: `${k} ($${EBS[k]}/GB)` }))} />
                </Grid>
              )}
            />
            <Grid>
              <NumberField label={t.discount} value={discount} onChange={setDiscount} min={0} max={90} suffix="%" hint={t.discountHint} />
              <NumberField label={t.ips} value={ips} onChange={setIps} min={0} hint={t.ipsHint} />
            </Grid>
          </Section>
          <Section title={t.network}>
            <Grid>
              <NumberField label={t.albs} value={albs} onChange={setAlbs} min={0} />
              <NumberField label={t.lcu} value={lcu} onChange={setLcu} min={0} step={0.5} hint={t.lcuHint} />
              <NumberField label={t.nats} value={nats} onChange={setNats} min={0} />
              <NumberField label={t.natGb} value={natGb} onChange={setNatGb} min={0} suffix="GB" />
              <NumberField label={t.egress} value={egressGb} onChange={setEgressGb} min={0} suffix="GB" hint={t.egressHint} />
            </Grid>
          </Section>
        </div>
        <div className="min-w-0 space-y-4">
          <Section title="Lambda" aside={<Check label={t.include} v={lambdaOn} set={setLambdaOn} />}>
            {lambdaOn && (
              <>
                <Grid>
                  <NumberField label={t.lReq} value={lReq} onChange={setLReq} min={0} step={0.1} suffix="M" />
                  <NumberField label={t.lMs} value={lMs} onChange={setLMs} min={1} suffix="ms" />
                  <NumberField label={t.lMem} value={lMem} onChange={setLMem} min={128} max={10240} step={64} suffix="MB" />
                  <Pick label={t.arch} value={lArch} set={setLArch} options={[{ value: "arm", label: "Arm (Graviton)" }, { value: "x86", label: "x86_64" }]} />
                </Grid>
                <Check label={t.freeTier} v={lFree} set={setLFree} />
              </>
            )}
          </Section>
          <Section title="S3" aside={<Check label={t.include} v={s3On} set={setS3On} />}>
            {s3On && (
              <Grid>
                <NumberField label={t.s3Gb} value={s3Gb} onChange={setS3Gb} min={0} suffix="GB" />
                <Pick label={t.s3Cls} value={s3Cls} set={setS3Cls} options={[{ value: "standard", label: t.cls_standard }, { value: "ia", label: t.cls_ia }, { value: "glacierIr", label: t.cls_glacierIr }]} />
                <NumberField label={t.s3Put} value={s3Put} onChange={setS3Put} min={0} step={0.1} suffix="M" />
                <NumberField label={t.s3Get} value={s3Get} onChange={setS3Get} min={0} step={0.1} suffix="M" />
              </Grid>
            )}
          </Section>
          <Stats>
            <Stat label={t.total} value={money(total)} live />
            <Stat label={t.perYear} value={money(total * 12)} />
          </Stats>
          <div className="panel overflow-auto">
            <DataTable
              dense
              framed={false}
              hideHeader
              maxHeight={null}
              caption={t.summaryTitle}
              className="-mx-3 -mt-1.5"
              rows={items}
              columns={[
                { key: "group", header: "", className: "text-xs text-text-tertiary", render: (i) => i.group },
                {
                  key: "item",
                  header: "",
                  wrap: true,
                  render: (i) => (
                    <>
                      <span className="text-text-primary">{i.label}</span>
                      <span className="block text-xs text-text-tertiary">{i.detail}</span>
                    </>
                  ),
                },
                { key: "cost", header: t.total, mono: true, align: "end", render: (i) => money(i.cost) },
              ]}
            />
            <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3 text-xs text-text-secondary">
              {groups.map(([g, n]) => (
                <span key={g} className="rounded-md bg-surface-section px-2 py-0.5">
                  {g}: {money(n)} ({total ? Math.round((n / total) * 100) : 0}%)
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        <Output value={summary} c={c} label={t.summary} rows={10} filename="aws-estimate.txt" />
        <DownloadButton data={csv} filename="aws-estimate.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
      </div>
      <p className="text-xs text-text-tertiary">{t.notIncluded}</p>
    </div>
  );
}
