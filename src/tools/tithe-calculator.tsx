"use client";
// Tithe Calculator: a tenth (or any percentage you choose) of your income, from gross or take-home pay, per
// week, fortnight, month and year, plus any offerings above the tithe and an optional split between causes.
// Nothing leaves the browser; the last values are remembered on this device.
import { Info, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { pageLang } from "./_faith/format";
import { Note, useStored } from "./_christian/ui";

const PERIODS = ["week", "fortnight", "month", "year"] as const;
type Period = (typeof PERIODS)[number];
const PER_YEAR: Record<Period, number> = { week: 52, fortnight: 26, month: 12, year: 1 };

type State = { income: number | null; period: Period; basis: "gross" | "net"; gross: number | null; net: number | null; pct: number; offering: number; currency: string; split: { name: string; pct: number }[] };

export default function TitheCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, setS] = useStored<State>("nifkit:christian:tithe", { income: null, period: "month", basis: "gross", gross: null, net: null, pct: 10, offering: 0, currency: "", split: [] });
  const set = (p: Partial<State>) => setS({ ...s, ...p });

  const cur = s.currency.trim();
  const iso = /^[A-Za-z]{3}$/.test(cur);
  const money = (n: number) => {
    if (iso) {
      try {
        return new Intl.NumberFormat(lang, { style: "currency", currency: cur.toUpperCase(), maximumFractionDigits: 2 }).format(n);
      } catch {
        /* unknown code */
      }
    }
    const v = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
    return cur ? `${cur} ${v}` : v;
  };

  const income = (s.basis === "gross" ? s.gross : s.net) ?? 0;
  const yearly = income * PER_YEAR[s.period];
  const tithe = (yearly * s.pct) / 100;
  const offer = (yearly * s.offering) / 100;
  const total = tithe + offer;
  const per = (p: Period) => total / PER_YEAR[p];
  const splitSum = s.split.reduce((a, x) => a + x.pct, 0);

  const summary = PERIODS.map((p) => `${t["per_" + p]}: ${money(per(p))}`).join("\n");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented label={t.basis} showLabel value={s.basis} onChange={(v) => set({ basis: v })} options={[{ value: "gross", label: t.gross }, { value: "net", label: t.net }]} />
          <Segmented label={t.period} showLabel value={s.period} onChange={(v) => set({ period: v })} options={PERIODS.map((p) => ({ value: p, label: t["period_" + p] }))} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField label={s.basis === "gross" ? t.grossIncome : t.netIncome} value={s.basis === "gross" ? s.gross : s.net} onChange={(v) => set(s.basis === "gross" ? { gross: v } : { net: v })} min={0} allowEmpty placeholder="0" />
          <NumberField label={t.percent} value={s.pct} onChange={(v) => set({ pct: Math.min(100, Math.max(0, v ?? 0)) })} min={0} max={100} step={0.5} suffix="%" />
          <Input label={t.currency} value={s.currency} placeholder="USD" maxLength={8} onChange={(e) => set({ currency: e.target.value })} />
        </div>
        <NumberField label={t.offering} hint={t.offeringHint} value={s.offering} onChange={(v) => set({ offering: Math.min(100, Math.max(0, v ?? 0)) })} min={0} max={100} step={0.5} suffix="%" />
      </div>

      <section className="panel space-y-3" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-text-tertiary">{fmt(t.yourGiving, { period: t["per_" + s.period].toLowerCase() })}</p>
            <p className="text-3xl font-semibold text-text-primary">{money(per(s.period))}</p>
            <p className="text-sm text-text-secondary">{fmt(t.ofIncome, { pct: s.pct + s.offering, income: money(income) })}</p>
          </div>
          <CopyButton text={summary} c={c} />
        </div>
        <Stats>
          {PERIODS.map((p) => (
            <Stat key={p} label={t["per_" + p]} value={money(per(p))} hint={s.offering > 0 ? fmt(t.titheOnly, { x: money(tithe / PER_YEAR[p]) }) : undefined} />
          ))}
        </Stats>
        <p className="text-xs text-text-tertiary">{fmt(t.remaining, { x: money(yearly - total) })}</p>
      </section>

      <section className="panel space-y-3" aria-label={t.split}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.split}</h2>
          <Button type="button" size="sm" variant="secondary" onClick={() => set({ split: [...s.split, { name: "", pct: Math.max(0, 100 - splitSum) }] })} disabled={s.split.length >= 8}>
            <Plus size={15} aria-hidden="true" />
            {t.addCause}
          </Button>
        </div>
        {s.split.length === 0 && <p className="text-sm text-text-tertiary">{t.splitHint}</p>}
        {s.split.map((x, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1">
              <Input label={fmt(t.causeN, { n: i + 1 })} value={x.name} placeholder={t.causePh} maxLength={60} onChange={(e) => set({ split: s.split.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
            </div>
            <div className="w-28">
              <NumberField label={t.share} value={x.pct} onChange={(v) => set({ split: s.split.map((y, j) => (j === i ? { ...y, pct: Math.min(100, Math.max(0, v ?? 0)) } : y)) })} min={0} max={100} suffix="%" />
            </div>
            <p className="min-w-28 pb-2.5 text-sm text-text-primary">{money((per(s.period) * x.pct) / 100)}</p>
            <IconButton label={t.remove} onClick={() => set({ split: s.split.filter((_, j) => j !== i) })}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        {s.split.length > 0 && splitSum !== 100 && <p className="text-sm text-semantic-warning">{fmt(t.splitOff, { n: splitSum })}</p>}
      </section>

      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
