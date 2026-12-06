"use client";
// Dasvandh calculator: the tenth (or a chosen share) of earnings set aside for giving, on gross or net
// income, plus a running ledger typed as lines ("2026-11-01 salary 3200") of earnings and of what has been
// given, with the balance still to give. Kept on this device; CSV export.
import { Info } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { DownloadButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useStoredSettings } from "./_pdf-3/settings";
import { pageLang, toCsv } from "./_faith/format";

const CURRENCIES = ["USD", "CAD", "GBP", "EUR", "INR", "AUD", "NZD", "PKR", "MYR", "SGD", "AED", "KES"];

type Line = { date: string; note: string; amount: number };
/** One entry per line: an optional ISO date, a note, and the last number on the line as the amount. */
function parseLines(s: string): { lines: Line[]; bad: number[] } {
  const lines: Line[] = [];
  const bad: number[] = [];
  s.split("\n").forEach((raw, i) => {
    const l = raw.trim();
    if (!l) return;
    const nums = l.match(/-?\d[\d,]*(?:\.\d+)?/g);
    const date = /^\d{4}-\d{2}-\d{2}/.exec(l)?.[0] ?? "";
    const rest = date ? l.slice(date.length) : l;
    const m = rest.match(/-?\d[\d,]*(?:\.\d+)?(?!.*\d)/);
    if (!nums || !m) return void bad.push(i + 1);
    const amount = Number(m[0].replace(/,/g, ""));
    if (!Number.isFinite(amount)) return void bad.push(i + 1);
    lines.push({ date, note: rest.replace(m[0], "").replace(/[;,:\s]+/g, " ").trim(), amount });
  });
  return { lines, bad };
}

export default function DasvandhCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, update] = useStoredSettings("dasvandh-calculator", { currency: "USD", pct: 10, basis: "gross", income: 0, expenses: 0, earned: "", given: "" });
  const money = (n: number) => {
    try {
      return new Intl.NumberFormat(lang, { style: "currency", currency: s.currency, maximumFractionDigits: 2 }).format(n);
    } catch {
      return n.toFixed(2);
    }
  };
  const pct = Math.min(Math.max(s.pct, 0), 100);
  const base = s.basis === "net" ? Math.max(s.income - s.expenses, 0) : s.income;
  const quick = (base * pct) / 100;
  const earned = parseLines(s.earned);
  const given = parseLines(s.given);
  const totalEarned = earned.lines.reduce((a, l) => a + l.amount, 0);
  const totalGiven = given.lines.reduce((a, l) => a + l.amount, 0);
  const due = (totalEarned * pct) / 100;
  const balance = due - totalGiven;
  const csv = toCsv([["type", "date", "note", "amount", "currency"], ...earned.lines.map((l) => ["earned", l.date, l.note, l.amount, s.currency]), ...given.lines.map((l) => ["given", l.date, l.note, l.amount, s.currency])]);

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.settings}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-32">
            <Select label={t.currency} value={s.currency} onChange={(v) => update({ currency: v })} options={CURRENCIES.map((x) => ({ value: x, label: x }))} />
          </div>
          <div className="w-28">
            <NumberField label={t.share} value={s.pct} min={0} max={100} step={0.5} onChange={(v) => v !== null && update({ pct: v })} />
          </div>
          <Segmented
            label={t.basis}
            showLabel
            value={s.basis as "gross" | "net"}
            onChange={(v) => update({ basis: v })}
            options={[
              { value: "gross", label: t.gross },
              { value: "net", label: t.net },
            ]}
          />
        </div>
      </section>

      <section className="panel space-y-3" aria-label={t.quickTitle}>
        <h2 className="text-sm font-semibold text-text-primary">{t.quickTitle}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <NumberField label={t.income} value={s.income} min={0} onChange={(v) => update({ income: v ?? 0 })} />
          </div>
          {s.basis === "net" && (
            <div className="w-44">
              <NumberField label={t.expenses} value={s.expenses} min={0} onChange={(v) => update({ expenses: v ?? 0 })} />
            </div>
          )}
        </div>
        <p className="text-lg text-text-primary" aria-live="polite">
          {fmt(t.quickResult, { pct: pct.toString(), amount: money(quick) })}
        </p>
      </section>

      <section className="panel space-y-3" aria-label={t.ledgerTitle}>
        <h2 className="text-sm font-semibold text-text-primary">{t.ledgerTitle}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <Textarea label={t.earnedLabel} value={s.earned} onChange={(e) => update({ earned: e.target.value })} rows={7} placeholder={t.earnedPlaceholder} spellCheck={false} />
            {earned.bad.length > 0 && <p className="mt-1 text-xs text-semantic-warning">{fmt(t.badLines, { lines: earned.bad.join(", ") })}</p>}
          </div>
          <div>
            <Textarea label={t.givenLabel} value={s.given} onChange={(e) => update({ given: e.target.value })} rows={7} placeholder={t.givenPlaceholder} spellCheck={false} />
            {given.bad.length > 0 && <p className="mt-1 text-xs text-semantic-warning">{fmt(t.badLines, { lines: given.bad.join(", ") })}</p>}
          </div>
        </div>
        <Stats>
          <Stat label={t.totalEarned} value={money(totalEarned)} />
          <Stat label={fmt(t.dueLabel, { pct: pct.toString() })} value={money(due)} />
          <Stat label={t.totalGiven} value={money(totalGiven)} />
          <Stat label={balance >= 0 ? t.remaining : t.aheadBy} value={money(Math.abs(balance))} live />
        </Stats>
        <div className="flex">
          <DownloadButton data={csv} filename="dasvandh-ledger.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
        </div>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
