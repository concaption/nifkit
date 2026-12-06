"use client";
// Gematria calculator: the numerical value of Hebrew words by the standard (mispar hechrachi), large
// (gadol), ordinal (siduri), small (katan) and atbash methods, English letter values (ordinal, reduction,
// reverse, x6), a word-by-word breakdown, a comparison list that finds equal values, and numbers in Hebrew
// letters. Everything runs on the device.
import { useMemo, useState } from "react";
import { Hash } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { NumberField } from "@/components/ui/NumberField";
import { gematria, hebrewNumeral, stripNiqqud } from "./_faith/translit";
import { HEBREW_FONT, He } from "./_jewish/ui";

const FINAL_BASE: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
const ABC = "אבגדהוזחטיכלמנסעפצקרשת";
/** Atbash: the first letter swaps with the last, the second with the one before last, and so on. */
const atbash = (s: string) => [...stripNiqqud(s)].map((ch) => {
  const b = FINAL_BASE[ch] ?? ch;
  const i = ABC.indexOf(b);
  return i < 0 ? ch : ABC[21 - i];
}).join("");

type Method = "standard" | "gadol" | "ordinal" | "katan" | "atbash" | "enOrdinal" | "enReduction" | "enReverse" | "enSix";
const HEB: Method[] = ["standard", "gadol", "ordinal", "katan", "atbash"];
const ENG: Method[] = ["enOrdinal", "enReduction", "enReverse", "enSix"];

function value(s: string, m: Method): number {
  if (m === "atbash") return gematria(atbash(s), "standard");
  if (m === "standard" || m === "gadol" || m === "ordinal" || m === "katan") return gematria(s, m);
  let sum = 0;
  for (const ch of s.toLowerCase()) {
    const c = ch.charCodeAt(0) - 96;
    if (c < 1 || c > 26) continue;
    sum += m === "enOrdinal" ? c : m === "enReduction" ? ((c - 1) % 9) + 1 : m === "enReverse" ? 27 - c : c * 6;
  }
  return sum;
}
const hasHebrew = (s: string) => /[א-ת]/.test(s);
const hasLatin = (s: string) => /[a-z]/i.test(s);
/** Digital root (repeated digit sum), used by some to compare values. */
const root = (n: number) => (n === 0 ? 0 : 1 + ((n - 1) % 9));

export default function GematriaCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState("שלום");
  const [list, setList] = useState("");
  const [cmp, setCmp] = useState<Method>("standard");
  const [n, setN] = useState<number | null>(5787);
  const heb = hasHebrew(text);
  const eng = hasLatin(text);
  const methods = [...(heb || !eng ? HEB : []), ...(eng ? ENG : [])];
  const words = useMemo(() => text.split(/[\s\u05BE,.;:!?"'()\-]+/).filter((w) => hasHebrew(w) || hasLatin(w)), [text]);
  const target = value(text, cmp);
  const matches = useMemo(
    () =>
      list
        .split(/\n+/)
        .map((w) => w.trim())
        .filter(Boolean)
        .map((w) => ({ w, v: value(w, cmp) })),
    [list, cmp],
  );
  const label = (m: Method) => t[`m_${m}`];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Field label={t.input} htmlFor="gm-in" hint={t.inputHint}>
          <textarea id="gm-in" className="field min-h-24 text-xl leading-relaxed" dir="auto" value={text} onChange={(e) => setText(e.target.value)} style={{ fontFamily: heb ? HEBREW_FONT : undefined }} placeholder={t.placeholder} />
        </Field>
        <div className="flex flex-wrap gap-2 text-xs">
          {["שלום", "חי", "אהבה", "תורה", "ישראל"].map((w) => (
            <button key={w} type="button" className="rounded-full border border-border px-3 py-1 text-text-secondary hover:border-border-hover hover:text-text-primary" onClick={() => setText(w)}>
              <He>{w}</He>
            </button>
          ))}
        </div>
      </div>

      {text.trim() && (
        <Stats className="lg:grid-cols-3">
          {methods.map((m) => (
            <Stat key={m} label={label(m)} value={<span dir="ltr">{value(text, m)}</span>} hint={m === "atbash" ? <He>{atbash(text)}</He> : t[`h_${m}`]} live />
          ))}
        </Stats>
      )}

      {words.length > 1 && (
        <section className="panel" aria-label={t.breakdown}>
          <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.breakdown}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-tertiary">
                  <th scope="col" className="px-2 py-1.5 text-start font-medium">
                    {t.word}
                  </th>
                  {methods.map((m) => (
                    <th key={m} scope="col" className="px-2 py-1.5 text-start font-medium">
                      {label(m)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {words.map((w, i) => (
                  <tr key={i} className="border-b border-border last:border-0">
                    <td className="px-2 py-1.5 text-text-primary" dir="auto" style={{ fontFamily: hasHebrew(w) ? HEBREW_FONT : undefined }}>
                      {w}
                    </td>
                    {methods.map((m) => (
                      <td key={m} className="px-2 py-1.5 tabular-nums text-text-secondary">
                        {value(w, m)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel space-y-3" aria-label={t.compare}>
        <h2 className="text-sm font-semibold text-text-primary">{t.compare}</h2>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem]">
          <Field label={t.compareList} htmlFor="gm-list" hint={t.compareHint}>
            <textarea id="gm-list" className="field min-h-28" dir="auto" value={list} onChange={(e) => setList(e.target.value)} style={{ fontFamily: HEBREW_FONT }} />
          </Field>
          <div className="space-y-2">
            <Select label={t.method} value={cmp} onChange={(v) => setCmp(v as Method)} options={[...HEB, ...ENG].map((m) => ({ value: m, label: label(m) }))} searchable={false} />
            <p className="text-sm text-text-secondary">{fmt(t.targetValue, { v: String(target), r: String(root(target)) })}</p>
          </div>
        </div>
        {matches.length > 0 && (
          <ul className="divide-y divide-border" aria-live="polite">
            {[...matches].sort((a, b) => Number(b.v === target) - Number(a.v === target) || a.v - b.v).map((x, i) => (
              <li key={i} className={cn("flex items-center justify-between gap-3 py-1.5 text-sm", x.v === target && "font-semibold text-brand-primary")}>
                <span dir="auto" style={{ fontFamily: hasHebrew(x.w) ? HEBREW_FONT : undefined }}>
                  {x.w}
                </span>
                <span className="tabular-nums" dir="ltr">
                  {x.v}
                  {x.v === target ? ` · ${t.equal}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel space-y-3" aria-label={t.numeral}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <Hash size={16} aria-hidden="true" />
          {t.numeral}
        </h2>
        <div className="flex flex-wrap items-end gap-4">
          <NumberField className="w-44" label={t.number} value={n} min={1} max={999999} onChange={setN} />
          {n ? (
            <div className="flex items-center gap-3" aria-live="polite">
              <He className="text-3xl font-semibold text-text-primary">{hebrewNumeral(n, { thousands: n >= 1000 })}</He>
              <CopyButton text={hebrewNumeral(n, { thousands: n >= 1000 })} c={c} />
            </div>
          ) : null}
        </div>
        <p className="text-xs text-text-tertiary">{t.numeralHint}</p>
      </section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
