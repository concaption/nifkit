"use client";
// Loading Quran text for the quran pack. Reuses the islamic-2 data: Tanzil Uthmani Arabic (CC BY 3.0,
// verbatim) in public/data/scripture/quran-uthmani/<s>.json and translations listed in
// public/data/scripture/quran-translations.json (data-driven: drop files in and add a manifest line).
// Translations: Pickthall (public domain) and Junagarhi's Urdu from QuranEnc.com (republished unchanged
// with its footnotes, publisher, source and version shown, per the QuranEnc terms).
// Everything is fetched per surah, on demand, from this site, and cached by loadScripture.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { loadScripture, type ScriptureDoc } from "../_faith/scripture";
import { SURAHS } from "./core";

export type Translation = { id: string; path: string; lang: string; dir: "ltr" | "rtl"; name: string; license: string };
export const FALLBACK_TRANSLATIONS: Translation[] = [{ id: "pickthall", path: "quran-pickthall", lang: "en", dir: "ltr", name: "Pickthall (1930)", license: "Public domain" }];
const PATH_RE = /^[a-z0-9-]+$/;

let manifest: Promise<Translation[]> | null = null;
export function loadTranslations(): Promise<Translation[]> {
  if (!manifest)
    manifest = fetch("/data/scripture/quran-translations.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: { translations?: Translation[] }) => {
        const list = (j.translations ?? []).filter((x) => x && typeof x.id === "string" && PATH_RE.test(x.path));
        return list.length ? list : FALLBACK_TRANSLATIONS;
      })
      .catch(() => {
        manifest = null;
        return FALLBACK_TRANSLATIONS;
      });
  return manifest;
}
export function useTranslations() {
  const [list, setList] = useState<Translation[]>(FALLBACK_TRANSLATIONS);
  useEffect(() => {
    let alive = true;
    loadTranslations().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

/**
 * Resolve the chosen translation. "auto" (the default) follows the page language: an Urdu page gets the
 * Urdu translation, anything else the first English one (Pickthall). Unknown ids fall back the same way.
 */
export function pickTranslation(list: Translation[], id: string, pageLang: string): Translation | null {
  if (id === "none") return null;
  const hit = id !== "auto" ? list.find((x) => x.id === id) : undefined;
  if (hit) return hit;
  const want = pageLang.slice(0, 2);
  return list.find((x) => x.lang === want) ?? list.find((x) => x.lang === "en") ?? list[0] ?? null;
}

/**
 * Font for a translation line. Urdu is set in Nastaliq where the device has it (Noto Nastaliq Urdu,
 * Jameel Noori Nastaleeq, Urdu Typesetting on Windows), else the system Naskh; nothing is downloaded.
 */
export function trFont(lang: string | undefined): CSSProperties | undefined {
  if (lang === "ur")
    return { fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Urdu Typesetting", "Alvi Nastaleeq", "Noto Naskh Arabic", "Geeza Pro", "Segoe UI", Tahoma, sans-serif', lineHeight: 2.2 };
  return undefined;
}

export const arabicPath = (s: number) => `quran-uthmani/${s}`;
/** Verse texts of a surah from a doc, index = ayah - 1. */
export const versesOf = (d: ScriptureDoc) => (d.sections[0]?.verses ?? []).map((v) => v.text);
/**
 * Footnotes per ayah (index = ayah - 1), or null when the doc has none. Translations from QuranEnc.com
 * ship their footnotes in an extra `notes` field on each verse (unchanged; the text keeps its [1] markers).
 */
export function notesOf(d: ScriptureDoc | null): (string | null)[] | null {
  if (!d) return null;
  const vs = (d.sections[0]?.verses ?? []) as { notes?: unknown }[];
  const out = vs.map((v) => (typeof v.notes === "string" && v.notes ? v.notes : null));
  return out.some(Boolean) ? out : null;
}

export type SurahText = { s: number; ar: string[]; tr: string[] | null; notes: (string | null)[] | null; arDoc: ScriptureDoc; trDoc: ScriptureDoc | null };

/** Load the Arabic (and optionally one translation) of several surahs. Keeps already loaded ones while new ones arrive. */
export function useSurahs(surahs: number[], trPath: string | null) {
  const key = surahs.join(",");
  const [state, setState] = useState<{ key: string; data: Map<number, SurahText>; error: string }>({ key: "", data: new Map(), error: "" });
  useEffect(() => {
    let alive = true;
    const list = key ? key.split(",").map(Number) : [];
    Promise.all(
      list.map(async (s) => {
        const [arDoc, trDoc] = await Promise.all([loadScripture(arabicPath(s)), trPath ? loadScripture(`${trPath}/${s}`).catch(() => null) : Promise.resolve(null)]);
        return { s, ar: versesOf(arDoc), tr: trDoc ? versesOf(trDoc) : null, notes: notesOf(trDoc), arDoc, trDoc } satisfies SurahText;
      }),
    ).then(
      (rows) => alive && setState({ key: `${key}|${trPath}`, data: new Map(rows.map((r) => [r.s, r])), error: "" }),
      (e: Error) => alive && setState((st) => ({ ...st, error: e.message || "error" })),
    );
    return () => {
      alive = false;
    };
  }, [key, trPath]);
  const ready = state.key === `${key}|${trPath}`;
  return useMemo(() => ({ data: state.data, ready, error: state.error }), [state, ready]);
}

/** Load every surah (Arabic and, if given, a translation) with a progress callback; used by search. */
export async function loadAll(trPath: string | null, onProgress?: (done: number) => void): Promise<SurahText[]> {
  const out: SurahText[] = new Array(SURAHS);
  let done = 0;
  let next = 1;
  const worker = async () => {
    while (next <= SURAHS) {
      const s = next++;
      const [arDoc, trDoc] = await Promise.all([loadScripture(arabicPath(s)), trPath ? loadScripture(`${trPath}/${s}`).catch(() => null) : Promise.resolve(null)]);
      out[s - 1] = { s, ar: versesOf(arDoc), tr: trDoc ? versesOf(trDoc) : null, notes: notesOf(trDoc), arDoc, trDoc };
      onProgress?.(++done);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

/** Link to another tool of this site, keeping the locale prefix: toolLink("quran", "?s=2&a=255"). */
export function toolLink(slug: string, query = "") {
  if (typeof location === "undefined") return `/${slug}/${query}`;
  return location.pathname.replace(/[^/]+\/?$/, `${slug}/`) + query;
}

/** localStorage JSON helpers that never throw. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked or full */
  }
}

export const KEYS = { last: "nifkit:quran:last", bookmarks: "nifkit:quran:bookmarks", hifz: "nifkit:quran:hifz" } as const;
