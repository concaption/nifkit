"use client";
// Small shared UI for the quran pack: surah header, ayah end marker, surah options for Select, and the
// attribution footer (Tanzil requires the source and a link to tanzil.net wherever the text is shown).
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { num } from "../_faith/format";
import { Attribution, type ScriptureDoc } from "../_faith/scripture";
import { arDigits, ayahCount, surahMeta, SURAHS } from "./core";
import { trFont, type Translation } from "./data";

type T = Record<string, string>;

/** Ornamented surah title (Arabic name, number, transliteration, meaning, ayah count, Meccan / Medinan). */
export function SurahHeader({ s, t, lang, className }: { s: number; t: T; lang: string; className?: string }) {
  const m = surahMeta(s);
  return (
    <div className={cn("rounded-xl border border-border bg-surface-section px-3 py-2 text-center", className)}>
      <p lang="ar" dir="rtl" className="text-2xl leading-relaxed text-text-primary">
        سورة {m.ar}
      </p>
      <p className="text-xs text-text-tertiary">
        {num(s, lang)}. {m.name} · {m.en} · {fmt(t.ayahs, { n: num(m.ayahs, lang) })} · {m.meccan ? t.meccan : t.medinan}
      </p>
    </div>
  );
}

/** Basmala line shown above a surah (the words come from Tanzil's ayah 1 text, unchanged). */
export function Basmala({ text, style }: { text: string; style?: CSSProperties }) {
  return (
    <p lang="ar" dir="rtl" className="text-center leading-loose text-text-primary" style={style}>
      {text}
    </p>
  );
}

/** End-of-ayah marker with the number in Arabic-Indic digits. */
export function AyahMark({ a, marked, className }: { a: number; marked?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mx-1 inline-flex h-[1.5em] min-w-[1.5em] select-none items-center justify-center rounded-full border px-1 align-middle text-[0.55em] leading-none",
        marked ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-brand-primary/40 text-brand-primary",
        className,
      )}
    >
      {arDigits(a)}
    </span>
  );
}

export const surahLabel = (s: number, lang: string) => `${num(s, lang)}. ${surahMeta(s).name}`;
export const refLabel = (s: number, a: number) => `${surahMeta(s).name} ${s}:${a}`;

export function surahOptions(t: T, lang: string) {
  return Array.from({ length: SURAHS }, (_, i) => {
    const m = surahMeta(i + 1);
    return { value: String(i + 1), label: surahLabel(i + 1, lang), description: `${m.ar} · ${m.en} · ${fmt(t.ayahs, { n: num(ayahCount(i + 1), lang) })}` };
  });
}

/** Plain-text attribution for copied ayahs. */
export function attributionText(trName: string | null, t: T) {
  return [`${t.copyArabic}: Tanzil Project (tanzil.net), CC BY 3.0`, trName ? `${t.copyTranslation}: ${trName}` : ""].filter(Boolean).join("\n");
}

export function Sources({ ar, tr, t, children }: { ar?: ScriptureDoc | null; tr?: ScriptureDoc | null; t: T; children?: ReactNode }) {
  if (!ar) return null;
  return (
    <div className="space-y-1 border-t border-border pt-3">
      <Attribution doc={ar} label={t.source} />
      {tr && <Attribution doc={tr} label={t.source} translationLabel={t.translationOf} />}
      {children}
    </div>
  );
}

/** Footnotes of one translated ayah, collapsed by default (shown unchanged, in the translation's script). */
export function TrNotes({ tr, notes, t, className }: { tr: Pick<Translation, "lang" | "dir"> | null | undefined; notes: string | null | undefined; t: T; className?: string }) {
  if (!notes) return null;
  return (
    <details className={cn("text-text-tertiary", className)} style={{ fontSize: "0.8rem" }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <summary className="cursor-pointer select-none text-xs text-brand-primary">{t.footnotes}</summary>
      <p lang={tr?.lang} dir={tr?.dir} className="mt-1 whitespace-pre-line" style={trFont(tr?.lang)}>
        {notes}
      </p>
    </details>
  );
}

/** Translation text plus its footnotes, for copying. */
export const trWithNotes = (text: string, notes: string | null | undefined) => (notes ? `${text}\n${notes}` : text);
