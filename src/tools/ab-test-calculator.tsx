"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";

// Standard normal CDF (Abramowitz-Stegun 7.1.26 via erf) and inverse (Acklam's rational approximation).
function erf(x: number) {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
const cdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function inv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -inv(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Per-variant sample size to detect p1 -> p2 with a two-sided (or one-sided) two-proportion z-test. */
function sampleSize(p1: number, p2: number, alpha: number, power: number, sides: 1 | 2) {
  if (p1 <= 0 || p1 >= 1 || p2 <= 0 || p2 >= 1 || p1 === p2) return NaN;
  const za = inv(1 - alpha / sides);
  const zb = inv(power);
  const pbar = (p1 + p2) / 2;
  const n = (za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
  return Math.ceil(n);
}

const pct = (v: number, d = 2) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : "-");

export default function AbTestCalculator({ t }: ToolProps) {
  const [mode, setMode] = useState<"test" | "size">("test");
  const [aN, setAN] = useState<number | null>(1000);
  const [aX, setAX] = useState<number | null>(32);
  const [bN, setBN] = useState<number | null>(1000);
  const [bX, setBX] = useState<number | null>(51);
  const [conf, setConf] = useState<"90" | "95" | "99">("95");
  const [sides, setSides] = useState<"2" | "1">("2");
  const [metric, setMetric] = useState<"replies" | "opens" | "meetings">("replies");
  // Sample-size planner.
  const [base, setBase] = useState<number | null>(3);
  const [mde, setMde] = useState<number | null>(30);
  const [mdeMode, setMdeMode] = useState<"rel" | "abs">("rel");
  const [power, setPower] = useState<"80" | "90">("80");
  const [daily, setDaily] = useState<number | null>(200);

  const alpha = 1 - Number(conf) / 100;
  const s = Number(sides) as 1 | 2;

  const test = useMemo(() => {
    const n1 = aN ?? 0, x1 = Math.min(aX ?? 0, n1), n2 = bN ?? 0, x2 = Math.min(bX ?? 0, n2);
    if (!n1 || !n2) return null;
    const p1 = x1 / n1, p2 = x2 / n2;
    const pool = (x1 + x2) / (n1 + n2);
    const se = Math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2));
    const z = se ? (p2 - p1) / se : 0;
    const p = s === 2 ? 2 * (1 - cdf(Math.abs(z))) : 1 - cdf(z);
    const seDiff = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
    const zc = inv(1 - alpha / 2);
    const lift = p1 ? (p2 - p1) / p1 : NaN;
    const need = sampleSize(p1 || 0.0001, p2 || 0.0001, alpha, 0.8, s);
    const small = x1 < 5 || x2 < 5 || n1 - x1 < 5 || n2 - x2 < 5;
    return { p1, p2, z, p, lift, diff: p2 - p1, lo: p2 - p1 - zc * seDiff, hi: p2 - p1 + zc * seDiff, sig: p < alpha, need, n1, n2, small, winner: p2 > p1 ? "B" : p2 < p1 ? "A" : "" };
  }, [aN, aX, bN, bX, alpha, s]);

  const plan = useMemo(() => {
    const p1 = (base ?? 0) / 100;
    const p2 = mdeMode === "rel" ? p1 * (1 + (mde ?? 0) / 100) : p1 + (mde ?? 0) / 100;
    const n = sampleSize(p1, p2, alpha, Number(power) / 100, s);
    const days = daily && Number.isFinite(n) ? Math.ceil((n * 2) / daily) : NaN;
    return { p1, p2, n, days };
  }, [base, mde, mdeMode, alpha, power, s, daily]);

  const m = t[`m_${metric}`];
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "test", label: t.modeTest },
            { value: "size", label: t.modeSize },
          ]}
        />
        <Segmented label={t.confidence} showLabel value={conf} onChange={setConf} options={["90", "95", "99"].map((v) => ({ value: v as "90" | "95" | "99", label: `${v}%` }))} />
        <Segmented
          label={t.sides}
          showLabel
          value={sides}
          onChange={setSides}
          options={[
            { value: "2", label: t.twoSided },
            { value: "1", label: t.oneSided },
          ]}
        />
        {mode === "test" && (
          <Segmented
            label={t.metric}
            showLabel
            value={metric}
            onChange={setMetric}
            options={[
              { value: "replies", label: t.m_replies },
              { value: "opens", label: t.m_opens },
              { value: "meetings", label: t.m_meetings },
            ]}
          />
        )}
      </Controls>

      {mode === "test" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["A", aN, setAN, aX, setAX],
                ["B", bN, setBN, bX, setBX],
              ] as const
            ).map(([k, n, setN, x, setX]) => (
              <Panel key={k} className="space-y-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                  {fmt(t.variant, { v: k })}
                  {test?.sig && test.winner === k && <Badge variant="success">{t.winner}</Badge>}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label={t.sent} value={n} onChange={setN} min={0} max={100_000_000} />
                  <NumberField label={m} value={x} onChange={setX} min={0} max={100_000_000} />
                </div>
                <p className="text-sm text-text-secondary">{fmt(t.rate, { metric: m.toLowerCase(), rate: pct(k === "A" ? test?.p1 ?? NaN : test?.p2 ?? NaN) })}</p>
              </Panel>
            ))}
          </div>
          {test && (
            <>
              <Panel aria-live="polite" className="space-y-1">
                <p className={test.sig ? "text-lg font-semibold text-semantic-success" : "text-lg font-semibold text-text-primary"}>
                  {test.sig ? fmt(t.sigYes, { v: test.winner, conf }) : t.sigNo}
                </p>
                <p className="text-sm text-text-secondary">{test.sig ? fmt(t.sigYesSub, { p: test.p.toFixed(4) }) : fmt(t.sigNoSub, { p: test.p.toFixed(4), conf })}</p>
                {test.small && <p className="text-sm text-semantic-warning">{t.smallWarn}</p>}
              </Panel>
              <Stats>
                <Stat label={t.lift} value={Number.isFinite(test.lift) ? `${test.lift >= 0 ? "+" : ""}${(test.lift * 100).toFixed(1)}%` : "-"} hint={t.liftHint} />
                <Stat label={t.diff} value={`${test.diff >= 0 ? "+" : ""}${(test.diff * 100).toFixed(2)} pp`} hint={fmt(t.ci, { lo: (test.lo * 100).toFixed(2), hi: (test.hi * 100).toFixed(2), conf })} />
                <Stat label={t.pvalue} value={test.p < 0.0001 ? "< 0.0001" : test.p.toFixed(4)} hint={`z = ${test.z.toFixed(2)}`} />
                <Stat label={t.needed} value={Number.isFinite(test.need) ? test.need.toLocaleString() : "-"} hint={t.neededHint} />
              </Stats>
            </>
          )}
        </>
      ) : (
        <>
          <Controls>
            <NumberField label={t.baseline} value={base} onChange={setBase} min={0.01} max={99} step={0.1} suffix="%" className="w-36" />
            <Segmented
              label={t.mdeType}
              showLabel
              value={mdeMode}
              onChange={setMdeMode}
              options={[
                { value: "rel", label: t.relative },
                { value: "abs", label: t.absolute },
              ]}
            />
            <NumberField label={mdeMode === "rel" ? t.mdeRel : t.mdeAbs} value={mde} onChange={setMde} min={0.1} max={1000} step={mdeMode === "rel" ? 5 : 0.1} suffix={mdeMode === "rel" ? "%" : "pp"} className="w-40" />
            <Segmented label={t.power} showLabel value={power} onChange={setPower} options={["80", "90"].map((v) => ({ value: v as "80" | "90", label: `${v}%` }))} />
            <NumberField label={t.daily} value={daily} onChange={setDaily} min={1} max={10_000_000} step={50} allowEmpty className="w-36" />
          </Controls>
          <Stats>
            <Stat label={t.perVariant} value={Number.isFinite(plan.n) ? plan.n.toLocaleString() : "-"} live />
            <Stat label={t.total} value={Number.isFinite(plan.n) ? (plan.n * 2).toLocaleString() : "-"} />
            <Stat label={t.target} value={`${pct(plan.p1)} -> ${pct(plan.p2)}`} />
            <Stat label={t.days} value={Number.isFinite(plan.days) ? plan.days.toLocaleString() : "-"} hint={t.daysHint} />
          </Stats>
          <Panel>
            <p className="text-sm text-text-secondary">{fmt(t.planLine, { n: Number.isFinite(plan.n) ? plan.n.toLocaleString() : "-", from: pct(plan.p1), to: pct(plan.p2), conf, power })}</p>
          </Panel>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
