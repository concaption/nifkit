"use client";
// Bible helpers for the christian pack: the public-domain translations shipped under public/data/scripture/,
// a default per page language, the per-translation index (books, verse counts), verse text rendering
// (KJV [supplied words] in italics) and reference labels.
import type { ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { useScripture, type ScriptureDoc, type Verse } from "../_faith/scripture";
import { BOOK, bookName } from "./books";
import { useJson } from "./ui";

export const TRANSLATIONS = [
  { id: "kjv", label: "King James Version (English)", lang: "en" },
  { id: "web", label: "World English Bible (English)", lang: "en" },
  { id: "dra", label: "Douay-Rheims 1899 (English, Catholic)", lang: "en" },
  { id: "rv1909", label: "Reina-Valera 1909 (Español)", lang: "es" },
  { id: "lsg1910", label: "Louis Segond 1910 (Français)", lang: "fr" },
  { id: "svd", label: "Smith-Van Dyck (العربية)", lang: "ar" },
] as const;
export type TrId = (typeof TRANSLATIONS)[number]["id"];

export const defaultTranslation = (lang: string): TrId => {
  const l = lang.slice(0, 2);
  return l === "es" ? "rv1909" : l === "fr" ? "lsg1910" : l === "ar" ? "svd" : "kjv";
};

export type IndexBook = { id: string; name: string; v: number[]; c?: number[] };
export type BibleIndex = Omit<ScriptureDoc, "sections" | "id"> & { id: string; books: IndexBook[] };

export const useBibleIndex = (tr: string) => useJson<BibleIndex>(`/data/scripture/${tr}/index.json`);
export const useBibleBook = (tr: string, book: string | null) => useScripture(book ? `${tr}/${book}` : null);

/** Chapter ids of a book in an index (1..n unless the edition numbers them otherwise). */
export const chaptersOf = (b: IndexBook) => b.c ?? b.v.map((_, i) => i + 1);

/** Name of a book in the page language when we have one, else the translation's own name. */
export function displayBook(id: string, lang: string, idx?: BibleIndex | null) {
  const l = lang.slice(0, 2);
  if (BOOK[id] && ["en", "es", "fr", "ar"].includes(l)) return bookName(id, l);
  return idx?.books.find((b) => b.id === id)?.name ?? bookName(id, "en");
}

export const refLabel = (book: string, ch: number | string, v1?: number | string, v2?: number | string) => `${book} ${ch}${v1 !== undefined ? `:${v1}` : ""}${v2 !== undefined && String(v2) !== String(v1) ? `-${v2}` : ""}`;

/** Verse text with KJV-style [supplied words] in italics and the paragraph mark dimmed. */
export function VerseText({ text }: { text: string }): ReactNode {
  const parts = text.split(/(\[[^\]]*\]|¶)/);
  return parts.map((p, i) =>
    p === "¶" ? (
      <span key={i} aria-hidden="true" className="text-text-tertiary">
        ¶{" "}
      </span>
    ) : p.startsWith("[") && p.endsWith("]") ? (
      <i key={i}>{p.slice(1, -1)}</i>
    ) : (
      p
    ),
  );
}

/** Plain text of a verse for copying: brackets and paragraph marks removed. */
export const plainVerse = (text: string) => text.replace(/¶\s*/g, "").replace(/\[([^\]]*)\]/g, "$1").trim();

export function VerseBlock({ doc, verses, numbers = true, size = "md" }: { doc: Pick<ScriptureDoc, "lang" | "dir">; verses: Verse[]; numbers?: boolean; size?: "md" | "lg" }) {
  return (
    <p lang={doc.lang} dir={doc.dir ?? "auto"} className={size === "lg" ? "text-2xl leading-relaxed text-text-primary" : "text-lg leading-loose text-text-primary"}>
      {verses.map((v) => (
        <span key={String(v.n)}>
          {numbers && (
            <sup className="me-1 text-xs text-text-tertiary" dir="ltr">
              {v.n}
            </sup>
          )}
          <VerseText text={v.text} />{" "}
        </span>
      ))}
    </p>
  );
}

/** Edition, licence and link line required under every passage. */
export function BibleAttribution({ idx, label }: { idx: Pick<ScriptureDoc, "edition" | "license" | "sourceUrl" | "notice">; label: string }) {
  return (
    <p className="text-xs text-text-tertiary">
      {label}: {idx.edition} · {idx.license}
      {idx.sourceUrl && (
        <>
          {" · "}
          <a href={idx.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline-offset-2 hover:underline" dir="ltr">
            {new URL(idx.sourceUrl).hostname}
          </a>
        </>
      )}
      {idx.notice ? ` · ${idx.notice}` : ""}
    </p>
  );
}

export function TranslationSelect({ value, onChange, label, only }: { value: string; onChange: (v: TrId) => void; label: string; only?: TrId[] }) {
  return (
    <Select
      label={label}
      value={value}
      onChange={(v) => onChange(v as TrId)}
      searchable={false}
      options={TRANSLATIONS.filter((x) => !only || only.includes(x.id)).map((x) => ({ value: x.id, label: x.label }))}
      containerClassName="min-w-64"
    />
  );
}
