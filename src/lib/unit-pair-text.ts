import "server-only";
// Localized text for the unit-pair pages, shared by the page, its metadata, search.json and the HTML sitemap.
// English (and any locale whose src/messages/<locale>.json has its own `pairs` block) uses the `pairs.*`
// templates. Other locales are never shown English prose: their copy is composed from the converter's
// already translated unit names, symbols and numbers ("Zentimeter → Zoll (cm → in)").
import type { Locale } from "./i18n";
import { localeDir } from "./i18n";
import { toolMsg, type Messages } from "./messages";
import { pairFormula, unitSym, type Family, type Formula, type UnitPair } from "./unit-pairs";

type PairStrings = Messages["pairs"];
const own = new Map<string, Partial<PairStrings> | null>();

/** The locale's own `pairs` block (not the English fallback), or null when the locale has none yet. */
async function ownPairs(locale: Locale): Promise<Partial<PairStrings> | null> {
  if (locale === "en") return null;
  if (!own.has(locale)) {
    let v: Partial<PairStrings> | null = null;
    try {
      const raw = (await import(`@/messages/${locale}.json`)).default as { pairs?: Partial<PairStrings> };
      v = raw.pairs?.intro ? raw.pairs : null;
    } catch {}
    own.set(locale, v);
  }
  return own.get(locale)!;
}

/** Number format for formulas and tables: the locale's separators, Latin digits (matches the converter UI). */
export function numberFormat(locale: string) {
  const plain = new Intl.NumberFormat(`${locale}-u-nu-latn`, { maximumSignificantDigits: 10 });
  const sci = new Intl.NumberFormat(`${locale}-u-nu-latn`, { notation: "scientific", maximumSignificantDigits: 10 });
  return (x: number) => {
    if (!Number.isFinite(x)) return "-";
    const a = Math.abs(x);
    return a !== 0 && (a >= 1e15 || a < 1e-6) ? sci.format(x) : plain.format(Object.is(x, -0) ? 0 : x);
  };
}

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

/** "in = cm ÷ 2.54", "°F = °C × 1.8 + 32", "°C = (°F − 32) ÷ 1.8": always left to right, digits in the locale's style. */
export function formulaText(f: Formula, fromSym: string, toSym: string, n: (x: number) => string) {
  const x = fromSym;
  const op = (o: "mul" | "div", v: number) => `${o === "mul" ? "×" : "÷"} ${n(v)}`;
  const signed = (v: number) => (v < 0 ? `− ${n(-v)}` : `+ ${n(v)}`);
  const rhs =
    f.kind === "mul" ? `${x} × ${n(f.k)}`
    : f.kind === "div" ? `${x} ÷ ${n(f.k)}`
    : f.kind === "add" ? `${x} ${signed(f.b)}`
    : f.kind === "affine" ? `${x} ${op(f.op, f.a)} ${signed(f.b)}`
    : f.kind === "shift" ? `(${x} ${signed(f.c)}) ${op(f.op, f.a)}`
    : `${n(f.c)} ÷ ${x}`;
  return `${toSym} = ${rhs}`;
}

export type PairText = {
  /** Page h1 and link text. */
  name: string;
  /** <title>. */
  title: string;
  /** Lead paragraph (localized; composed from translated pieces where no template exists). */
  intro: string;
  /** Meta description source (before metaDescription trimming). */
  desc: string;
  fromName: string;
  toName: string;
  fromSym: string;
  toSym: string;
  formula: string;
  /** Whether the locale has the `pairs.*` templates (otherwise headings use neutral forms). */
  templated: boolean;
  /** Linear pairs: value of 1 from-unit in to-units (shown as "1 cm = 0.3937007874 in"). */
  one: number | null;
};

const unitName = (m: Messages, base: string, id: string) => toolMsg(m, base).t?.[`u_${id}`];

export async function pairText(m: Messages, locale: Locale, p: UnitPair): Promise<PairText> {
  const fromSym = unitSym(p.family, p.from);
  const toSym = unitSym(p.family, p.to);
  const fromName = unitName(m, p.base, p.from) ?? fromSym;
  const toName = unitName(m, p.base, p.to) ?? toSym;
  const n = numberFormat(locale);
  const f = pairFormula(p.family, p.from, p.to);
  const formula = formulaText(f, fromSym, toSym, n);
  const linear = f.kind === "mul" || f.kind === "div";
  const one = linear ? (f.kind === "mul" ? f.k : 1 / f.k) : null;
  const local = locale === "en" ? m.pairs : await ownPairs(locale);
  const localName = local?.names?.[p.slug as keyof PairStrings["names"]];
  if (local && localName) {
    const v = { name: localName, from: fromSym, to: toSym, one: one === null ? "" : n(one), formula };
    const sameAsSyms = localName.toLowerCase() === `${fromSym} to ${toSym}`.toLowerCase();
    return {
      name: localName,
      title: sameAsSyms ? localName : fill(local.title ?? m.pairs.title, v),
      intro: fill((linear ? local.intro : local.introFormula) ?? "", v),
      desc: fill((linear ? local.desc : local.descFormula) ?? "", v),
      fromName,
      toName,
      fromSym,
      toSym,
      formula,
      templated: true,
      one,
    };
  }
  // No templates for this language: arrows instead of a connecting word, pointing the reading direction.
  const arrow = localeDir(locale) === "rtl" ? "←" : "→";
  const name = `${fromName} ${arrow} ${toName}`;
  const fact = one === null ? formula : `1 ${fromSym} = ${n(one)} ${toSym} · ${formula}`;
  return {
    name,
    // Symbols form a left-to-right run even inside Arabic or Urdu text, so their arrow always points right.
    title: `${name} (${fromSym} → ${toSym})`,
    intro: `${fact}. ${toolMsg(m, p.base).desc}`,
    desc: `${name}: ${fact}. ${toolMsg(m, p.base).desc}`,
    fromName,
    toName,
    fromSym,
    toSym,
    formula,
    templated: false,
    one,
  };
}

/** English names for every pair (search alt text in other locales, so "cm to inches" works everywhere). */
export const englishName = (en: Messages, p: UnitPair) => en.pairs.names[p.slug as keyof Messages["pairs"]["names"]] ?? p.slug.replace(/-/g, " ");

export type { Family };
