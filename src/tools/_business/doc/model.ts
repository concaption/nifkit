// Document engine model: config per document kind, the editable state, totals and money formatting.
import { parseNum } from "../num";

export type Col = "sku" | "date" | "category" | "desc" | "qty" | "rate" | "amount" | "shipped";
export type MetaField = { key: string; type: "text" | "date" };
export type Party = "from" | "to" | "ship";

export type DocConfig = {
  /** Storage key and filename prefix. */
  kind: string;
  numberPrefix: string;
  cols: Col[];
  /** Header fields; labels are t["m_" + key]. "number" and "date" are always first. */
  meta: MetaField[];
  parties: Party[];
  /** Money columns and totals. False for a packing slip. */
  prices: boolean;
  tax: boolean;
  discount: boolean;
  shipping: boolean;
  /** "paid": optional amount paid -> balance; "full": a receipt, paid defaults to the total. */
  paid: "none" | "paid" | "full";
  /** Signature lines; labels are t["sig_" + key]. */
  signatures: string[];
  /** Days after the document date for the second date field, if any. */
  dueKey?: string;
  dueDays?: number;
  /** Timesheet import (Timesheet to Invoice). */
  timesheet?: boolean;
};

export type Item = { id: string; sku: string; date: string; category: string; desc: string; qty: string; rate: string; shipped: string };

export type DocState = {
  v: 1;
  title: string;
  from: string;
  to: string;
  ship: string;
  meta: Record<string, string>;
  items: Item[];
  currency: string;
  taxLabel: string;
  taxRate: string;
  taxInclusive: boolean;
  discountType: "pct" | "amt";
  discount: string;
  shipping: string;
  paid: string;
  notes: string;
  terms: string;
  logo: string;
  accent: string;
  paper: "a4" | "letter";
  defaultRate: string;
  /** Page direction: "auto" follows the document's text (and the site language when empty). */
  dir?: "auto" | "ltr" | "rtl";
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export const blankItem = (over: Partial<Item> = {}): Item => ({ id: uid(), sku: "", date: "", category: "", desc: "", qty: "1", rate: "", shipped: "", ...over });

export function isoToday(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const d = new Date(+m[1], +m[2] - 1, +m[3] + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Bump the trailing number of a document number: INV-0009 -> INV-0010. */
export function nextNumber(n: string): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(n);
  if (!m) return n ? `${n}-2` : n;
  const next = String(Number(m[2]) + 1).padStart(m[2].length, "0");
  return m[1] + next + m[3];
}

export const num = (s: string) => {
  const x = parseNum(s);
  return Number.isFinite(x) ? x : 0;
};

/** Quantity used for a line: 1 when the kind has no quantity column. */
export const lineQty = (cfg: DocConfig, it: Item) => (cfg.cols.includes("qty") ? num(it.qty) : 1);
export const lineAmount = (cfg: DocConfig, it: Item) => lineQty(cfg, it) * num(it.rate);

export type Totals = { subtotal: number; discount: number; taxable: number; tax: number; shipping: number; total: number; paid: number; balance: number; qty: number; shipped: number };

/** A line counts once it has any content (a fresh blank line is ignored). */
export const filled = (it: Item) => !!(it.desc.trim() || it.rate.trim() || it.sku.trim() || it.category.trim());

export function totals(cfg: DocConfig, s: DocState): Totals {
  const items = s.items.filter(filled);
  const subtotal = items.reduce((a, it) => a + lineAmount(cfg, it), 0);
  const qty = items.reduce((a, it) => a + num(it.qty), 0);
  const shipped = items.reduce((a, it) => a + num(it.shipped), 0);
  const d = cfg.discount ? num(s.discount) : 0;
  const discount = Math.min(subtotal, Math.max(0, s.discountType === "pct" ? (subtotal * d) / 100 : d));
  const taxable = subtotal - discount;
  const r = cfg.tax ? num(s.taxRate) / 100 : 0;
  const tax = s.taxInclusive ? taxable - taxable / (1 + r) : taxable * r;
  const shipping = cfg.shipping ? num(s.shipping) : 0;
  const total = (s.taxInclusive ? taxable : taxable + tax) + shipping;
  const paid = cfg.paid === "none" ? 0 : cfg.paid === "full" && s.paid.trim() === "" ? total : num(s.paid);
  return { subtotal, discount, taxable, tax, shipping, total, paid, balance: total - paid, qty, shipped };
}

/** Round to cents for display safety. */
const r2 = (x: number) => Math.round(x * 100) / 100;

export function money(x: number, currency: string, symbol = true): string {
  const v = r2(x);
  try {
    return new Intl.NumberFormat(undefined, symbol ? { style: "currency", currency, currencyDisplay: "narrowSymbol" } : { style: "currency", currency, currencyDisplay: "code" }).format(v);
  } catch {
    return `${currency} ${v.toFixed(2)}`;
  }
}

export function fmtQty(x: number): string {
  return Number.isFinite(x) ? x.toLocaleString(undefined, { maximumFractionDigits: 3 }) : "";
}

export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(+m[1], +m[2] - 1, +m[3]));
  } catch {
    return iso;
  }
}

const FALLBACK_CURRENCIES = "USD EUR GBP JPY CNY INR PKR AUD CAD CHF SEK NOK DKK NZD SGD HKD AED SAR QAR KWD BHD OMR EGP ZAR NGN KES GHS MAD TRY RUB UAH PLN CZK HUF RON BGN ILS BRL MXN ARS CLP COP PEN KRW TWD THB MYR IDR PHP VND BDT LKR NPR".split(" ");

export function currencyOptions(): { value: string; label: string }[] {
  let codes: string[] = FALLBACK_CURRENCIES;
  try {
    const sv = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (sv) codes = sv("currency");
  } catch {
    /* keep fallback */
  }
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(undefined, { type: "currency" });
  } catch {
    names = null;
  }
  return codes.map((code) => ({ value: code, label: `${code} - ${names?.of(code) ?? code}` }));
}

export function guessCurrency(): string {
  try {
    const loc = new Intl.Locale(navigator.language);
    const region = (loc as unknown as { maximize?: () => Intl.Locale }).maximize?.().region ?? loc.region;
    const map: Record<string, string> = { US: "USD", GB: "GBP", IN: "INR", PK: "PKR", JP: "JPY", CN: "CNY", AU: "AUD", CA: "CAD", CH: "CHF", AE: "AED", SA: "SAR", BR: "BRL", MX: "MXN", NZ: "NZD", SG: "SGD", ZA: "ZAR", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", TR: "TRY", KR: "KRW", NG: "NGN", EG: "EGP", BD: "BDT" };
    const euro = "AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
    if (region && map[region]) return map[region];
    if (region && euro.includes(region)) return "EUR";
  } catch {
    /* ignore */
  }
  return "USD";
}

const RTL_CHAR = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Resolved page direction. Auto: right-to-left when most letters in the document are Hebrew/Arabic script. */
export function resolveDir(s: DocState, uiRtl: boolean): "ltr" | "rtl" {
  if (s.dir === "ltr" || s.dir === "rtl") return s.dir;
  const text = [s.title, s.from, s.to, s.ship, s.notes, s.terms, ...s.items.map((i) => `${i.desc} ${i.category}`)].join(" ");
  let r = 0,
    l = 0;
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) r++;
    else if (/\p{L}/u.test(ch)) l++;
  }
  if (r || l) return r > l ? "rtl" : "ltr";
  return uiRtl ? "rtl" : "ltr";
}

const LABEL_KEYS = ["fromLabel", "toLabel", "shipLabel", "subtotal", "discount", "tax", "included", "shipping", "totalLabel", "paidLabel", "balanceLabel", "notes", "terms", "noItems"];

/** Every string the PDF will draw, to decide which fonts it needs. */
export function docText(cfg: DocConfig, s: DocState, t: Record<string, string>): string {
  const tot = totals(cfg, s);
  const parts = [s.title, s.from, s.to, s.ship, s.notes, s.terms, s.taxLabel, ...Object.values(s.meta), ...cfg.meta.map((f) => (f.type === "date" ? fmtDate(s.meta[f.key] ?? "") : "")), fmtDate(isoToday())];
  for (const it of s.items.filter(filled)) parts.push(it.desc, it.sku, it.category, it.shipped, fmtDate(it.date), money(lineAmount(cfg, it), s.currency), fmtQty(lineQty(cfg, it)));
  if (cfg.prices) parts.push(money(tot.total, s.currency), money(-1234567.89, s.currency));
  for (const [k, v] of Object.entries(t)) if (LABEL_KEYS.includes(k) || /^(m_|col_|sig_)/.test(k)) parts.push(v);
  return parts.join("\n");
}
