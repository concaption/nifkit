"use client";
// Maaser calculator: a tenth (maaser) or a fifth (chomesh) of income, a quick calculator, and a running ledger
// of income and giving that shows what is still owed. The ledger stays on this device and can be saved and
// restored as CSV. No ruling is made on what counts as income; the tool points to a rabbi for that.
import { useEffect, useMemo, useState } from "react";
import { Coins, Download, Heart, Plus, Trash2, Wallet } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { FileDrop, Field, Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { dateLabel, pageLang, toCsv } from "./_faith/format";
import { RabbiNote } from "./_jewish/ui";

type Entry = { id: string; date: string; kind: "income" | "giving"; amount: number; note: string };
const KEY = "nifkit:maaser:ledger";
type Settings = { rate: number; currency: string; basis: string };
const DEFAULTS: Settings = { rate: 10, currency: "USD", basis: "net" };
const CURRENCIES = ["USD", "ILS", "EUR", "GBP", "CAD", "AUD", "ZAR", "ARS", "BRL", "MXN", "CHF", "RUB", "UAH"];

/** Parse a CSV saved by this tool (date,kind,amount,note). Quoted fields with commas and "" are handled. */
function parseCsv(text: string): Entry[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  const out: Entry[] = [];
  for (const [date, kind, amount, note = ""] of rows) {
    const a = Number(amount);
    if (parseIsoDay(date ?? "") === null || !(kind === "income" || kind === "giving") || !Number.isFinite(a) || a <= 0) continue;
    out.push({ id: `${date}-${out.length}-${Math.random().toString(36).slice(2, 7)}`, date, kind, amount: a, note });
  }
  return out;
}

export default function MaaserCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("maaser-calculator", DEFAULTS);
  const [ledger, setLedgerRaw] = useState<Entry[]>([]);
  const [quick, setQuick] = useState<number | null>(1000);
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"income" | "giving">("income");
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    setDate(isoDay(todayIn()));
    try {
      setLedgerRaw(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    } catch {
      setLedgerRaw([]);
    }
  }, []);
  const setLedger = (next: Entry[]) => {
    const sorted = [...next].sort((a, b) => b.date.localeCompare(a.date));
    setLedgerRaw(sorted);
    try {
      localStorage.setItem(KEY, JSON.stringify(sorted));
    } catch {
      /* storage blocked: the ledger lasts for this visit */
    }
  };

  const rate = s.rate === 20 ? 20 : s.rate === 10 ? 10 : Math.max(1, Math.min(100, s.rate));
  const money = useMemo(() => {
    try {
      const f = new Intl.NumberFormat(lang, { style: "currency", currency: s.currency, maximumFractionDigits: 2 });
      return (n: number) => f.format(n);
    } catch {
      return (n: number) => n.toFixed(2);
    }
  }, [lang, s.currency]);
  const income = ledger.filter((e) => e.kind === "income").reduce((a, e) => a + e.amount, 0);
  const given = ledger.filter((e) => e.kind === "giving").reduce((a, e) => a + e.amount, 0);
  const owed = (income * rate) / 100;
  const balance = owed - given;

  const add = () => {
    if (!amount || amount <= 0 || parseIsoDay(date) === null) return;
    setLedger([...ledger, { id: `${Date.now()}`, date, kind, amount, note: note.trim() }]);
    setAmount(null);
    setNote("");
  };
  const exportCsv = () => download(toCsv([["date", "kind", "amount", "note"], ...ledger.map((e) => [e.date, e.kind, e.amount, e.note])]), `maaser-ledger-${isoDay(todayIn())}.csv`, "text/csv;charset=utf-8");
  const importCsv = async (files: File[]) => {
    const rows = parseCsv(await files[0].text());
    if (!rows.length) return setMsg(t.importNone);
    setLedger([...ledger, ...rows]);
    setMsg(fmt(t.imported, { n: String(rows.length) }));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.quick}>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Coins size={16} aria-hidden="true" />
            {t.quick}
          </h2>
          <div className="flex flex-wrap items-end gap-4">
            <NumberField className="w-48" label={t.amount} value={quick} min={0} step={0.01} onChange={setQuick} suffix={s.currency} />
            <div aria-live="polite">
              <p className="text-xs text-text-tertiary">{fmt(t.percentOf, { p: String(rate) })}</p>
              <p className="text-3xl font-semibold tabular-nums text-text-primary">{money(((quick ?? 0) * rate) / 100)}</p>
            </div>
          </div>
        </section>

        <Stats className="lg:grid-cols-4">
          <Stat label={t.totalIncome} value={money(income)} />
          <Stat label={fmt(t.owedLabel, { p: String(rate) })} value={money(owed)} />
          <Stat label={t.totalGiven} value={money(given)} />
          <Stat label={balance >= 0 ? t.stillOwed : t.givenAhead} value={<span className={cn(balance > 0 ? "text-text-primary" : "text-brand-primary")}>{money(Math.abs(balance))}</span>} hint={balance < 0 ? t.aheadHint : undefined} live />
        </Stats>

        <section className="panel space-y-3" aria-label={t.ledger}>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Wallet size={16} aria-hidden="true" />
            {t.ledger}
          </h2>
          <Segmented
            label={t.entryKind}
            value={kind}
            onChange={setKind}
            options={[
              { value: "income", label: t.income },
              { value: "giving", label: t.giving },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-[11rem_10rem_minmax(0,1fr)_auto] sm:items-end">
            <DateInput label={t.date} value={date} onChange={(v) => v && setDate(v)} />
            <NumberField label={t.amount} value={amount} min={0} step={0.01} onChange={setAmount} allowEmpty suffix={s.currency} />
            <Field label={t.note} htmlFor="ms-note">
              <Input id="ms-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === "income" ? t.notePhIncome : t.notePhGiving} onKeyDown={(e) => e.key === "Enter" && add()} />
            </Field>
            <Button type="button" className="gap-1.5" onClick={add} disabled={!amount}>
              <Plus size={15} aria-hidden="true" />
              {t.add}
            </Button>
          </div>
          {ledger.length > 0 ? (
            <ul className="divide-y divide-border">
              {ledger.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    {e.kind === "giving" ? <Heart size={15} className="shrink-0 text-brand-primary" aria-hidden="true" /> : <Coins size={15} className="shrink-0 text-text-tertiary" aria-hidden="true" />}
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-text-primary">{e.note || (e.kind === "income" ? t.income : t.giving)}</span>
                      <span className="block text-xs text-text-tertiary">
                        {dateLabel(parseIsoDay(e.date)!, lang, "medium")} · {e.kind === "income" ? fmt(t.incomeLine, { v: money((e.amount * rate) / 100) }) : t.giving}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className={cn("tabular-nums text-sm", e.kind === "giving" ? "text-brand-primary" : "text-text-primary")}>
                      {e.kind === "giving" ? "-" : "+"}
                      {money(e.amount)}
                    </span>
                    <IconButton label={t.remove} onClick={() => setLedger(ledger.filter((x) => x.id !== e.id))}>
                      <Trash2 size={15} />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-tertiary">{t.empty}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv} disabled={!ledger.length}>
              <Download size={15} aria-hidden="true" />
              {t.saveCsv}
            </Button>
            {ledger.length > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => window.confirm(t.clearConfirm) && setLedger([])}>
                {t.clear}
              </Button>
            )}
          </div>
          <FileDrop accept=".csv,text/csv" onFiles={importCsv} c={c} hint={t.importHint} compact />
          {msg && (
            <p className="text-sm text-text-secondary" aria-live="polite">
              {msg}
            </p>
          )}
        </section>
        <RabbiNote>{s.basis === "net" ? t.rabbiNet : t.rabbiGross}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.rate}>
          <Select
            label={t.rate}
            value={String(rate)}
            onChange={(v) => set({ rate: +v })}
            options={[
              { value: "10", label: t.rate10, description: t.rate10Hint },
              { value: "20", label: t.rate20, description: t.rate20Hint },
              ...(rate !== 10 && rate !== 20 ? [{ value: String(rate), label: `${rate}%` }] : []),
            ]}
            searchable={false}
          />
          <NumberField label={t.customRate} value={rate} min={1} max={100} suffix="%" onChange={(v) => set({ rate: Math.max(1, Math.min(100, v ?? 10)) })} />
          <Select
            label={t.basis}
            value={s.basis}
            onChange={(v) => set({ basis: v })}
            options={[
              { value: "net", label: t.basisNet, description: t.basisNetHint },
              { value: "gross", label: t.basisGross, description: t.basisGrossHint },
            ]}
            searchable={false}
          />
        </Group>
        <Group title={t.display}>
          <Select label={t.currency} value={s.currency} onChange={(v) => set({ currency: v })} options={CURRENCIES.map((x) => ({ value: x, label: x }))} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
