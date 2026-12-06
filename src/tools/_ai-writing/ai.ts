"use client";
// Chrome's built-in on-device AI APIs (Gemini Nano and on-device translation models).
// https://developer.chrome.com/docs/ai/built-in-apis
// Globals: Summarizer, Rewriter, Writer, Proofreader, Translator, LanguageDetector, LanguageModel.
// Each has availability(options) -> "unavailable" | "downloadable" | "downloading" | "available" and
// create({ ...options, monitor }) with "downloadprogress" events. Nothing leaves the device.
import { useCallback, useEffect, useRef, useState } from "react";
import { intlLocale } from "@/lib/i18n";

export type AiName = "Summarizer" | "Rewriter" | "Writer" | "Proofreader" | "Translator" | "LanguageDetector" | "LanguageModel";

/** unsupported: the global is missing. insecure: page is not a secure context. unavailable: the API exists but cannot run here. */
export type AiState = "checking" | "unsupported" | "insecure" | "unavailable" | "downloadable" | "downloading" | "available";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export function aiGlobal(name: AiName): Any | undefined {
  if (typeof self === "undefined") return undefined;
  return (self as Any)[name];
}

/** Map old origin-trial values ("readily", "after-download", "no") to the current ones. */
function normalise(a: unknown): AiState {
  if (a === "readily" || a === "available") return "available";
  if (a === "after-download" || a === "downloadable") return "downloadable";
  if (a === "downloading") return "downloading";
  return "unavailable";
}

export async function aiAvailability(name: AiName, opts?: object): Promise<AiState> {
  if (typeof self === "undefined") return "unsupported";
  const api = aiGlobal(name);
  if (!api) return self.isSecureContext === false ? "insecure" : "unsupported";
  try {
    return normalise(await (typeof api.availability === "function" ? api.availability(opts ?? {}) : api.capabilities?.().then((c: Any) => c.available)));
  } catch {
    return "unavailable";
  }
}

export function isReady(s: AiState) {
  return s === "available" || s === "downloadable" || s === "downloading";
}

export type AiError = "activation" | "quota" | "unsupported" | "aborted" | "other";

export function classifyError(e: unknown): { kind: AiError; message: string } {
  const name = (e as { name?: string })?.name ?? "";
  const message = e instanceof Error ? e.message : String(e);
  if (name === "AbortError") return { kind: "aborted", message };
  if (name === "NotAllowedError") return { kind: "activation", message };
  if (name === "QuotaExceededError") return { kind: "quota", message };
  if (name === "NotSupportedError") return { kind: "unsupported", message };
  return { kind: "other", message };
}

/**
 * One on-device model instance. Checks availability whenever `opts` changes, creates the instance lazily on
 * `get()` (which downloads the model the first time; call it from a click), reports download progress, and
 * destroys instances it no longer needs. Pass `opts = null` to skip checking (for example while an option is invalid).
 */
export function useAiModel(name: AiName, opts: object | null, createExtra?: object) {
  const key = opts ? JSON.stringify(opts) : "";
  const [state, setState] = useState<AiState>("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const inst = useRef<{ key: string; p: Promise<Any> } | null>(null);
  const extra = useRef(createExtra);
  extra.current = createExtra;

  const refresh = useCallback(async () => {
    if (!opts) return;
    const s = await aiAvailability(name, opts);
    setState((prev) => (prev === "downloading" && s === "downloadable" ? prev : s));
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key]);

  useEffect(() => {
    let live = true;
    if (!opts) return;
    setState("checking");
    aiAvailability(name, opts).then((s) => live && setState(s));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key]);

  // Drop the instance when options change or on unmount.
  useEffect(() => {
    return () => {
      const old = inst.current;
      inst.current = null;
      old?.p.then((x) => x?.destroy?.()).catch(() => {});
    };
  }, [name, key]);

  const get = useCallback(async (): Promise<Any> => {
    if (!opts) throw new Error("no options");
    if (inst.current?.key === key) return inst.current.p;
    const api = aiGlobal(name);
    if (!api) throw Object.assign(new Error(name + " is not available"), { name: "NotSupportedError" });
    const p = (async () => {
      const s = await aiAvailability(name, opts);
      if (s === "unavailable" || s === "unsupported" || s === "insecure") {
        setState(s);
        throw Object.assign(new Error(name + " is unavailable"), { name: "NotSupportedError" });
      }
      if (s !== "available") {
        setState("downloading");
        setProgress(0);
      }
      const created = await api.create({
        ...opts,
        ...(extra.current ?? {}),
        monitor(m: EventTarget) {
          m.addEventListener("downloadprogress", (e: Event) => {
            const ev = e as ProgressEvent;
            setState("downloading");
            setProgress(ev.total && ev.total > 1 ? ev.loaded / ev.total : Math.min(1, ev.loaded));
          });
        },
      });
      setProgress(null);
      setState("available");
      return created;
    })();
    inst.current = { key, p };
    p.catch(() => {
      if (inst.current?.p === p) inst.current = null;
      setProgress(null);
      refresh();
    });
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key, refresh]);

  return { state, progress, get, refresh };
}

/**
 * Read a streaming result into one string, calling `on` with the text so far. Handles both chunk styles
 * Chrome has shipped: deltas (current) and the whole text so far (early origin trials).
 */
export async function readStream(stream: Any, on: (text: string) => void): Promise<string> {
  let full = "";
  const iter: AsyncIterable<string> =
    stream && typeof stream[Symbol.asyncIterator] === "function"
      ? stream
      : {
          async *[Symbol.asyncIterator]() {
            const reader = (stream as ReadableStream<string>).getReader();
            try {
              for (;;) {
                const { value, done } = await reader.read();
                if (done) return;
                yield value;
              }
            } finally {
              reader.releaseLock();
            }
          },
        };
  for await (const chunk of iter) {
    if (typeof chunk !== "string") continue;
    full = full && chunk.length > full.length && chunk.startsWith(full) ? chunk : full + chunk;
    on(full);
  }
  return full;
}

/** Split long text into pieces of at most `maxChars`, on paragraph then sentence boundaries. */
export function chunkText(text: string, maxChars: number): string[] {
  const out: string[] = [];
  let cur = "";
  const pushPiece = (piece: string, sep: string) => {
    if ((cur + sep + piece).length > maxChars && cur) {
      out.push(cur);
      cur = piece;
    } else cur = cur ? cur + sep + piece : piece;
  };
  for (const para of text.split(/\n\s*\n/)) {
    if (para.length <= maxChars) pushPiece(para, "\n\n");
    else
      for (const s of para.split(/(?<=[.!?。！？])\s+/)) {
        if (s.length <= maxChars) pushPiece(s, " ");
        else for (let i = 0; i < s.length; i += maxChars) pushPiece(s.slice(i, i + maxChars), " ");
      }
  }
  if (cur) out.push(cur);
  return out;
}

/** UI language for APIs that take an output language; falls back to English when not one the models support. */
export function pageLang(supported = ["en", "es", "ja"]) {
  const l = (typeof document !== "undefined" ? intlLocale(document.documentElement.lang) : "en").slice(0, 2);
  return supported.includes(l) ? l : "en";
}
