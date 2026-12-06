"use client";
// Amount in words for cheques, invoices, receipts and contracts in English (international or lakh/crore),
// Hindi, Urdu, Bangla, Arabic (tafqeet), Spanish (Mexican "PESOS 75/100 M.N."), Portuguese (Brazil) and
// Indonesian (terbilang). Accepts local digits (٠١٢, ०१२, ০১২) and 1.250,75 / 1,250.75. Optional English
// line under a local-language result for bilingual cheques. Language-specific options in the sidebar.
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { LANGS, defaultCur, langById, langForLocale, type Cur, type LangId, type Opts } from "./_business/amount-langs";
import { intlLocale } from "@/lib/i18n";

const NATIVE: Record<LangId, string> = { en: "English", hi: "हिन्दी", ur: "اردو", bn: "বাংলা", ar: "العربية", es: "Español", pt: "Português (Brasil)", id: "Bahasa Indonesia" };
const NUM_LOCALE: Record<LangId, string> = { en: "en-US", hi: "hi-IN", ur: "ur-PK", bn: "bn-BD", ar: "ar-SA", es: "es-MX", pt: "pt-BR", id: "id-ID" };
const MAX_LOCAL_DIGITS = 15;

/** Local digits to ASCII, then the decimal separator worked out from 1,250.75 / 1.250,75 / 1250,75. */
export function parseAmount(raw: string, dotThousands = false): { neg: boolean; int: string; frac: string } | null {
  let s = raw.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x9e6));
  s = s.replace(/[٫]/g, ".").replace(/[٬\s_'’]/g, "").replace(/^[^\d.,-]+|[^\d.,]+$/g, "");
  const neg = s.startsWith("-");
  s = s.replace(/^-/, "");
  const lastDot = s.lastIndexOf("."),
    lastComma = s.lastIndexOf(",");
  let dec = "";
  if (lastDot >= 0 && lastComma >= 0) dec = lastDot > lastComma ? "." : ",";
  // One separator alone: a decimal point unless it groups thousands (1,250 / 1.250.000; "1.250" in es/pt/id).
  else if (lastComma >= 0) dec = s.split(",").length === 2 && /,\d{1,2}$/.test(s) ? "," : "";
  else if (lastDot >= 0) dec = s.split(".").length === 2 && !(dotThousands && /\.\d{3}$/.test(s)) ? "." : "";
  const [i, f = ""] = dec ? [s.slice(0, s.lastIndexOf(dec)), s.slice(s.lastIndexOf(dec) + 1)] : [s, ""];
  const int = i.replace(/[.,]/g, "");
  if (!/^\d*$/.test(int) || !/^\d*$/.test(f) || (!int && !f)) return null;
  return { neg, int, frac: f };
}

function applyCase(s: string, k: string) {
  if (k === "upper") return s.toUpperCase();
  if (k === "lower") return s.toLowerCase();
  if (k === "title") return s.replace(/(^|[\s(-])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (And|E|Y|De|Con) /g, (m) => m.toLowerCase());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function AmountInWords({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("amount-in-words", {
    lang: "auto",
    cur: "auto",
    style: "words" as "words" | "fraction",
    kase: "sentence",
    only: true,
    and: false,
    indian: "auto" as "auto" | "on" | "off",
    mia: "مائة" as "مائة" | "مئة",
    mn: true,
    alsoEn: true,
    cmaj: "unit",
    cmajs: "units",
    cmin: "hundredth",
    cmins: "hundredths",
  });
  const [amount, setAmount] = useState("1250.75");
  const [env, setEnv] = useState({ locale: "en", tz: "" });
  useEffect(() => setEnv({ locale: intlLocale(document.documentElement.lang) || navigator.language || "en", tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "" }), []);

  const lang = langById(s.lang === "auto" ? langForLocale(env.locale) : s.lang);
  const curCode = s.cur === "custom" ? "custom" : lang.curs.some((x) => x.code === s.cur) ? s.cur : defaultCur(lang, env.tz);
  const custom: Cur = { code: "custom", major: [s.cmaj, s.cmajs], minor: [s.cmin, s.cmins], digits: 2 };
  const cur = curCode === "custom" ? custom : lang.curs.find((x) => x.code === curCode)!;
  // English line for bilingual cheques: same currency if English knows it.
  const enCur = curCode === "custom" ? custom : (langById("en").curs.find((x) => x.code === cur.code) ?? null);
  // Lakh/crore: automatic for rupees and taka (and always in Hindi, Urdu, Bangla), else as set.
  const indian = s.indian === "auto" ? ["INR", "PKR", "BDT", "NPR"].includes(cur.code) : s.indian === "on";
  const opts: Opts = { style: s.style, only: s.only && !!lang.onlyPhrase, and: s.and, indian: indian || ["hi", "ur", "bn"].includes(lang.id), mia: s.mia, mn: s.mn };

  const out = useMemo(() => {
    if (!amount.trim()) return { err: "", text: "", en: "", num: "" };
    const p = parseAmount(amount, ["es", "pt", "id"].includes(lang.id));
    if (!p) return { err: t.invalid, text: "", en: "", num: "" };
    const intDigits = p.int.replace(/^0+/, "").length;
    if (intDigits > (lang.id === "en" ? 36 : MAX_LOCAL_DIGITS)) return { err: t.tooBig, text: "", en: "", num: "" };
    // Round to the currency's smallest unit.
    const d = cur.digits;
    const f = p.frac.padEnd(d + 1, "0");
    let major = BigInt(p.int || "0");
    let minor = d ? Number(f.slice(0, d)) : 0;
    if (Number(f[d]) >= 5) {
      minor += 1;
      if (!d || minor >= 10 ** d) {
        minor = 0;
        major += 1n;
      }
    }
    const text = lang.amount(p.neg, major, minor, cur, opts).replace(/\s+/g, " ").trim();
    const en = lang.id !== "en" && s.alsoEn && enCur ? langById("en").amount(p.neg, major, minor, enCur, { ...opts, only: s.only, indian: opts.indian }) : "";
    let num = "";
    try {
      const v = Number(`${p.neg ? "-" : ""}${major}.${String(minor).padStart(d, "0")}`);
      num = new Intl.NumberFormat(lang.id === "en" && indian ? "en-IN" : NUM_LOCALE[lang.id], curCode === "custom" ? { minimumFractionDigits: 2 } : { style: "currency", currency: cur.code, minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
    } catch {}
    return { err: "", text: lang.latin ? applyCase(text, s.kase) : text, en: en ? applyCase(en.replace(/\s+/g, " ").trim(), s.kase) : "", num };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, lang, cur, s, enCur, curCode, t]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel grid items-start gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input label={t.amount} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" className="h-12 font-mono text-lg" />
            <p className="mt-1.5 text-xs text-text-tertiary">{t.amountHint}</p>
          </div>
          <Select label={t.language} value={lang.id} onChange={(v) => set({ lang: v, cur: s.cur === "custom" ? "custom" : "auto" })} options={LANGS.map((l) => ({ value: l.id, label: NATIVE[l.id] }))} />
          <Select label={t.currency} value={curCode} onChange={(v) => set({ cur: v })} options={[...lang.curs.map((x) => ({ value: x.code, label: `${x.code} - ${x.major[1]}` })), { value: "custom", label: t.custom }]} />
        </section>

        <ErrorText msg={out.err} />

        <section aria-label={t.result} className="panel space-y-4" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm tabular-nums text-text-secondary">{out.num}</span>
            <CopyButton text={out.text} c={c} />
          </div>
          <p dir={lang.dir} lang={lang.id} className="min-h-8 break-words text-xl font-medium leading-relaxed text-text-primary">
            {out.text || <span className="text-sm font-normal text-text-tertiary">{t.empty}</span>}
          </p>
          {out.en && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-text-tertiary">{t.inEnglish}</span>
                <CopyButton text={out.en} c={c} />
              </div>
              <p dir="ltr" lang="en" className="break-words text-base text-text-primary">
                {out.en}
              </p>
            </div>
          )}
        </section>
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset}>
        <Group title={t.wordingGroup}>
          <div className="space-y-1.5">
            <div className="text-sm text-text-primary">{t.style}</div>
            <Segmented
              value={s.style}
              onChange={(v) => set({ style: v })}
              label={t.style}
              options={[
                { value: "words", label: t.styleWords },
                { value: "fraction", label: "75/100" },
              ]}
            />
          </div>
          {lang.onlyPhrase && <Toggle label={fmt(t.onlyToggle, { phrase: lang.onlyPhrase })} v={s.only} set={(v) => set({ only: v })} />}
          {lang.latin && (
            <div className="space-y-1.5">
              <div className="text-sm text-text-primary">{t.case}</div>
              <Segmented
                value={s.kase}
                onChange={(v) => set({ kase: v })}
                label={t.case}
                options={[
                  { value: "sentence", label: t.sentence },
                  { value: "title", label: t.title },
                  { value: "upper", label: "ABC" },
                  { value: "lower", label: "abc" },
                ]}
              />
            </div>
          )}
        </Group>
        {(lang.id === "en" || lang.id === "ar" || lang.id === "es") && (
          <Group title={fmt(t.langGroup, { lang: NATIVE[lang.id] })}>
            {lang.id === "en" && (
              <>
                <Toggle label={t.indian} hint={t.indianHint} v={indian} set={(v) => set({ indian: v ? "on" : "off" })} />
                <Toggle label={t.andLabel} hint={t.andHint} v={s.and} set={(v) => set({ and: v })} />
              </>
            )}
            {lang.id === "ar" && (
              <div className="space-y-1.5">
                <div className="text-sm text-text-primary">{t.miaLabel}</div>
                <Segmented
                  value={s.mia}
                  onChange={(v) => set({ mia: v })}
                  label={t.miaLabel}
                  options={[
                    { value: "مائة", label: "مائة" },
                    { value: "مئة", label: "مئة" },
                  ]}
                />
              </div>
            )}
            {lang.id === "es" && <Toggle label={t.mnLabel} hint={t.mnHint} v={s.mn} set={(v) => set({ mn: v })} />}
          </Group>
        )}
        {lang.id !== "en" && (
          <Group title={t.bilingualGroup}>
            <Toggle label={t.alsoEn} hint={t.alsoEnHint} v={s.alsoEn} set={(v) => set({ alsoEn: v })} />
          </Group>
        )}
        {curCode === "custom" && (
          <Group title={t.custom}>
            <div className="grid grid-cols-2 gap-3">
              {(["cmaj", "cmajs", "cmin", "cmins"] as const).map((k, i) => (
                <Input key={k} label={t[["c_major", "c_majors", "c_minor", "c_minors"][i]]} value={s[k]} dir="auto" onChange={(e) => set({ [k]: e.target.value })} />
              ))}
            </div>
          </Group>
        )}
      </SettingsPanel>
    </div>
  );
}
