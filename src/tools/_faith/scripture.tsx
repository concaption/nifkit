"use client";
// Lazy loader and renderer for public-domain or openly licensed sacred texts stored as static JSON under
// public/data/scripture/. Files are fetched from the same origin only when a tool asks for them (never
// bundled), cached in memory, and cached offline by the service worker like any static file.
//
//   const { doc, error, loading } = useScripture("kjv/john");      // fetches /data/scripture/kjv/john.json
//   <Passage doc={doc} section="3" from={16} to={17} />           // original text first, RTL aware
//   <Attribution doc={doc} label={t.source} />                    // required under every passage
//   await verseImage({ text, ref, attribution })                  // PNG Blob for "share as image"
//
// File format (ScriptureDoc): keep text exactly as published; never edit, normalize or paraphrase it.
// Each work ships a SOURCE.md next to its JSON with the edition, origin URL and licence.
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type Verse = {
  /** Verse number or label ("16", "1a", "Pauri 1"). */
  n: string | number;
  /** Text in the original script or the translation this file holds. */
  text: string;
  /** Optional transliteration and translation lines shipped with the same licence. */
  translit?: string;
  translation?: string;
};
export type ScriptureSection = { id: string; title?: string; verses: Verse[] };
export type ScriptureDoc = {
  id: string;
  title: string;
  /** BCP-47 language of `text` and its direction. */
  lang: string;
  dir?: "rtl" | "ltr";
  /** Edition, translator and year, e.g. "King James Version (1769 Oxford text)". */
  edition: string;
  /** "Public domain", "CC BY 3.0 (Tanzil, verbatim)", "CC0". */
  license: string;
  sourceUrl?: string;
  /** Extra attribution the licence requires (shown verbatim). */
  notice?: string;
  /** Mark translations as such ("Translation of the meaning" for the Quran). */
  isTranslation?: boolean;
  /** Languages of the translit / translation lines, when present. */
  translationLang?: string;
  sections: ScriptureSection[];
};

const cache = new Map<string, Promise<ScriptureDoc>>();

/** Fetch /data/scripture/<path>.json once per page view. `path` is "<work>" or "<work>/<part>". */
export function loadScripture(path: string): Promise<ScriptureDoc> {
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(path)) return Promise.reject(new Error("bad scripture path"));
  let p = cache.get(path);
  if (!p) {
    p = fetch(`/data/scripture/${path}.json`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<ScriptureDoc>;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

/** React hook around loadScripture. Pass null to load nothing. */
export function useScripture(path: string | null) {
  const [state, setState] = useState<{ doc: ScriptureDoc | null; error: string; loading: boolean }>({ doc: null, error: "", loading: !!path });
  useEffect(() => {
    if (!path) return setState({ doc: null, error: "", loading: false });
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    loadScripture(path).then(
      (doc) => alive && setState({ doc, error: "", loading: false }),
      (e: Error) => alive && setState({ doc: null, error: e.message, loading: false }),
    );
    return () => {
      alive = false;
    };
  }, [path]);
  return state;
}

/** Verses of one section, optionally a range of verse numbers (inclusive, numeric labels only). */
export function pick(doc: ScriptureDoc, section: string, from?: number, to?: number): Verse[] {
  const s = doc.sections.find((x) => x.id === section);
  if (!s) return [];
  if (from === undefined) return s.verses;
  return s.verses.filter((v) => {
    const n = parseInt(String(v.n), 10);
    return n >= from && n <= (to ?? from);
  });
}

/** Renders verses: original text first (in its direction and language), then transliteration and translation. */
export function Passage({ doc, verses, className, numbers = true, size = "md" }: { doc: ScriptureDoc; verses: Verse[]; className?: string; numbers?: boolean; size?: "md" | "lg" }) {
  return (
    <div className={cn("space-y-3", className)}>
      {verses.map((v) => (
        <div key={String(v.n)} className="space-y-1">
          <p lang={doc.lang} dir={doc.dir ?? "auto"} className={cn("leading-loose text-text-primary", size === "lg" ? "text-2xl" : "text-lg")}>
            {numbers && (
              <sup className="me-1 text-xs text-text-tertiary" dir="ltr">
                {v.n}
              </sup>
            )}
            {v.text}
          </p>
          {v.translit && <p className="text-sm italic text-text-secondary">{v.translit}</p>}
          {v.translation && (
            <p lang={doc.translationLang} dir="auto" className="text-sm text-text-secondary">
              {v.translation}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Source line required under every passage: edition, licence and link. */
export function Attribution({ doc, label, translationLabel }: { doc: ScriptureDoc; label: string; translationLabel?: string }) {
  return (
    <p className="text-xs text-text-tertiary">
      {doc.isTranslation && translationLabel ? `${translationLabel} · ` : ""}
      {label}: {doc.edition} · {doc.license}
      {doc.sourceUrl && (
        <>
          {" · "}
          <a href={doc.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline-offset-2 hover:underline" dir="ltr">
            {new URL(doc.sourceUrl).hostname}
          </a>
        </>
      )}
      {doc.notice ? ` · ${doc.notice}` : ""}
    </p>
  );
}

/** Plain-text copy of a passage with its reference and attribution. */
export function passageText(doc: ScriptureDoc, verses: Verse[], ref: string) {
  const body = verses.map((v) => [v.text, v.translit, v.translation].filter(Boolean).join("\n")).join("\n");
  return `${body}\n\n${ref}\n${doc.edition} (${doc.license})`;
}

/**
 * Draw a verse card to a PNG (1080 x 1080 by default) for sharing. Wraps text, honours RTL, uses the
 * page's fonts. Colours are fixed (it is user content, not UI chrome).
 */
export async function verseImage(o: { text: string; ref: string; attribution: string; dir?: "rtl" | "ltr"; lang?: string; size?: number; dark?: boolean; font?: string }): Promise<Blob> {
  const size = o.size ?? 1080;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = o.dark ? "#14161c" : "#fbfaf7";
  g.fillRect(0, 0, size, size);
  const ink = o.dark ? "#f3f1ea" : "#1d1f24";
  const soft = o.dark ? "#a4a7b0" : "#6b6f78";
  const font = o.font ?? getComputedStyle(document.body).fontFamily;
  const pad = size * 0.1;
  const width = size - pad * 2;
  g.direction = o.dir ?? "ltr";
  g.textAlign = "center";
  let px = size * 0.055;
  let lines: string[] = [];
  const wrap = (text: string) => {
    const out: string[] = [];
    for (const para of text.split("\n")) {
      const words = para.split(/\s+/);
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (g.measureText(test).width > width && line) {
          out.push(line);
          line = w;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  };
  // Shrink until the text fits in about 70% of the height.
  for (; px > size * 0.022; px *= 0.92) {
    g.font = `${px}px ${font}`;
    lines = wrap(o.text);
    if (lines.length * px * 1.5 < size * 0.7) break;
  }
  const lh = px * 1.5;
  let y = size / 2 - (lines.length * lh) / 2 + px * 0.4;
  g.fillStyle = ink;
  for (const l of lines) {
    g.fillText(l, size / 2, y);
    y += lh;
  }
  g.font = `600 ${size * 0.03}px ${font}`;
  g.fillStyle = ink;
  g.fillText(o.ref, size / 2, size - pad * 0.95);
  g.font = `${size * 0.02}px ${font}`;
  g.fillStyle = soft;
  g.fillText(o.attribution, size / 2, size - pad * 0.55);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("canvas"))), "image/png"));
}
