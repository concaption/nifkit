"use client";
// Currency picker + Intl currency formatting shared by the finance-2 pack, and a small editable rows list.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { Plus, Trash2 } from "@/components/icons";
import { Num } from "../_finance/ui";

const KEY = "nifkit:finance-currency";
const FALLBACK = "USD EUR GBP INR PKR BDT JPY CNY AUD CAD CHF SEK NOK DKK NZD SGD HKD AED SAR QAR KWD EGP ZAR NGN KES TRY PLN BRL MXN KRW THB MYR IDR PHP VND LKR NPR".split(" ");

function allCodes(): string[] {
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    const list = f ? f("currency") : [];
    return list.length ? list : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

/**
 * Currency state for a money tool. `fixed` (e.g. "INR" for India-only schemes) is the default and is not overwritten
 * by the remembered choice; otherwise the last picked currency (per browser) or USD.
 */
export function useCurrency(fixed?: string) {
  const [code, setCode] = useState(fixed ?? "USD");
  useEffect(() => {
    if (fixed) return;
    try {
      const v = localStorage.getItem(KEY);
      if (v && /^[A-Z]{3}$/.test(v)) setCode(v);
    } catch {}
  }, [fixed]);
  const set = (v: string) => {
    setCode(v);
    if (!fixed)
      try {
        localStorage.setItem(KEY, v);
      } catch {}
  };
  const fmt = useMemo(() => moneyFormatter(code), [code]);
  return { code, setCode: set, m: fmt.m, m0: fmt.m0 };
}

export function moneyFormatter(code: string) {
  // Indian digit grouping (lakh, crore) for rupees when the page is in English.
  const lang = typeof navigator !== "undefined" ? navigator.language : undefined;
  const loc = code === "INR" && (!lang || lang.startsWith("en")) ? "en-IN" : undefined;
  let two: Intl.NumberFormat, zero: Intl.NumberFormat;
  try {
    two = new Intl.NumberFormat(loc, { style: "currency", currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    zero = new Intl.NumberFormat(loc, { style: "currency", currency: code, maximumFractionDigits: 0 });
  } catch {
    two = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    zero = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  }
  const m = (x: number) => (Number.isFinite(x) ? two.format(Math.abs(x) < 0.005 ? 0 : x) : "-");
  const m0 = (x: number) => (Number.isFinite(x) ? zero.format(Math.abs(x) < 0.5 ? 0 : x) : "-");
  return { m, m0 };
}

/** Searchable currency select with "USD - US Dollar" labels. */
export function CurrencySelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const options = useMemo(() => {
    let dn: Intl.DisplayNames | null = null;
    try {
      dn = new Intl.DisplayNames(undefined, { type: "currency" });
    } catch {}
    return allCodes().map((c) => {
      let name = "";
      try {
        name = dn?.of(c) ?? "";
      } catch {}
      return { value: c, label: name && name !== c ? `${c} - ${name}` : c };
    });
  }, []);
  return <Select label={label} options={options} value={value} onChange={onChange} searchable containerClassName="min-w-0" />;
}

/** Symbol of a currency for input prefixes ("$", "Rs", "EUR"...). */
export function currencySymbol(code: string): string {
  try {
    const p = new Intl.NumberFormat(undefined, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    return p.find((x) => x.type === "currency")?.value ?? code;
  } catch {
    return code;
  }
}

export type Row = { id: number; name: string; amount: string; group?: string };
let rowId = 1000;
export const newRow = (name = "", amount = "", group?: string): Row => ({ id: rowId++, name, amount, group });

/**
 * Editable list of name + amount rows with add / remove. `extra` renders an optional control per row (e.g. a category select).
 */
export function RowsEditor({
  rows,
  setRows,
  nameLabel,
  amountLabel,
  addLabel,
  removeLabel,
  prefix,
  extra,
  title,
}: {
  rows: Row[];
  setRows: (r: Row[]) => void;
  nameLabel: string;
  amountLabel: string;
  addLabel: string;
  removeLabel: string;
  prefix?: ReactNode;
  extra?: (r: Row, update: (p: Partial<Row>) => void) => ReactNode;
  title?: ReactNode;
}) {
  const update = (id: number, p: Partial<Row>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="panel space-y-3">
      {title != null && <div className="text-sm font-medium text-text-primary">{title}</div>}
      {rows.map((r, i) => (
        <div key={r.id} className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
          <div className="min-w-0 flex-1 basis-40">
            <input
              type="text"
              dir="auto"
              className="field w-full"
              aria-label={`${nameLabel} ${i + 1}`}
              placeholder={nameLabel}
              value={r.name}
              onChange={(e) => update(r.id, { name: e.target.value })}
            />
          </div>
          {extra && <div className="min-w-0 basis-36">{extra(r, (p) => update(r.id, p))}</div>}
          <Num className="min-w-0 flex-1 basis-32" ariaLabel={`${amountLabel} ${i + 1}`} prefix={prefix} value={r.amount} onChange={(v) => update(r.id, { amount: v })} />
          <IconButton label={`${removeLabel} ${i + 1}`} variant="danger" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>
            <Trash2 size={16} aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows([...rows, newRow("", "", rows[rows.length - 1]?.group)])}>
        <Plus size={15} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

/** A small muted disclaimer paragraph. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-text-tertiary">{children}</p>;
}
