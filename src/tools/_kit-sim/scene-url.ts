"use client";
// Sim kit: scenes in the URL. A scene object is JSON, deflated (CompressionStream "deflate-raw") and base64url
// encoded into the hash as `#s=...`, so a whole sandbox fits in a link and never reaches a server (hashes are not
// sent with requests). Settings that are short and human-readable belong in the query string via the kit's
// useUrlState instead.
import { useEffect, useRef, useState } from "react";

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const canDeflate = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

/** Scene object to a compact URL-safe string. Prefix "z" = deflated, "j" = plain JSON (old browsers). */
export async function encodeScene(scene: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(scene));
  if (canDeflate()) {
    try {
      return "z" + b64urlEncode(await pipe(json, new CompressionStream("deflate-raw" as CompressionFormat)));
    } catch {}
  }
  return "j" + b64urlEncode(json);
}

export async function decodeScene<T = unknown>(s: string): Promise<T | null> {
  try {
    const kind = s[0];
    const bytes = b64urlDecode(s.slice(1));
    const raw = kind === "z" ? await pipe(bytes, new DecompressionStream("deflate-raw" as CompressionFormat)) : bytes;
    return JSON.parse(new TextDecoder().decode(raw)) as T;
  } catch {
    return null;
  }
}

/** Full share link for a scene: the current page URL (query kept) with `#s=<scene>`. */
export async function sceneLink(scene: unknown): Promise<string> {
  const u = new URL(window.location.href);
  u.hash = "s=" + (await encodeScene(scene));
  return u.toString();
}

export function readSceneHash(): string | null {
  const m = /(?:^#|&)s=([^&]+)/.exec(window.location.hash);
  return m ? m[1] : null;
}

/** Write the scene into the current URL's hash without a navigation (so reload keeps the scene). */
export async function writeSceneHash(scene: unknown) {
  const s = await encodeScene(scene);
  const u = new URL(window.location.href);
  u.hash = "s=" + s;
  window.history.replaceState(window.history.state, "", u.toString());
}

/**
 * Load a scene from `#s=` once on mount. Returns true once the hash was checked, so a tool can fall back to its
 * default scene when nothing (or something unreadable) was there. `onScene` is called with the decoded object.
 */
export function useSceneFromHash<T>(onScene: (scene: T) => void): { checked: boolean; found: boolean } {
  const [state, setState] = useState({ checked: false, found: false });
  const cb = useRef(onScene);
  cb.current = onScene;
  useEffect(() => {
    const raw = readSceneHash();
    if (!raw) {
      setState({ checked: true, found: false });
      return;
    }
    let live = true;
    decodeScene<T>(raw).then((scene) => {
      if (!live) return;
      if (scene) cb.current(scene);
      setState({ checked: true, found: !!scene });
    });
    return () => {
      live = false;
    };
  }, []);
  return state;
}

/** Byte-level run-length encoding for grids (value, count pairs; counts up to 255). */
export function rleBytes(cells: Uint8Array): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < cells.length) {
    const v = cells[i];
    let n = 1;
    while (i + n < cells.length && cells[i + n] === v && n < 255) n++;
    out.push(v, n);
    i += n;
  }
  return out;
}

export function unrleBytes(pairs: number[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  for (let i = 0; i + 1 < pairs.length && o < size; i += 2) {
    const v = pairs[i],
      n = pairs[i + 1];
    out.fill(v, o, Math.min(size, o + n));
    o += n;
  }
  return out;
}

/** Pack run-length pairs as base64url bytes (smaller than a JSON number list). */
export const packBytes = (a: number[] | Uint8Array) => b64urlEncode(a instanceof Uint8Array ? a : Uint8Array.from(a));
export const unpackBytes = (s: string) => Array.from(b64urlDecode(s));
