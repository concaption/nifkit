"use client";
// Islamic inheritance (mirath / fara'id) calculator: enter the estate and the surviving relatives, pick
// the school (Hanafi, Maliki, Shafi'i, Hanbali) and see each heir's fixed share, residue, exclusions,
// 'awl and radd as exact fractions and amounts, with the reason for each. Educational, not a fatwa.
import { useMemo } from "react";
import { Info, Scale } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { pageLang } from "./_faith/format";
import { HEIR_KEYS, NO_HEIRS, SINGLE, distribute, netEstate, type HeirKey, type School } from "./_islamic-2/inheritance";
import { str, val } from "./_islamic-2/rational";

const GROUPS: { id: string; keys: HeirKey[] }[] = [
  { id: "gSpouse", keys: ["husband", "wives"] },
  { id: "gParents", keys: ["father", "mother", "grandfather", "gmPaternal", "gmMaternal"] },
  { id: "gChildren", keys: ["sons", "daughters", "grandsons", "granddaughters"] },
  { id: "gSiblings", keys: ["fullBrothers", "fullSisters", "patBrothers", "patSisters", "matBrothers", "matSisters"] },
  { id: "gOther", keys: ["fullNephews", "patNephews", "fullUncles", "patUncles", "fullCousins", "patCousins"] },
];
type S = { currency: string; gross: number; funeral: number; debts: number; bequest: number; deceased: "male" | "female"; school: School; raddMS: boolean; heirs: Record<HeirKey, number> };
const DEF: S = { currency: "", gross: 0, funeral: 0, debts: 0, bequest: 0, deceased: "male", school: "hanafi", raddMS: true, heirs: { ...NO_HEIRS } };

export default function IslamicInheritanceCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("islamic-inheritance-calculator", DEF);
  const heirs = useMemo(() => ({ ...NO_HEIRS, ...s.heirs, ...(s.deceased === "male" ? { husband: 0 } : { wives: 0 }) }), [s.heirs, s.deceased]);
  const r = useMemo(() => distribute(heirs, { school: s.school, raddMS: s.raddMS }), [heirs, s.school, s.raddMS]);
  const est = netEstate(s.gross, s.funeral, s.debts, s.bequest);
  const nf = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const money = (n: number) => (s.currency.trim() ? `${nf.format(n)} ${s.currency.trim()}` : nf.format(n));
  const pct = (x: number) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(x * 100)}%`;
  const setHeir = (k: HeirKey, v: number) => set({ heirs: { ...s.heirs, [k]: Math.max(0, Math.min(k === "wives" ? 4 : 99, Math.round(v))) } });
  const heirsOn = HEIR_KEYS.some((k) => heirs[k] > 0);
  const sharing = r.rows.filter((x) => x.share.n > 0);
  const excluded = r.rows.filter((x) => x.share.n === 0);
  const name = (k: HeirKey, n: number) => fmt(t[`h_${k}`], { n });
  const why = (x: (typeof r.rows)[number]) => (x.excludedBy ? fmt(t.exBy, { who: t[`ex_${x.excludedBy}`] ?? t[`l_${x.excludedBy}`] ?? x.excludedBy }) : t[`b_${x.basis}`]);
  const summary = [
    `${t.netEstate}: ${money(est.net)} (${t[`s_${s.school}`]})`,
    ...sharing.map((x) => `${name(x.key, x.count)}: ${str(x.share)} = ${money(val(x.share) * est.net)}${x.count > 1 ? ` (${t.each} ${money(val(x.each) * est.net)})` : ""}`),
    ...(r.unallocated.n ? [`${t.unallocated}: ${str(r.unallocated)} = ${money(val(r.unallocated) * est.net)}`] : []),
  ].join("\n");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.estate}>
          <h2 className="text-sm font-semibold text-text-primary">{t.estate}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label={t.currency} value={s.currency} placeholder="USD" maxLength={8} onChange={(e) => set({ currency: e.target.value })} />
            <NumberField label={t.gross} hint={t.grossHint} value={s.gross} min={0} onChange={(v) => set({ gross: Math.max(0, v ?? 0) })} />
            <NumberField label={t.funeral} value={s.funeral} min={0} onChange={(v) => set({ funeral: Math.max(0, v ?? 0) })} />
            <NumberField label={t.debts} hint={t.debtsHint} value={s.debts} min={0} onChange={(v) => set({ debts: Math.max(0, v ?? 0) })} />
            <NumberField label={t.bequest} hint={t.bequestHint} value={s.bequest} min={0} onChange={(v) => set({ bequest: Math.max(0, v ?? 0) })} />
          </div>
          {est.capped && <p className="text-xs text-semantic-warning">{fmt(t.bequestCapped, { v: money(est.will) })}</p>}
        </section>

        <section className="panel space-y-4" aria-label={t.heirs}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.heirs}</h2>
            <Segmented
              label={t.deceased}
              showLabel
              value={s.deceased}
              onChange={(v) => set({ deceased: v })}
              options={[
                { value: "male", label: t.male },
                { value: "female", label: t.female },
              ]}
            />
          </div>
          {GROUPS.map((g) => (
            <fieldset key={g.id} className="space-y-2">
              <legend className="text-xs font-medium uppercase tracking-wide text-text-tertiary">{t[g.id]}</legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {g.keys
                  .filter((k) => !(k === "husband" && s.deceased === "male") && !(k === "wives" && s.deceased === "female"))
                  .map((k) =>
                    SINGLE.includes(k) ? (
                      <Toggle key={k} label={t[`l_${k}`]} v={heirs[k] > 0} set={(v) => setHeir(k, v ? 1 : 0)} />
                    ) : (
                      <NumberField key={k} label={t[`l_${k}`]} value={heirs[k]} min={0} max={k === "wives" ? 4 : 99} onChange={(v) => setHeir(k, v ?? 0)} />
                    ),
                  )}
              </div>
            </fieldset>
          ))}
          <p className="text-xs text-text-tertiary">{t.aliveNote}</p>
        </section>

        <section className="panel space-y-3" aria-label={t.result} aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{fmt(t.resultTitle, { school: t[`s_${s.school}`] })}</h2>
            {heirsOn && <CopyButton text={summary} c={c} />}
          </div>
          <Stats>
            <Stat label={t.netEstate} value={money(est.net)} hint={t.netHint} />
            <Stat label={t.base} value={heirsOn ? String(r.base) : "-"} hint={t.baseHint} />
          </Stats>
          {!heirsOn ? (
            <p className="text-sm text-text-tertiary">{t.addHeirs}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-text-tertiary">
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t.heir}</th>
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t.share}</th>
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t.amount}</th>
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t.eachCol}</th>
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t.reason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sharing.map((x) => (
                      <tr key={x.key} className="border-b border-border last:border-0">
                        <td className="px-2 py-1.5 font-medium text-text-primary">{name(x.key, x.count)}</td>
                        <td className="px-2 py-1.5 tabular-nums text-text-primary">
                          {str(x.share)} <span className="text-xs text-text-tertiary">{pct(val(x.share))}</span>
                          {str(x.nominal) !== str(x.share) && x.nominal.n > 0 && <span className="block text-xs text-text-tertiary">{fmt(t.nominal, { f: str(x.nominal) })}</span>}
                        </td>
                        <td className="px-2 py-1.5 tabular-nums text-text-secondary">{money(val(x.share) * est.net)}</td>
                        <td className="px-2 py-1.5 tabular-nums text-text-secondary">{x.count > 1 ? `${str(x.each)} · ${money(val(x.each) * est.net)}` : "-"}</td>
                        <td className="px-2 py-1.5 text-xs text-text-secondary">{why(x)}</td>
                      </tr>
                    ))}
                    {r.unallocated.n > 0 && (
                      <tr className="border-b border-border last:border-0">
                        <td className="px-2 py-1.5 font-medium text-semantic-warning">{t.unallocated}</td>
                        <td className="px-2 py-1.5 tabular-nums">{str(r.unallocated)}</td>
                        <td className="px-2 py-1.5 tabular-nums">{money(val(r.unallocated) * est.net)}</td>
                        <td className="px-2 py-1.5">-</td>
                        <td className="px-2 py-1.5 text-xs text-text-secondary">{t.unallocatedHint}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {!!excluded.length && (
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-text-primary">{t.excludedTitle}</h3>
                  <ul className="space-y-0.5 text-xs text-text-secondary">
                    {excluded.map((x) => (
                      <li key={x.key}>
                        <span className="font-medium text-text-primary">{name(x.key, x.count)}</span>: {why(x)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!!r.cases.length && (
                <ul className="space-y-1">
                  {r.cases.map((k) => (
                    <li key={k} className={"subpanel p-2 text-xs text-text-secondary"}>
                      <span className="font-semibold text-text-primary">{t[`c_${k}`]}</span> {t[`c_${k}Hint`]}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
        <Note icon={<Scale size={15} />}>{t.scholarNote}</Note>
        <Note icon={<Info size={15} />}>{t.scopeNote}</Note>
      </div>

      <SettingsPanel title={t.rules} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.school}>
          <Select
            label={t.school}
            value={s.school}
            onChange={(v) => set({ school: v as School })}
            options={(["hanafi", "maliki", "shafii", "hanbali"] as School[]).map((k) => ({ value: k, label: t[`s_${k}`], description: t[`s_${k}Hint`] }))}
            searchable={false}
          />
          {(s.school === "maliki" || s.school === "shafii") && <Toggle label={t.raddMS} hint={t.raddMSHint} v={s.raddMS} set={(v) => set({ raddMS: v })} />}
        </Group>
        <Group title={t.clear}>
          <button type="button" className="rounded-sm text-sm text-brand-primary underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => set({ heirs: { ...NO_HEIRS } })}>
            {t.clearHeirs}
          </button>
        </Group>
      </SettingsPanel>
    </div>
  );
}
