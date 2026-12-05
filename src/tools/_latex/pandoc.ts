// pandoc (WebAssembly build, GPL-2.0-or-later, https://github.com/pandoc/pandoc-wasm) loaded on demand.
// The JS glue comes from jsDelivr; the 58.6 MB wasm comes from unpkg (jsDelivr refuses files that large).
// Everything runs in this tab: the document never leaves the browser.
import { fetchWithProgress } from "./engine";

export const PANDOC_PKG = "pandoc-wasm@1.1.0";
export const PANDOC_BYTES = 58_580_800;
const CORE_URL = `https://cdn.jsdelivr.net/npm/${PANDOC_PKG}/src/core.js/+esm`;
const WASM_URL = `https://unpkg.com/${PANDOC_PKG}/src/pandoc.wasm`;

export type PandocResult = { stdout: string; stderr: string; warnings: { pretty?: string; type?: string }[]; files: Record<string, Blob>; mediaFiles?: Record<string, Blob> };
export type Pandoc = { convert: (options: Record<string, unknown>, stdin: string | null, files: Record<string, Blob | string>) => Promise<PandocResult> };
type Core = { createPandocInstance: (wasm: ArrayBuffer) => Promise<Pandoc> };

let P: Promise<Pandoc> | null = null;

/** Load pandoc once per page. onProgress gets 0..1 for the wasm download. */
export function loadPandoc(onProgress: (f: number) => void): Promise<Pandoc> {
  if (!P) {
    let got = 0;
    P = Promise.all([
      import(/* webpackIgnore: true */ CORE_URL as string) as Promise<Core>,
      fetchWithProgress(WASM_URL, (n) => {
        got += n;
        onProgress(Math.min(1, got / PANDOC_BYTES));
      }),
    ])
      .then(([core, wasm]) => core.createPandocInstance(wasm))
      .catch((e) => {
        P = null;
        throw e;
      });
  }
  return P;
}

/** Let React paint the busy state before pandoc blocks the main thread. */
export const nextFrame = () => new Promise((r) => setTimeout(r, 30));

const base = (p: string) => p.replace(/^.*[\\/]/, "");

/**
 * pandoc-wasm keeps files in one flat folder, so \includegraphics{fig/a.png} and \input{sections/b} are rewritten
 * to bare file names and uploaded files are stored by their base name.
 */
export function flattenTexPaths(tex: string) {
  return tex
    .replace(/(\\includegraphics\s*(?:\[[^\]]*\])?\s*\{)([^}]*)\}/g, (_, a, p) => `${a}${base(p.trim())}}`)
    .replace(/(\\(?:input|include|subfile)\s*\{)([^}]*)\}/g, (_, a, p) => `${a}${base(p.trim())}}`)
    .replace(/\\graphicspath\s*\{(\{[^}]*\})*\}/g, "");
}

export const flatName = base;
