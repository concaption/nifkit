"use client";
// Share links that carry the whole diagram in the URL hash (#d=...), compressed, so nothing is stored on a server.
// The hash never reaches the server, so the data stays on the device until someone opens the link.
import { useEffect, useRef, useState } from "react";

const KEY = "d";

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

const canCompress = () => typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

/** Encode any JSON value as a short URL-safe string ("z" deflate, or "j" plain where streams are missing). */
export async function packState(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (canCompress()) {
    try {
      return "z" + b64url(await pipe(bytes, new CompressionStream("deflate-raw")));
    } catch {
      /* fall through */
    }
  }
  return "j" + b64url(bytes);
}

/** Decode a packState string; null when it is damaged. */
export async function unpackState(s: string): Promise<unknown | null> {
  try {
    const kind = s[0];
    let bytes = unb64url(s.slice(1));
    if (kind === "z") {
      if (!canCompress()) return null;
      bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    } else if (kind !== "j") return null;
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function readHash(): string | null {
  const h = window.location.hash.replace(/^#/, "");
  return new URLSearchParams(h).get(KEY);
}

/**
 * Keep `state` in the URL hash and restore it on load.
 * - On mount, a `#d=` value is decoded, passed through `validate` and handed to `apply`.
 * - After that, every change is written back (debounced, history.replaceState), so the address bar is always a
 *   working share link. Query parameters are left alone.
 * Returns `loaded` (true once the hash was read) and `shareUrl()` for a Copy link button.
 */
export function useHashShare<T>(state: T, apply: (v: T) => void, validate: (raw: unknown) => T | null, { debounce = 400, enabled = true } = {}) {
  const [loaded, setLoaded] = useState(false);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const latest = useRef("");

  useEffect(() => {
    let off = false;
    const raw = readHash();
    (async () => {
      if (raw) {
        const v = validate(await unpackState(raw));
        if (!off && v) applyRef.current(v);
      }
      if (!off) setLoaded(true);
    })();
    return () => void (off = true);
    // Read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded || !enabled) return;
    let off = false;
    const id = window.setTimeout(async () => {
      const packed = await packState(state);
      if (off) return;
      latest.current = packed;
      const loc = window.location;
      const params = new URLSearchParams(loc.hash.replace(/^#/, ""));
      params.set(KEY, packed);
      const next = loc.pathname + loc.search + "#" + params.toString();
      if (next !== loc.pathname + loc.search + loc.hash) window.history.replaceState(window.history.state, "", next);
    }, debounce);
    return () => {
      off = true;
      window.clearTimeout(id);
    };
  }, [state, loaded, enabled, debounce]);

  const shareUrl = async () => {
    const packed = await packState(state);
    const loc = window.location;
    return `${loc.origin}${loc.pathname}${loc.search}#${KEY}=${packed}`;
  };
  return { loaded, shareUrl };
}

/** localStorage read/write that never throws (private mode, quota). */
export const store = {
  get<T>(key: string): T | null {
    try {
      const s = localStorage.getItem(key);
      return s ? (JSON.parse(s) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, v: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};
