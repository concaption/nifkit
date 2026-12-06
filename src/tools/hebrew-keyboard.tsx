"use client";
// Hebrew keyboard: an on-screen keyboard in the Israeli standard layout (SI-1452) with vowel points (niqqud),
// punctuation marks and final letters, plus two ways to type with a Latin keyboard: the SI-1452 positions
// (as on a Hebrew keyboard) or phonetic (b becomes ב, sh becomes ש) with final letters added automatically.
// Copy, strip the niqqud, and a draft remembered on this device.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Keyboard, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Field, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { stripNiqqud } from "./_faith/translit";
import { HEBREW_FONT } from "./_jewish/ui";

/** SI-1452: Latin key to Hebrew character, by key position. */
const SI: Record<string, string> = {
  q: "/", w: "'", e: "ק", r: "ר", t: "א", y: "ט", u: "ו", i: "ן", o: "ם", p: "פ",
  a: "ש", s: "ד", d: "ג", f: "כ", g: "ע", h: "י", j: "ח", k: "ל", l: "ך", ";": "ף", "'": ",",
  z: "ז", x: "ס", c: "ב", v: "ה", b: "נ", n: "מ", m: "צ", ",": "ת", ".": "ץ", "/": ".",
};
const ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";"],
  ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"],
];
/** Phonetic: one Latin letter to one Hebrew letter; digraphs (sh, ch, kh, tz, ts) are fixed up as you type. */
const PHON: Record<string, string> = {
  a: "א", b: "ב", g: "ג", d: "ד", h: "ה", v: "ו", w: "ו", o: "ו", u: "ו", z: "ז", x: "ח", H: "ח", T: "ט", y: "י", i: "י", j: "י",
  k: "כ", K: "ק", l: "ל", m: "מ", n: "נ", s: "ס", S: "ש", e: "ע", f: "פ", p: "פ", c: "צ", q: "ק", r: "ר", t: "ת",
};
const DIGRAPH: Record<string, string> = { "סh": "ש", "צh": "ח", "כh": "ח", "תz": "צ", "תs": "צ" };

/** Vowel points and marks, in the order printed on most charts: [mark, name]. */
const NIQQUD: [string, string][] = [
  ["\u05B0", "Sheva"], ["\u05B1", "Hataf segol"], ["\u05B2", "Hataf patah"], ["\u05B3", "Hataf qamats"], ["\u05B4", "Hiriq"], ["\u05B5", "Tsere"],
  ["\u05B6", "Segol"], ["\u05B7", "Patah"], ["\u05B8", "Qamats"], ["\u05B9", "Holam"], ["\u05BB", "Qubuts"], ["\u05BC", "Dagesh"],
  ["\u05C1", "Shin dot"], ["\u05C2", "Sin dot"],
];
const MARKS: [string, string][] = [["\u05BE", "Maqaf"], ["\u05F3", "Geresh"], ["\u05F4", "Gershayim"], ["\u20AA", "Shekel"]];

const FINAL: Record<string, string> = { כ: "ך", מ: "ם", נ: "ן", פ: "ף", צ: "ץ" };
const UNFINAL: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
const P = "[\u0591-\u05C7]*"; // points and accents after a letter
/** Final forms at the end of a word (after another Hebrew letter), normal forms inside a word. */
function fixFinals(s: string) {
  return s
    .replace(new RegExp(`([ךםןףץ])(${P})(?=[א-ת])`, "g"), (_, l, p) => UNFINAL[l] + p)
    .replace(new RegExp(`(?<=[א-ת]${P})([כמנפצ])(${P})(?![א-ת\u0591-\u05C7])`, "g"), (_, l, p) => FINAL[l] + p);
}

const DRAFT = "nifkit:hebrew-keyboard:draft";
type Settings = { mode: string; autoFinal: boolean; size: string };
const DEFAULTS: Settings = { mode: "si", autoFinal: true, size: "lg" };

export default function HebrewKeyboard({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("hebrew-keyboard", DEFAULTS);
  const [text, setTextRaw] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try {
      setTextRaw(localStorage.getItem(DRAFT) ?? "");
    } catch {
      /* storage blocked */
    }
  }, []);
  const setText = (v: string) => {
    setTextRaw(v);
    try {
      localStorage.setItem(DRAFT, v);
    } catch {
      /* storage blocked */
    }
  };

  /** Insert at the cursor (replacing a selection); `back` removes that many characters before it first. */
  const insert = (str: string, back = 0) => {
    const el = ref.current;
    const a = el ? el.selectionStart : text.length;
    const b = el ? el.selectionEnd : text.length;
    const start = a === b ? Math.max(0, a - back) : a;
    let next = text.slice(0, start) + str + text.slice(b);
    // Final and normal forms are one character each, so fixing them keeps the cursor position.
    if (s.autoFinal) next = fixFinals(next);
    const pos = start + str.length;
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };
  const backspace = () => {
    const el = ref.current;
    const a = el ? el.selectionStart : text.length;
    const b = el ? el.selectionEnd : text.length;
    if (a !== b) return insert("");
    if (a === 0) return;
    // Remove the last character, and with a letter its points.
    let k = a - 1;
    while (k > 0 && /[\u0591-\u05C7]/.test(text[k]) && !/[\u0591-\u05C7]/.test(text[k - 1])) k--;
    insert("", a - k);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (s.mode === "off" || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (s.mode === "si") {
      const h = SI[e.key];
      if (!h) return;
      e.preventDefault();
      insert(h);
      return;
    }
    const el = e.currentTarget;
    const prev = el.selectionStart === el.selectionEnd ? text[el.selectionStart - 1] : "";
    const di = prev ? DIGRAPH[(UNFINAL[prev] ?? prev) + e.key] : undefined;
    if (di) {
      e.preventDefault();
      insert(di, 1);
      return;
    }
    const h = PHON[e.key] ?? PHON[e.key.toLowerCase()];
    if (!h) {
      if (s.autoFinal && /[\s.,;:!?"')]/.test(e.key)) {
        e.preventDefault();
        insert(e.key);
      }
      return;
    }
    e.preventDefault();
    insert(h);
  };

  const keyCls = "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-lg border border-border bg-surface-card px-1 py-1.5 text-text-primary transition-colors hover:border-border-hover active:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none";
  const size = s.size === "md" ? "text-lg" : s.size === "xl" ? "text-4xl" : "text-2xl";
  const plain = stripNiqqud(text);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3">
          <Field label={t.text} htmlFor="hk-text" hint={s.mode === "si" ? t.hintSi : s.mode === "phonetic" ? t.hintPhonetic : t.hintOff}>
            <textarea id="hk-text" ref={ref} lang="he" dir="rtl" className={cn("field min-h-36 leading-loose", size)} style={{ fontFamily: HEBREW_FONT }} value={text} onChange={(e) => setText(s.autoFinal && s.mode !== "off" ? fixFinals(e.target.value) : e.target.value)} onKeyDown={onKeyDown} spellCheck={false} placeholder={t.placeholder} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={text} c={c} />
            <Button type="button" size="sm" variant="secondary" onClick={() => setText(plain)} disabled={plain === text}>
              {t.strip}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setText("")} disabled={!text}>
              <Trash2 size={15} aria-hidden="true" />
              {t.clear}
            </Button>
            <span className="ms-auto text-xs text-text-tertiary" aria-live="polite">
              {fmt(t.count, { n: String([...plain].filter((ch) => /[א-ת]/.test(ch)).length), w: String(plain.split(/\s+/).filter(Boolean).length) })}
            </span>
          </div>
        </section>

        <section className="panel space-y-2" aria-label={t.keyboard} dir="ltr">
          {ROWS.map((row, i) => (
            <div key={i} className={cn("flex gap-1 sm:gap-1.5", i === 1 && "sm:ps-4", i === 2 && "sm:ps-8")}>
              {row.map((k) => (
                <button key={k} type="button" className={keyCls} onClick={() => insert(SI[k])} aria-label={SI[k]}>
                  <span className="text-xl leading-none" style={{ fontFamily: HEBREW_FONT }}>
                    {SI[k]}
                  </span>
                  <span className="mt-0.5 text-[10px] uppercase leading-none text-text-tertiary">{k}</span>
                </button>
              ))}
            </div>
          ))}
          <div className="flex gap-1 sm:gap-1.5">
            {Object.values(FINAL).map((f) => (
              <button key={f} type="button" className={keyCls} onClick={() => insert(f)} aria-label={f}>
                <span className="text-xl leading-none" style={{ fontFamily: HEBREW_FONT }}>
                  {f}
                </span>
              </button>
            ))}
            <button type="button" className={cn(keyCls, "flex-[3]")} onClick={() => insert(" ")}>
              <span className="text-sm text-text-secondary">{t.space}</span>
            </button>
            <button type="button" className={cn(keyCls, "flex-[1.5]")} onClick={backspace} aria-label={t.backspace}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="panel space-y-2" aria-label={t.niqqud}>
          <h2 className="text-sm font-semibold text-text-primary">{t.niqqud}</h2>
          <p className="text-xs text-text-tertiary">{t.niqqudHint}</p>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {[...NIQQUD, ...MARKS].map(([m, name]) => (
              <button key={m} type="button" className={keyCls} onClick={() => insert(m)} title={name} aria-label={name}>
                <span className="text-2xl leading-none" style={{ fontFamily: HEBREW_FONT }}>
                  {m >= "\u05B0" && m <= "\u05C2" ? `א${m}` : m}
                </span>
                <span className="mt-1 truncate text-[10px] leading-none text-text-tertiary">{name}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.typing}>
          <Select
            label={t.mode}
            value={s.mode}
            onChange={(v) => set({ mode: v })}
            options={[
              { value: "si", label: t.modeSi, description: t.modeSiHint },
              { value: "phonetic", label: t.modePhonetic, description: t.modePhoneticHint },
              { value: "off", label: t.modeOff, description: t.modeOffHint },
            ]}
            searchable={false}
          />
          <Toggle label={t.autoFinal} hint={t.autoFinalHint} v={s.autoFinal} set={(v) => set({ autoFinal: v })} />
        </Group>
        <Group title={t.display}>
          <Select label={t.size} value={s.size} onChange={(v) => set({ size: v })} options={[{ value: "md", label: t.sizeMd }, { value: "lg", label: t.sizeLg }, { value: "xl", label: t.sizeXl }]} searchable={false} />
        </Group>
        {s.mode === "phonetic" && (
          <div className="space-y-1 text-xs text-text-tertiary">
            <p className="flex items-center gap-1.5 font-medium text-text-secondary">
              <Keyboard size={14} aria-hidden="true" />
              {t.phoneticMap}
            </p>
            <p dir="ltr" className="leading-relaxed" style={{ fontFamily: HEBREW_FONT }}>
              {Object.entries(PHON).map(([k, v]) => `${k} ${v}`).join(" · ")} · sh ש · ch ח · kh ח · tz צ
            </p>
          </div>
        )}
      </SettingsPanel>
    </div>
  );
}
