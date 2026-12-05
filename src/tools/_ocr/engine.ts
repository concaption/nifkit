// OCR engine for image-to-text: tesseract.js (WASM) loaded from a pinned jsDelivr URL only when the
// first job starts. Language data (1-3 MB each, LSTM "best_int") downloads once and tesseract caches
// it in IndexedDB (db "keyval-store", keys "./<code>.traineddata"), so later runs work offline.

const TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js";

/** Tesseract language code, BCP 47 tag (for Intl.DisplayNames), download size in bytes, right-to-left. */
export type Lang = { code: string; tag: string; size: number; rtl?: boolean };
export const LANGS: Lang[] = [
  { code: "eng", tag: "en", size: 2952873 },
  { code: "urd", tag: "ur", size: 1023740, rtl: true },
  { code: "ara", tag: "ar", size: 1661906, rtl: true },
  { code: "hin", tag: "hi", size: 1389692 },
  { code: "ben", tag: "bn", size: 1373429 },
  { code: "chi_sim", tag: "zh-Hans", size: 1718768 },
  { code: "chi_tra", tag: "zh-Hant", size: 1656239 },
  { code: "jpn", tag: "ja", size: 2030256 },
  { code: "kor", tag: "ko", size: 1572336 },
  { code: "spa", tag: "es", size: 2100190 },
  { code: "fra", tag: "fr", size: 707406 },
  { code: "deu", tag: "de", size: 1333102 },
  { code: "por", tag: "pt", size: 1392239 },
  { code: "ita", tag: "it", size: 1660998 },
  { code: "nld", tag: "nl", size: 3005696 },
  { code: "pol", tag: "pl", size: 2642356 },
  { code: "rus", tag: "ru", size: 2679598 },
  { code: "ukr", tag: "uk", size: 2114206 },
  { code: "tur", tag: "tr", size: 2141291 },
  { code: "ell", tag: "el", size: 1324749 },
  { code: "heb", tag: "he", size: 580576, rtl: true },
  { code: "fas", tag: "fa", size: 424507, rtl: true },
  { code: "pus", tag: "ps", size: 1420364, rtl: true },
  { code: "snd", tag: "sd", size: 1401126, rtl: true },
  { code: "ind", tag: "id", size: 1194182 },
  { code: "msa", tag: "ms", size: 1177136 },
  { code: "fil", tag: "fil", size: 1506936 },
  { code: "vie", tag: "vi", size: 1423003 },
  { code: "tha", tag: "th", size: 896631 },
  { code: "swa", tag: "sw", size: 1094930 },
  { code: "mar", tag: "mr", size: 1966154 },
  { code: "guj", tag: "gu", size: 1219824 },
  { code: "pan", tag: "pa", size: 1396216 },
  { code: "tam", tag: "ta", size: 1446167 },
  { code: "tel", tag: "te", size: 1735518 },
  { code: "kan", tag: "kn", size: 1914250 },
  { code: "mal", tag: "ml", size: 2794667 },
  { code: "nep", tag: "ne", size: 1594252 },
  { code: "sin", tag: "si", size: 1138317 },
];
export const langOf = (code: string) => LANGS.find((l) => l.code === code);

/** Languages to start with for a page locale: the locale's own script plus English. */
export function defaultLangs(locale: string): string[] {
  const base = locale.split("-")[0];
  const own = LANGS.find((l) => l.tag.split("-")[0] === base && l.code !== "eng");
  if (base === "zh") return ["chi_sim", "eng"];
  return own ? [own.code, "eng"] : ["eng"];
}

// Which languages finished downloading at least once (for "saved for offline" in the picker).
const READY = "nifkit:ocr:ready";
export function readyLangs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(READY) || "[]");
  } catch {
    return [];
  }
}
function markReady(codes: string[]) {
  try {
    localStorage.setItem(READY, JSON.stringify([...new Set([...readyLangs(), ...codes])]));
  } catch {}
}

/** Delete downloaded language data from tesseract's IndexedDB cache. */
export async function forgetLangs(codes: string[]) {
  await new Promise<void>((done) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open("keyval-store");
    } catch {
      return done();
    }
    req.onerror = () => done();
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("keyval")) {
        db.close();
        return done();
      }
      const tx = db.transaction("keyval", "readwrite");
      for (const c of codes) tx.objectStore("keyval").delete(`./${c}.traineddata`);
      tx.oncomplete = tx.onerror = () => {
        db.close();
        done();
      };
    };
  });
  try {
    localStorage.setItem(READY, JSON.stringify(readyLangs().filter((c) => !codes.includes(c))));
  } catch {}
}

export type Phase = "core" | "lang" | "init" | "read";
export type Progress = { phase: Phase; p: number };
export type Word = { text: string; conf: number; x0: number; y0: number; x1: number; y1: number };
export type Line = { words: Word[]; text: string };
export type Para = { lines: Line[] };
/** `rad`: the angle the reader straightened the image by; word boxes are in the straightened image. */
export type OcrResult = { paras: Para[]; conf: number; w: number; h: number; rad: number };

/* eslint-disable @typescript-eslint/no-explicit-any */
let lib: Promise<any> | null = null;
let worker: any = null;
let workerLangs = "";
let listener: ((p: Progress) => void) | null = null;

function phaseOf(status: string): Phase {
  if (/core|tesseract$/.test(status) && !/initializ/.test(status)) return "core";
  if (/traineddata/.test(status)) return "lang";
  if (/recogniz/.test(status)) return "read";
  return "init";
}

/** The shared worker for these languages (created, or re-initialised when the languages changed). */
async function ensure(langs: string[]) {
  const key = langs.join("+");
  lib ??= import(/* webpackIgnore: true */ TESS_URL as string).then((m) => m.default ?? m);
  const T = await lib;
  if (!worker) {
    worker = await T.createWorker(key, 1, { logger: (m: { status: string; progress: number }) => listener?.({ phase: phaseOf(m.status), p: m.progress ?? 0 }) });
    workerLangs = key;
  } else if (workerLangs !== key) {
    await worker.reinitialize(key, 1);
    workerLangs = key;
  }
  markReady(langs);
  return worker;
}

/** Stop whatever is running (the next call starts a fresh worker). */
export async function stop() {
  const w = worker;
  worker = null;
  workerLangs = "";
  if (w) await w.terminate().catch(() => {});
}

export const PSM: Record<string, string> = { auto: "3", block: "6", column: "4", line: "7", sparse: "11" };

export async function recognize(img: HTMLCanvasElement, o: { langs: string[]; layout: string; straighten: boolean }, onProgress: (p: Progress) => void): Promise<OcrResult> {
  listener = onProgress;
  try {
    const w = await ensure(o.langs);
    await w.setParameters({ tessedit_pageseg_mode: PSM[o.layout] ?? "3", preserve_interword_spaces: "0" });
    const { data } = await w.recognize(img, { rotateAuto: o.straighten }, { text: true, blocks: true });
    const paras: Para[] = [];
    for (const b of data.blocks ?? [])
      for (const p of b.paragraphs ?? []) {
        const lines: Line[] = [];
        for (const l of p.lines ?? []) {
          const words: Word[] = (l.words ?? []).map((x: any) => ({ text: x.text, conf: x.confidence, ...x.bbox }));
          const text = String(l.text ?? "").trim();
          if (text.trim()) lines.push({ words, text });
        }
        if (lines.length) paras.push({ lines });
      }
    return { paras, conf: data.confidence ?? 0, w: img.width, h: img.height, rad: data.rotateRadians ?? 0 };
  } finally {
    listener = null;
  }
}

/** Plain text from a result: paragraphs split by a blank line, lines kept or joined into flowing text. */
export function toText(r: OcrResult, keepLines: boolean) {
  return r.paras
    .map((p) =>
      keepLines
        ? p.lines.map((l) => l.text).join("\n")
        : p.lines
            .map((l) => l.text.trim())
            .join(" ")
            // A word broken with a hyphen at the end of a line joins back up.
            .replace(/(\p{L})- (\p{Ll})/gu, "$1$2"),
    )
    .join("\n\n");
}
