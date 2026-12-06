"use client";
// Zakat calculator: cash, gold (by karat), silver, investments, business stock and money owed to you,
// minus debts due now, compared with the nisab by gold (85 g) or silver (595 g) as the user chooses.
// The user types today's gold and silver prices (no stale built-in rates, nothing fetched).
import { useMemo } from "react";
import { Info, Scale } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { pageLang } from "./_faith/format";
import { KARATS, NISAB_GOLD_G, NISAB_SILVER_G, RATE_SOLAR, zakat } from "./_islamic-2/zakat";

const D = {
  currency: "",
  cash: 0, bank: 0, g24: 0, g22: 0, g21: 0, g18: 0, g14: 0, jewellery: 0, jewelleryKarat: 22,
  silver: 0, investments: 0, business: 0, receivables: 0, other: 0, debts: 0,
  goldPrice: 0, silverPrice: 0,
  nisab: "silver" as "gold" | "silver", includeJewellery: true, solar: false,
};

export default function ZakatCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("zakat-calculator", D);
  const r = useMemo(
    () => zakat({ ...s, gold: { 24: s.g24, 22: s.g22, 21: s.g21, 18: s.g18, 14: s.g14 } }),
    [s],
  );
  const money = (n: number) => {
    const cur = s.currency.trim();
    const v = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(n);
    return cur ? `${v} ${cur}` : v;
  };
  const numF = (k: keyof typeof D, label: string, hint?: string, suffix?: string) => (
    <NumberField label={label} hint={hint} value={s[k] as number} min={0} step={k.startsWith("g") || k === "silver" || k === "jewellery" ? 0.1 : 1} suffix={suffix} onChange={(v) => set({ [k]: Math.max(0, v ?? 0) } as Partial<typeof D>)} />
  );
  const summary = [
    `${t.assets}: ${money(r.assets)}`,
    `${t.debts}: ${money(s.debts)}`,
    `${t.net}: ${money(r.net)}`,
    `${t.nisab} (${s.nisab === "gold" ? t.nisabGold : t.nisabSilver}): ${money(r.nisab)}`,
    `${t.zakatDue}: ${money(r.zakat)} (${(r.rate * 100).toFixed(3).replace(/0+$/, "")}%)`,
  ].join("\n");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.prices}>
          <h2 className="text-sm font-semibold text-text-primary">{t.prices}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label={t.currency} value={s.currency} placeholder="USD" maxLength={8} onChange={(e) => set({ currency: e.target.value })} />
            {numF("goldPrice", t.goldPrice, t.goldPriceHint)}
            {numF("silverPrice", t.silverPrice, t.silverPriceHint)}
          </div>
          {!r.priced && <p className="text-xs text-semantic-warning">{s.nisab === "gold" ? t.needGoldPrice : t.needSilverPrice}</p>}
        </section>

        <section className="panel space-y-3" aria-label={t.cashSection}>
          <h2 className="text-sm font-semibold text-text-primary">{t.cashSection}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {numF("cash", t.cash)}
            {numF("bank", t.bank, t.bankHint)}
          </div>
        </section>

        <section className="panel space-y-3" aria-label={t.goldSection}>
          <h2 className="text-sm font-semibold text-text-primary">{t.goldSection}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {KARATS.map((k) => (
              <div key={k}>{numF(`g${k}` as keyof typeof D, fmt(t.goldKarat, { k }), undefined, "g")}</div>
            ))}
            {numF("silver", t.silver, t.silverHint, "g")}
          </div>
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            {numF("jewellery", t.jewellery, t.jewelleryHint, "g")}
            <Select label={t.jewelleryKarat} value={String(s.jewelleryKarat)} onChange={(v) => set({ jewelleryKarat: +v })} options={KARATS.map((k) => ({ value: String(k), label: fmt(t.karat, { k }) }))} searchable={false} />
          </div>
        </section>

        <section className="panel space-y-3" aria-label={t.otherSection}>
          <h2 className="text-sm font-semibold text-text-primary">{t.otherSection}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {numF("investments", t.investments, t.investmentsHint)}
            {numF("business", t.business, t.businessHint)}
            {numF("receivables", t.receivables, t.receivablesHint)}
            {numF("other", t.other, t.otherHint)}
          </div>
        </section>

        <section className="panel space-y-3" aria-label={t.debtsSection}>
          <h2 className="text-sm font-semibold text-text-primary">{t.debtsSection}</h2>
          {numF("debts", t.debts, t.debtsHint)}
        </section>

        <section className={cn("panel space-y-3", r.due && "border-brand-primary")} aria-label={t.result} aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.result}</h2>
            <CopyButton text={summary} c={c} />
          </div>
          <Stats>
            <Stat label={t.assets} value={money(r.assets)} />
            <Stat label={t.net} value={money(r.net)} hint={fmt(t.afterDebts, { v: money(s.debts) })} />
            <Stat label={t.nisab} value={r.priced ? money(r.nisab) : "-"} hint={s.nisab === "gold" ? fmt(t.nisabGoldHint, { g: NISAB_GOLD_G }) : fmt(t.nisabSilverHint, { g: NISAB_SILVER_G })} />
            <Stat label={t.zakatDue} value={money(r.zakat)} hint={fmt(t.rateHint, { r: (r.rate * 100).toFixed(3).replace(/0+$/, "") })} />
          </Stats>
          <p className="text-sm text-text-secondary">{!r.priced ? t.statusNoPrice : r.due ? t.statusDue : r.net > 0 ? t.statusBelow : t.statusNothing}</p>
          {r.goldGrams > 0 && <p className="text-xs text-text-tertiary">{fmt(t.pureGold, { g: new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(r.goldGrams), v: money(r.goldValue) })}</p>}
        </section>

        <Note icon={<Info size={15} />}>{t.hawlNote}</Note>
        <Note icon={<Scale size={15} />}>{t.scholarNote}</Note>
      </div>

      <SettingsPanel title={t.rules} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.nisab}>
          <Select
            label={t.nisabBasis}
            value={s.nisab}
            onChange={(v) => set({ nisab: v as "gold" | "silver" })}
            options={[
              { value: "silver", label: fmt(t.nisabSilverOpt, { g: NISAB_SILVER_G }) },
              { value: "gold", label: fmt(t.nisabGoldOpt, { g: NISAB_GOLD_G }) },
            ]}
            searchable={false}
          />
          <p className="text-xs text-text-tertiary">{t.nisabExplain}</p>
        </Group>
        <Group title={t.jewelleryRule}>
          <Toggle label={t.includeJewellery} hint={t.includeJewelleryHint} v={s.includeJewellery} set={(v) => set({ includeJewellery: v })} />
        </Group>
        <Group title={t.yearRule}>
          <Toggle label={t.solar} hint={fmt(t.solarHint, { r: (RATE_SOLAR * 100).toFixed(3) })} v={s.solar} set={(v) => set({ solar: v })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
