"use client";
// Gayatri mantra (Rigveda 3.62.10, with the opening Om and vyahritis): Devanagari, IAST transliteration, a
// word-by-word meaning, Ralph T. H. Griffith's 1896 English translation (public domain), and a 108-count japa
// counter (shared BeadCounter).
import { useMemo, type CSSProperties } from "react";
import { Check, type ToolProps } from "./kit";
import { BeadCounter, beadTx, type BeadPreset } from "./_faith/BeadCounter";
import { pageLang } from "./_faith/format";
import { useStoredSettings } from "./_pdf-3/settings";
import { FONT_STACK } from "./_hindu/regions";
import { sanskritToLatin } from "./_hindu/reading";

const LINES = ["ॐ भूर्भुवः स्वः", "तत्सवितुर्वरेण्यं", "भर्गो देवस्य धीमहि", "धियो यो नः प्रचोदयात्"];
/** Words in sandhi-resolved form, each with its gloss key. */
const WORDS: [string, string][] = [
  ["ॐ", "w_om"],
  ["भूः", "w_bhuh"],
  ["भुवः", "w_bhuvah"],
  ["स्वः", "w_svah"],
  ["तत्", "w_tat"],
  ["सवितुः", "w_savituh"],
  ["वरेण्यम्", "w_varenyam"],
  ["भर्गः", "w_bhargah"],
  ["देवस्य", "w_devasya"],
  ["धीमहि", "w_dhimahi"],
  ["धियः", "w_dhiyah"],
  ["यः", "w_yah"],
  ["नः", "w_nah"],
  ["प्रचोदयात्", "w_pracodayat"],
];
const GRIFFITH = "May we attain that excellent glory of Savitar the God: So may he stimulate our prayers.";

export default function GayatriMantra({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set] = useStoredSettings("gayatri-mantra", { words: true, counter: true });
  const deva = { fontFamily: FONT_STACK.deva } as CSSProperties;
  const presets: BeadPreset[] = useMemo(() => [{ id: "gayatri", label: t.title, text: LINES.join("\n"), translit: LINES.map(sanskritToLatin).join(" / "), target: 108, lang: "sa", dir: "ltr" }], [t]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-3 text-center" aria-label={t.text}>
        <p lang="sa" className="space-y-1 text-2xl leading-loose text-text-primary sm:text-3xl" style={deva}>
          {LINES.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </p>
        <p className="text-base italic text-text-secondary">
          {LINES.map((l) => (
            <span key={l} className="block">
              {sanskritToLatin(l)}
            </span>
          ))}
        </p>
        <p className="text-xs text-text-tertiary">{t.reference}</p>
      </section>

      <section className="panel space-y-2" aria-label={t.translation}>
        <h2 className="text-sm font-semibold text-text-primary">{t.translation}</h2>
        <blockquote lang="en" className="border-s-2 border-brand-primary ps-3 text-text-primary">
          {GRIFFITH}
        </blockquote>
        <p className="text-xs text-text-tertiary">{t.griffithSource}</p>
        <p className="text-sm text-text-secondary">{t.plainMeaning}</p>
      </section>

      <div className="flex flex-wrap gap-3">
        <Check label={t.showWords} v={s.words} set={(v) => set({ words: v })} />
        <Check label={t.showCounter} v={s.counter} set={(v) => set({ counter: v })} />
      </div>

      {s.words && (
        <section className="panel space-y-2" aria-label={t.wordByWord}>
          <h2 className="text-sm font-semibold text-text-primary">{t.wordByWord}</h2>
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_auto_minmax(0,1fr)]">
            {WORDS.map(([w, k]) => (
              <div key={k} className="grid grid-cols-[5.5rem_7rem_minmax(0,1fr)] gap-2 sm:contents">
                <dt lang="sa" className="text-lg text-text-primary" style={deva}>
                  {w}
                </dt>
                <dd className="italic text-text-secondary">{sanskritToLatin(w)}</dd>
                <dd className="text-text-secondary">{t[k]}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-text-tertiary">{t.wordsNote}</p>
        </section>
      )}

      {s.counter && (
        <div className="[&_[lang=sa]]:whitespace-pre-line [&_[lang=sa]]:leading-relaxed" style={{ "--deva": FONT_STACK.deva } as CSSProperties}>
          <div className="[&_[lang=sa]]:[font-family:var(--deva)]">
            <BeadCounter storageKey="gayatri" presets={presets} tx={beadTx(t)} lang={lang} targets={[3, 11, 27, 108]} />
          </div>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.sourceNote}</p>
    </div>
  );
}
