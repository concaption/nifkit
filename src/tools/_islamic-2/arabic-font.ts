"use client";
// Self-hosted Amiri fonts (SIL OFL 1.1, public/data/fonts/amiri/OFL.txt) for Arabic with full tashkeel and
// the Uthmani pause marks. Loaded on demand through the FontFace API (cached offline like any static file),
// so pages that never show Arabic never download them. Until a font arrives the system Arabic font shows.
import { useEffect, useState } from "react";

const FILES = { quran: ["Amiri Quran", "/data/fonts/amiri/amiri-quran-arabic.woff2"], naskh: ["Amiri", "/data/fonts/amiri/amiri-arabic.woff2"] } as const;
const loading = new Map<string, Promise<void>>();

function load(kind: keyof typeof FILES) {
  const [family, url] = FILES[kind];
  let p = loading.get(kind);
  if (!p) {
    p = (async () => {
      if (typeof document === "undefined" || !("fonts" in document)) return;
      const face = new FontFace(family, `url(${url}) format("woff2")`, { display: "swap", unicodeRange: "U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200E" });
      document.fonts.add(await face.load());
    })().catch(() => undefined);
    loading.set(kind, p);
  }
  return p;
}

/** Font stack for Arabic text; triggers the download the first time it is used. */
export function useArabicFont(kind: keyof typeof FILES = "quran") {
  const [, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    load(kind).then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [kind]);
  return kind === "quran" ? '"Amiri Quran", "Amiri", "Noto Naskh Arabic", "Noto Sans Arabic", serif' : '"Amiri", "Noto Naskh Arabic", "Noto Sans Arabic", serif';
}
