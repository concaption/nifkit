"use client";
// Fidya and kaffarah calculator: the cost of feeding the poor for fasts that cannot be made up (fidya),
// for a deliberately broken Ramadan fast (kaffarah: 60 people) and for a broken oath (10 people), with
// the food measure set by school (Hanafi half sa' or the majority's one mudd) or a local per-person rate.
import { Info, Scale } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { CopyButton, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { pageLang } from "./_faith/format";

type Kind = "fidya" | "kaffarah" | "oath";
type Basis = "hanafi" | "mudd" | "rate";
type S = { kind: Kind; basis: Basis; currency: string; kgPrice: number; hanafiKg: number; muddKg: number; rate: number; days: number; breaches: number; oaths: number };
const DEF: S = { kind: "fidya", basis: "rate", currency: "", kgPrice: 0, hanafiKg: 1.63, muddKg: 0.51, rate: 0, days: 1, breaches: 1, oaths: 1 };
const PEOPLE: Record<Kind, number> = { fidya: 1, kaffarah: 60, oath: 10 };

export default function FidyaKaffarahCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("fidya-kaffarah-calculator", DEF);
  const kg = s.basis === "hanafi" ? s.hanafiKg : s.basis === "mudd" ? s.muddKg : 0;
  const perPerson = s.basis === "rate" ? s.rate : kg * s.kgPrice;
  const units = s.kind === "fidya" ? s.days : s.kind === "kaffarah" ? s.breaches : s.oaths;
  const people = PEOPLE[s.kind] * units;
  const total = perPerson * people;
  const food = kg * people;
  const nf = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const nk = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const money = (n: number) => (s.currency.trim() ? `${nf.format(n)} ${s.currency.trim()}` : nf.format(n));
  const priced = perPerson > 0;
  const summary = [
    t[`k_${s.kind}`],
    fmt(t[`count_${s.kind}`], { n: nk.format(units) }),
    `${t.people}: ${nk.format(people)}`,
    ...(kg ? [`${t.food}: ${nk.format(food)} kg`] : []),
    `${t.perPerson}: ${money(perPerson)}`,
    `${t.total}: ${money(total)}`,
    `(${t[`basis_${s.basis}`]})`,
  ].join("\n");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <Tabs tabs={(["fidya", "kaffarah", "oath"] as Kind[]).map((k) => ({ id: k, label: t[`k_${k}`] }))} activeTab={s.kind} onChange={(id) => set({ kind: id as Kind })} />
        <section className="panel space-y-3" aria-label={t[`k_${s.kind}`]}>
          <p className="text-sm text-text-secondary">{t[`about_${s.kind}`]}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {s.kind === "fidya" && <NumberField label={t.days} hint={t.daysHint} value={s.days} min={0} max={10000} onChange={(v) => set({ days: Math.max(0, Math.round(v ?? 0)) })} />}
            {s.kind === "kaffarah" && <NumberField label={t.breaches} hint={t.breachesHint} value={s.breaches} min={0} max={1000} onChange={(v) => set({ breaches: Math.max(0, Math.round(v ?? 0)) })} />}
            {s.kind === "oath" && <NumberField label={t.oaths} value={s.oaths} min={0} max={1000} onChange={(v) => set({ oaths: Math.max(0, Math.round(v ?? 0)) })} />}
            <Input label={t.currency} value={s.currency} placeholder="USD" maxLength={8} onChange={(e) => set({ currency: e.target.value })} />
          </div>
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <Select
              label={t.basis}
              value={s.basis}
              onChange={(v) => set({ basis: v as Basis })}
              options={(["rate", "hanafi", "mudd"] as Basis[]).map((b) => ({ value: b, label: t[`basis_${b}`], description: t[`basis_${b}Hint`] }))}
              searchable={false}
            />
            {s.basis === "rate" ? (
              <NumberField label={t.rate} hint={t.rateHint} value={s.rate} min={0} step={0.5} onChange={(v) => set({ rate: Math.max(0, v ?? 0) })} />
            ) : (
              <NumberField label={t.kgPrice} hint={s.basis === "hanafi" ? t.kgPriceHanafi : t.kgPriceMudd} value={s.kgPrice} min={0} step={0.1} onChange={(v) => set({ kgPrice: Math.max(0, v ?? 0) })} />
            )}
          </div>
        </section>

        <section className="panel space-y-3" aria-label={t.result} aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.result}</h2>
            <CopyButton text={summary} c={c} />
          </div>
          <Stats>
            <Stat label={t.people} value={nk.format(people)} hint={t[`peopleHint_${s.kind}`]} />
            {kg > 0 && <Stat label={t.food} value={`${nk.format(food)} kg`} hint={fmt(t.foodHint, { kg: nk.format(kg) })} />}
            <Stat label={t.perPerson} value={priced ? money(perPerson) : "-"} />
            <Stat label={t.total} value={priced ? money(total) : "-"} />
          </Stats>
          {!priced && <p className="text-xs text-semantic-warning">{s.basis === "rate" ? t.needRate : t.needPrice}</p>}
          {s.kind !== "fidya" && <p className="text-sm text-text-secondary">{t[`order_${s.kind}`]}</p>}
        </section>
        <Note icon={<Info size={15} />}>{t[`school_${s.kind}`]}</Note>
        <Note icon={<Scale size={15} />}>{t.scholarNote}</Note>
      </div>
      <SettingsPanel title={t.measures} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.measures}>
          <NumberField label={t.hanafiKg} hint={t.hanafiKgHint} value={s.hanafiKg} min={0.5} max={5} step={0.01} suffix="kg" onChange={(v) => set({ hanafiKg: v ?? 1.63 })} />
          <NumberField label={t.muddKg} hint={t.muddKgHint} value={s.muddKg} min={0.3} max={2} step={0.01} suffix="kg" onChange={(v) => set({ muddKg: v ?? 0.51 })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
