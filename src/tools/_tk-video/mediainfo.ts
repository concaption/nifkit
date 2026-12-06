// MediaInfoLib (BSD-2-Clause) compiled to wasm by mediainfo.js (BSD-2-Clause), loaded from a pinned jsDelivr URL
// the first time a file is inspected, never at page load. It reads the file in 256 KB chunks straight from the
// File object on this device; nothing is uploaded.
/* eslint-disable @typescript-eslint/no-explicit-any */

const VER = "0.3.5";
const BASE = `https://cdn.jsdelivr.net/npm/mediainfo.js@${VER}/dist`;
/** Download size (script + wasm), in MB, for the UI note. */
export const MEDIAINFO_MB = 2.5;

export type Track = Record<string, unknown> & { "@type": string };

let inst: Promise<any> | null = null;

function load(): Promise<any> {
  if (!inst)
    inst = (async () => {
      const mod = await import(/* webpackIgnore: true */ `${BASE}/esm-bundle/index.min.js` as string);
      return mod.default({ format: "object", full: false, locateFile: () => `${BASE}/MediaInfoModule.wasm` });
    })().catch((e) => {
      inst = null;
      throw e;
    });
  return inst;
}

/** All tracks MediaInfo finds (General first), or throws when the library cannot load. */
export async function mediaInfo(file: File): Promise<Track[]> {
  const mi = await load();
  const res = await mi.analyzeData(
    () => file.size,
    async (size: number, offset: number) => new Uint8Array(await file.slice(offset, offset + size).arrayBuffer()),
  );
  const tracks = (res?.media?.track ?? []) as Track[];
  return tracks;
}

/* ---------- display ---------- */

/** "OverallBitRate_Mode" -> "Overall bit rate mode"; acronyms (ID, HDR) stay upper case. */
export function label(key: string) {
  const words = key
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()));
  const s = words.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`);
const bps = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} Mb/s` : `${Math.round(n / 1000)} kb/s`);
function dur(s: number) {
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${sec.toFixed(3).padStart(6, "0")}`;
}

/** Human value for one field (units added where MediaInfo gives raw numbers). */
export function value(key: string, v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  const n = typeof v === "number" ? v : Number(v);
  const numeric = typeof v === "number" || (typeof v === "string" && v.trim() !== "" && isFinite(n));
  if (numeric) {
    if (/^Duration$|_Duration$|^Delay$/.test(key)) return dur(n);
    if (/BitRate(_Maximum|_Minimum|_Nominal)?$/.test(key)) return bps(n);
    if (/^(FileSize|StreamSize|Stream_Size)$/.test(key)) return bytes(n);
    if (key === "SamplingRate") return `${n.toLocaleString("en-US")} Hz`;
    if (/^(Width|Height|Sampled_Width|Sampled_Height|Stored_Height|Stored_Width)$/.test(key)) return `${n} px`;
    if (key === "FrameRate" || key === "FrameRate_Original") return `${n} fps`;
    if (key === "BitDepth") return `${n} bit`;
    if (key === "Channels") return `${n}`;
  }
  return String(v);
}

/** Fields worth hiding: internal counters that only repeat other rows. */
const HIDE = /^(@type|@typeorder|extra|StreamOrder|Count|StreamCount|StreamKind.*|.*_String\d*|FileExtension|CompleteName|ID_String)$/;

export function rows(track: Track): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(track)) {
    if (HIDE.test(k)) continue;
    if (k === "extra" || (v && typeof v === "object")) continue;
    const s = value(k, v);
    if (s !== "") out.push([label(k), s]);
  }
  const extra = track.extra as Record<string, unknown> | undefined;
  if (extra && typeof extra === "object") for (const [k, v] of Object.entries(extra)) if (v != null && typeof v !== "object") out.push([label(k), String(v)]);
  return out;
}

/** Plain-text report in MediaInfo's classic layout. */
export function report(tracks: Track[], fileName: string): string {
  const lines: string[] = [];
  for (const tr of tracks) {
    lines.push(tr["@type"] + (tr["@typeorder"] ? ` #${tr["@typeorder"]}` : ""));
    const rs = tr["@type"] === "General" ? [["Complete name", fileName] as [string, string], ...rows(tr)] : rows(tr);
    const w = Math.max(...rs.map(([k]) => k.length), 10);
    for (const [k, v] of rs) lines.push(`${k.padEnd(w)} : ${v}`);
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}
