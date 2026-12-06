// Recipe chain engine (CyberChef style): a list of operations applied in order to text or bytes.
// Pure apart from CompressionStream (browser and node 18+) and hash-wasm (loaded on demand).
// Our own code; CyberChef was studied for behaviour only.
import { fromBase64, parseHex, toBase64, toHex, utf8 } from "../_encode/bytes";

export type Data = string | Uint8Array;
export type ArgVal = string | number | boolean;
export type Args = Record<string, ArgVal>;
export type ArgSpec =
  | { key: string; kind: "text"; def: string; mono?: boolean }
  | { key: string; kind: "number"; def: number; min?: number; max?: number }
  | { key: string; kind: "select"; def: string; options: string[] }
  | { key: string; kind: "bool"; def: boolean };
export type Cat = "encoding" | "hash" | "text" | "lines" | "json" | "compression" | "web";
export type Op = { id: string; cat: Cat; args?: ArgSpec[]; run: (d: Data, a: Args) => Data | Promise<Data> };

/** Error with a string-table code (t[`err_${code}`]) and an optional detail. */
export class StepError extends Error {
  constructor(public code: string, public detail = "") {
    super(code);
  }
}

const dec = (b: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    throw new StepError("notText");
  }
};
export const asText = (d: Data) => (typeof d === "string" ? d : dec(d));
export const asBytes = (d: Data) => (typeof d === "string" ? utf8(d) : d);

/** Bytes that are valid UTF-8 become text; anything else stays bytes. */
export function settle(d: Data): Data {
  if (typeof d === "string") return d;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(d);
  } catch {
    return d;
  }
}

// ---------- helpers ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function toBase32(b: Uint8Array) {
  let out = "",
    acc = 0,
    bits = 0;
  for (const x of b) {
    acc = ((acc << 8) | x) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += B32[(acc >> bits) & 31];
    }
  }
  if (bits) out += B32[(acc << (5 - bits)) & 31];
  while (out.length % 8) out += "=";
  return out;
}
export function fromBase32(s: string) {
  const clean = s.replace(/[\s=]/g, "").toUpperCase();
  if (/[^A-Z2-7]/.test(clean)) throw new StepError("badBase32");
  const out: number[] = [];
  let acc = 0,
    bits = 0;
  for (const ch of clean) {
    acc = ((acc << 5) | B32.indexOf(ch)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
    }
  }
  return new Uint8Array(out);
}

const words = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const lines = (s: string) => s.split(/\r?\n/);
const rotN = (s: string, n: number) => {
  const k = (((n % 26) + 26) % 26) as number;
  return s.replace(/[a-z]/gi, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + k) % 26) + base);
  });
};
const HTML_NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", euro: "€", pound: "£", yen: "¥", cent: "¢", deg: "°", times: "×", divide: "÷", middot: "·", bull: "•", sect: "§", para: "¶", laquo: "«", raquo: "»" };
function htmlDecode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return HTML_NAMED[e.toLowerCase()] ?? HTML_NAMED[e] ?? m;
  });
}
function htmlEncode(s: string, all: boolean) {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === "&") out += "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else if (ch === "'") out += "&#39;";
    else if (all && cp > 126) out += `&#${cp};`;
    else out += ch;
  }
  return out;
}
function sortedKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortedKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortedKeys((v as Record<string, unknown>)[k])]));
  return v;
}
function parseJson(s: string) {
  try {
    return JSON.parse(s);
  } catch (e) {
    throw new StepError("badJson", (e as Error).message);
  }
}
function makeRegex(src: string, flags: string) {
  try {
    return new RegExp(src, flags);
  } catch (e) {
    throw new StepError("badRegex", (e as Error).message);
  }
}
async function stream(d: Uint8Array, fmt: "gzip" | "deflate" | "deflate-raw", decompress: boolean): Promise<Uint8Array> {
  const C = decompress ? (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream : (globalThis as { CompressionStream?: typeof CompressionStream }).CompressionStream;
  if (!C) throw new StepError("noCompression");
  try {
    const s = new Blob([d as BlobPart]).stream().pipeThrough(new C(fmt) as unknown as TransformStream<Uint8Array, Uint8Array>);
    return new Uint8Array(await new Response(s).arrayBuffer());
  } catch {
    throw new StepError(decompress ? "badCompressed" : "compressFailed");
  }
}
function b64urlJson(part: string) {
  try {
    return JSON.parse(new TextDecoder().decode(fromBase64(part)));
  } catch {
    throw new StepError("badJwt");
  }
}
const URL_RE = /\bhttps?:\/\/[^\s<>"'`)\]]+/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
async function hash(name: "md5" | "sha1" | "sha256" | "sha512" | "sha3-256" | "crc32" | "xxhash64", d: Data) {
  const w = await import("hash-wasm");
  const b = asBytes(d);
  switch (name) {
    case "md5":
      return w.md5(b);
    case "sha1":
      return w.sha1(b);
    case "sha256":
      return w.sha256(b);
    case "sha512":
      return w.sha512(b);
    case "sha3-256":
      return w.sha3(b, 256);
    case "crc32":
      return w.crc32(b);
    case "xxhash64":
      return w.xxhash64(b);
  }
}

// ---------- operations ----------
export const OPS: Op[] = [
  // Encoding
  { id: "to-base64", cat: "encoding", args: [{ key: "url", kind: "bool", def: false }], run: (d, a) => toBase64(asBytes(d), !!a.url, !a.url) },
  {
    id: "from-base64",
    cat: "encoding",
    run: (d) => {
      try {
        return fromBase64(asText(d));
      } catch {
        throw new StepError("badBase64");
      }
    },
  },
  { id: "to-base32", cat: "encoding", run: (d) => toBase32(asBytes(d)) },
  { id: "from-base32", cat: "encoding", run: (d) => fromBase32(asText(d)) },
  { id: "to-hex", cat: "encoding", args: [{ key: "sep", kind: "select", def: "space", options: ["none", "space", "colon", "0x"] }, { key: "upper", kind: "bool", def: false }], run: (d, a) => {
    const b = asBytes(d);
    let s = a.sep === "0x" ? Array.from(b, (x) => "0x" + x.toString(16).padStart(2, "0")).join(" ") : toHex(b, a.sep === "space" ? " " : a.sep === "colon" ? ":" : "");
    if (a.upper) s = s.toUpperCase().replace(/0X/g, "0x");
    return s;
  } },
  {
    id: "from-hex",
    cat: "encoding",
    run: (d) => {
      try {
        return parseHex(asText(d));
      } catch {
        throw new StepError("badHex");
      }
    },
  },
  { id: "to-binary", cat: "encoding", run: (d) => Array.from(asBytes(d), (x) => x.toString(2).padStart(8, "0")).join(" ") },
  {
    id: "from-binary",
    cat: "encoding",
    run: (d) => {
      const s = asText(d).replace(/[\s,]/g, "");
      if (/[^01]/.test(s) || s.length % 8) throw new StepError("badBinary");
      return new Uint8Array(s.match(/.{8}/g)?.map((x) => parseInt(x, 2)) ?? []);
    },
  },
  { id: "to-charcodes", cat: "encoding", args: [{ key: "base", kind: "select", def: "10", options: ["10", "16"] }], run: (d, a) => Array.from(asText(d), (ch) => ch.codePointAt(0)!.toString(Number(a.base))).join(" ") },
  {
    id: "from-charcodes",
    cat: "encoding",
    args: [{ key: "base", kind: "select", def: "10", options: ["10", "16"] }],
    run: (d, a) => {
      const parts = asText(d).trim().split(/[\s,;]+/).filter(Boolean);
      return parts
        .map((p) => {
          const n = parseInt(p.replace(/^(0x|u\+)/i, ""), Number(a.base));
          if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) throw new StepError("badCharcode", p);
          return String.fromCodePoint(n);
        })
        .join("");
    },
  },
  { id: "url-encode", cat: "encoding", args: [{ key: "all", kind: "bool", def: false }], run: (d, a) => (a.all ? encodeURIComponent(asText(d)) : encodeURI(asText(d))) },
  {
    id: "url-decode",
    cat: "encoding",
    args: [{ key: "plus", kind: "bool", def: true }],
    run: (d, a) => {
      const s = a.plus ? asText(d).replace(/\+/g, " ") : asText(d);
      try {
        return decodeURIComponent(s);
      } catch {
        throw new StepError("badUrlEncoding");
      }
    },
  },
  { id: "html-encode", cat: "encoding", args: [{ key: "all", kind: "bool", def: false }], run: (d, a) => htmlEncode(asText(d), !!a.all) },
  { id: "html-decode", cat: "encoding", run: (d) => htmlDecode(asText(d)) },
  {
    id: "unicode-escape",
    cat: "encoding",
    args: [{ key: "all", kind: "bool", def: false }],
    run: (d, a) => {
      let out = "";
      for (const ch of asText(d)) {
        const cp = ch.codePointAt(0)!;
        if (!a.all && cp >= 32 && cp < 127) out += ch;
        else if (cp > 0xffff) out += `\\u{${cp.toString(16)}}`;
        else out += "\\u" + cp.toString(16).padStart(4, "0");
      }
      return out;
    },
  },
  {
    id: "unicode-unescape",
    cat: "encoding",
    run: (d) =>
      asText(d).replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|\\U([0-9a-f]{8})/gi, (m, a: string, b: string, c: string, e: string) => {
        const cp = parseInt(a ?? b ?? c ?? e, 16);
        return cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }),
  },
  { id: "rot13", cat: "encoding", args: [{ key: "n", kind: "number", def: 13, min: -25, max: 25 }], run: (d, a) => rotN(asText(d), Number(a.n) || 0) },
  { id: "rot47", cat: "encoding", run: (d) => asText(d).replace(/[!-~]/g, (ch) => String.fromCharCode(33 + ((ch.charCodeAt(0) - 33 + 47) % 94))) },
  {
    id: "punycode",
    cat: "encoding",
    args: [{ key: "dir", kind: "select", def: "encode", options: ["encode", "decode"] }],
    run: (d, a) =>
      lines(asText(d))
        .map((l) => {
          const h = l.trim();
          if (!h) return l;
          if (a.dir === "decode") return domainToUnicode(h);
          try {
            return new URL("http://" + h).hostname;
          } catch {
            throw new StepError("badDomain", h);
          }
        })
        .join("\n"),
  },
  // Hashes
  ...(["md5", "sha1", "sha256", "sha512", "sha3-256", "crc32", "xxhash64"] as const).map((h): Op => ({ id: h, cat: "hash", run: (d) => hash(h, d) })),
  // Text
  { id: "upper", cat: "text", run: (d) => asText(d).toUpperCase() },
  { id: "lower", cat: "text", run: (d) => asText(d).toLowerCase() },
  { id: "title", cat: "text", run: (d) => asText(d).toLowerCase().replace(/(^|[\s\-_(["'])(\p{L})/gu, (_, p: string, ch: string) => p + ch.toUpperCase()) },
  { id: "swap-case", cat: "text", run: (d) => Array.from(asText(d), (ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase())).join("") },
  { id: "camel", cat: "text", run: (d) => lines(asText(d)).map((l) => words(l).map((w, i) => (i ? cap(w) : w.toLowerCase())).join("")).join("\n") },
  { id: "pascal", cat: "text", run: (d) => lines(asText(d)).map((l) => words(l).map(cap).join("")).join("\n") },
  { id: "snake", cat: "text", run: (d) => lines(asText(d)).map((l) => words(l).map((w) => w.toLowerCase()).join("_")).join("\n") },
  { id: "kebab", cat: "text", run: (d) => lines(asText(d)).map((l) => words(l).map((w) => w.toLowerCase()).join("-")).join("\n") },
  { id: "constant", cat: "text", run: (d) => lines(asText(d)).map((l) => words(l).map((w) => w.toUpperCase()).join("_")).join("\n") },
  { id: "reverse", cat: "text", run: (d) => Array.from(asText(d)).reverse().join("") },
  { id: "trim", cat: "text", run: (d) => asText(d).trim() },
  { id: "collapse-ws", cat: "text", run: (d) => lines(asText(d)).map((l) => l.replace(/[ \t ]+/g, " ").trim()).join("\n") },
  { id: "remove-ws", cat: "text", run: (d) => asText(d).replace(/\s+/g, "") },
  {
    id: "find-replace",
    cat: "text",
    args: [
      { key: "find", kind: "text", def: "", mono: true },
      { key: "replace", kind: "text", def: "", mono: true },
      { key: "regex", kind: "bool", def: false },
      { key: "ci", kind: "bool", def: false },
    ],
    run: (d, a) => {
      const s = asText(d);
      const find = String(a.find);
      if (!find) return s;
      const re = a.regex ? makeRegex(find, a.ci ? "gi" : "g") : makeRegex(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), a.ci ? "gi" : "g");
      const rep = String(a.replace).replace(/\\n/g, "\n").replace(/\\t/g, "\t");
      return a.regex ? s.replace(re, rep) : s.replace(re, () => rep);
    },
  },
  {
    id: "regex-extract",
    cat: "text",
    args: [
      { key: "pattern", kind: "text", def: "\\d+", mono: true },
      { key: "ci", kind: "bool", def: false },
    ],
    run: (d, a) => {
      const re = makeRegex(String(a.pattern) || "(?:)", a.ci ? "gi" : "g");
      const out: string[] = [];
      for (const m of asText(d).matchAll(re)) {
        if (m[0] === "" && out.length > 10000) break;
        if (m[0] !== "") out.push(m.length > 1 && m[1] !== undefined ? m.slice(1).filter((x) => x !== undefined).join("\t") : m[0]);
      }
      return out.join("\n");
    },
  },
  { id: "strip-accents", cat: "text", run: (d) => asText(d).normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC") },
  { id: "normalize", cat: "text", args: [{ key: "form", kind: "select", def: "NFC", options: ["NFC", "NFD", "NFKC", "NFKD"] }], run: (d, a) => asText(d).normalize(String(a.form) as "NFC") },
  {
    id: "count",
    cat: "text",
    run: (d) => {
      const s = asText(d);
      const w = s.trim() ? s.trim().split(/\s+/).length : 0;
      return `characters: ${Array.from(s).length}\nbytes: ${utf8(s).length}\nwords: ${w}\nlines: ${s ? lines(s).length : 0}`;
    },
  },
  // Lines
  {
    id: "sort-lines",
    cat: "lines",
    args: [
      { key: "order", kind: "select", def: "asc", options: ["asc", "desc"] },
      { key: "numeric", kind: "bool", def: false },
      { key: "ci", kind: "bool", def: true },
    ],
    run: (d, a) => {
      const coll = new Intl.Collator(undefined, { numeric: !!a.numeric, sensitivity: a.ci ? "base" : "variant" });
      const out = lines(asText(d)).sort(coll.compare);
      return (a.order === "desc" ? out.reverse() : out).join("\n");
    },
  },
  { id: "unique-lines", cat: "lines", args: [{ key: "ci", kind: "bool", def: false }], run: (d, a) => {
    const seen = new Set<string>();
    return lines(asText(d)).filter((l) => {
      const k = a.ci ? l.toLowerCase() : l;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).join("\n");
  } },
  { id: "reverse-lines", cat: "lines", run: (d) => lines(asText(d)).reverse().join("\n") },
  { id: "remove-empty", cat: "lines", run: (d) => lines(asText(d)).filter((l) => l.trim()).join("\n") },
  { id: "number-lines", cat: "lines", args: [{ key: "start", kind: "number", def: 1 }], run: (d, a) => {
    const ls = lines(asText(d));
    const start = Number(a.start) || 0;
    const w = String(start + ls.length - 1).length;
    return ls.map((l, i) => `${String(start + i).padStart(w)}  ${l}`).join("\n");
  } },
  { id: "head", cat: "lines", args: [{ key: "n", kind: "number", def: 10, min: 0 }], run: (d, a) => lines(asText(d)).slice(0, Math.max(0, Number(a.n) || 0)).join("\n") },
  // JSON
  { id: "json-beautify", cat: "json", args: [{ key: "indent", kind: "select", def: "2", options: ["2", "4", "tab"] }], run: (d, a) => JSON.stringify(parseJson(asText(d)), null, a.indent === "tab" ? "\t" : Number(a.indent)) },
  { id: "json-minify", cat: "json", run: (d) => JSON.stringify(parseJson(asText(d))) },
  { id: "json-sort-keys", cat: "json", run: (d) => JSON.stringify(sortedKeys(parseJson(asText(d))), null, 2) },
  { id: "json-escape", cat: "json", run: (d) => JSON.stringify(asText(d)) },
  {
    id: "json-unescape",
    cat: "json",
    run: (d) => {
      const s = asText(d).trim();
      const v = parseJson(s.startsWith('"') ? s : `"${s}"`);
      if (typeof v !== "string") throw new StepError("badJsonString");
      return v;
    },
  },
  // Compression
  { id: "gzip", cat: "compression", run: (d) => stream(asBytes(d), "gzip", false) },
  { id: "gunzip", cat: "compression", run: (d) => stream(asBytes(d), "gzip", true) },
  { id: "deflate", cat: "compression", args: [{ key: "raw", kind: "bool", def: false }], run: (d, a) => stream(asBytes(d), a.raw ? "deflate-raw" : "deflate", false) },
  { id: "inflate", cat: "compression", args: [{ key: "raw", kind: "bool", def: false }], run: (d, a) => stream(asBytes(d), a.raw ? "deflate-raw" : "deflate", true) },
  // Web
  {
    id: "jwt-decode",
    cat: "web",
    args: [{ key: "part", kind: "select", def: "both", options: ["both", "header", "payload"] }],
    run: (d, a) => {
      const parts = asText(d).trim().replace(/^Bearer\s+/i, "").split(".");
      if (parts.length < 2) throw new StepError("badJwt");
      const header = b64urlJson(parts[0]);
      const payload = b64urlJson(parts[1]);
      const v = a.part === "header" ? header : a.part === "payload" ? payload : { header, payload };
      return JSON.stringify(v, null, 2);
    },
  },
  { id: "defang", cat: "web", run: (d) => asText(d).replace(/\bhttp(s?):\/\//gi, "hxxp$1://").replace(/(\w)\.(?=\w)/g, "$1[.]").replace(/@/g, "[@]") },
  { id: "refang", cat: "web", run: (d) => asText(d).replace(/hxxp(s?):\/\//gi, "http$1://").replace(/\[\.\]|\(\.\)|\{\.\}/g, ".").replace(/\[@\]|\[at\]/gi, "@") },
  { id: "extract-urls", cat: "web", args: [{ key: "unique", kind: "bool", def: true }], run: (d, a) => {
    const m = (asText(d).match(URL_RE) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ""));
    return (a.unique ? [...new Set(m)] : m).join("\n");
  } },
  { id: "extract-emails", cat: "web", args: [{ key: "unique", kind: "bool", def: true }], run: (d, a) => {
    const m = asText(d).match(EMAIL_RE) ?? [];
    return (a.unique ? [...new Set(m.map((x) => x.toLowerCase()))] : m).join("\n");
  } },
  {
    id: "parse-url",
    cat: "web",
    run: (d) => {
      const s = asText(d).trim();
      let u: URL;
      try {
        u = new URL(s);
      } catch {
        throw new StepError("badUrl");
      }
      const rows: [string, string][] = [
        ["protocol", u.protocol],
        ["host", u.hostname],
        ["port", u.port],
        ["path", u.pathname],
        ["hash", u.hash],
      ];
      if (u.username) rows.splice(1, 0, ["user", u.username]);
      const q = [...u.searchParams].map(([k, v]) => `  ${k} = ${v}`);
      return rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).concat(q.length ? ["query:", ...q] : []).join("\n");
    },
  },
];
export const OP_BY_ID: Record<string, Op> = Object.fromEntries(OPS.map((o) => [o.id, o]));
export const CATS: Cat[] = ["encoding", "hash", "text", "lines", "json", "compression", "web"];

// Punycode decode (RFC 3492), small and self-contained, for "xn--" labels.
function domainToUnicode(host: string) {
  return host
    .split(".")
    .map((label) => (label.toLowerCase().startsWith("xn--") ? punyDecode(label.slice(4)) : label))
    .join(".");
}
function punyDecode(input: string) {
  const base = 36,
    tMin = 1,
    tMax = 26,
    skew = 38,
    damp = 700;
  const out: number[] = [];
  let n = 128,
    i = 0,
    bias = 72;
  let b = input.lastIndexOf("-");
  if (b < 0) b = 0;
  for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
  const digit = (c: number) => (c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base);
  const adapt = (delta: number, num: number, first: boolean) => {
    let k = 0;
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / num);
    for (; delta > ((base - tMin) * tMax) >> 1; k += base) delta = Math.floor(delta / (base - tMin));
    return Math.floor(k + ((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length; ) {
    const oldi = i;
    for (let w = 1, k = base; ; k += base) {
      if (idx >= input.length) throw new StepError("badDomain", input);
      const dg = digit(input.charCodeAt(idx++));
      if (dg >= base) throw new StepError("badDomain", input);
      i += dg * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (dg < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

// ---------- recipe ----------
export type Step = { op: string; args: Args; off?: boolean };

export function defaults(op: Op): Args {
  return Object.fromEntries((op.args ?? []).map((a) => [a.key, a.def]));
}
export function newStep(id: string): Step {
  return { op: id, args: defaults(OP_BY_ID[id]) };
}

/** Readable recipe text: `from-base64|gunzip|json-beautify:indent=4`, `!` marks a disabled step. */
export function serialize(steps: Step[]): string {
  return steps
    .map((s) => {
      const op = OP_BY_ID[s.op];
      const changed = (op?.args ?? []).filter((a) => s.args[a.key] !== a.def).map((a) => {
        const v = s.args[a.key];
        return `${a.key}=${typeof v === "boolean" ? (v ? "1" : "0") : encodeURIComponent(String(v))}`;
      });
      return (s.off ? "!" : "") + s.op + (changed.length ? ":" + changed.join(",") : "");
    })
    .join("|");
}
export function parse(text: string): { steps: Step[]; unknown: string[] } {
  const steps: Step[] = [];
  const unknown: string[] = [];
  for (const raw of text.split("|")) {
    const part = raw.trim();
    if (!part) continue;
    const off = part.startsWith("!");
    const [id, rest] = (off ? part.slice(1) : part).split(/:(.*)/s);
    const op = OP_BY_ID[id];
    if (!op) {
      unknown.push(id);
      continue;
    }
    const args = defaults(op);
    for (const kv of (rest ?? "").split(",")) {
      const [k, v = ""] = kv.split("=");
      const spec = op.args?.find((a) => a.key === k);
      if (!spec) continue;
      let val: string;
      try {
        val = decodeURIComponent(v);
      } catch {
        val = v;
      }
      if (spec.kind === "bool") args[k] = val === "1" || val === "true";
      else if (spec.kind === "number") args[k] = Number.isFinite(Number(val)) ? Number(val) : spec.def;
      else if (spec.kind === "select") args[k] = spec.options.includes(val) ? val : spec.def;
      else args[k] = val;
    }
    steps.push({ op: id, args, ...(off ? { off } : {}) });
  }
  return { steps, unknown };
}

export type StepResult = { ok: true; ms: number; out: Data } | { ok: false; code: string; detail: string } | { skipped: true };
export async function bake(input: Data, steps: Step[]): Promise<{ results: StepResult[]; out: Data | null; failedAt: number }> {
  const results: StepResult[] = [];
  let cur: Data = input;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.off) {
      results.push({ skipped: true });
      continue;
    }
    const t0 = performance.now();
    try {
      cur = settle(await OP_BY_ID[s.op].run(cur, s.args));
      results.push({ ok: true, ms: performance.now() - t0, out: cur });
    } catch (e) {
      const err = e instanceof StepError ? e : new StepError("generic", (e as Error)?.message ?? String(e));
      results.push({ ok: false, code: err.code, detail: err.detail });
      for (let j = i + 1; j < steps.length; j++) results.push({ skipped: true });
      return { results, out: null, failedAt: i };
    }
  }
  return { results, out: cur, failedAt: -1 };
}

/** Decode steps that fit the input (CyberChef's "Magic", only the obvious cases). Most likely first. */
export function suggest(input: string): string[] {
  const s = input.trim();
  if (!s || s.length > 200000) return [];
  const out: string[] = [];
  if (/^(Bearer\s+)?eyJ[\w-]+\.eyJ[\w-]+\.[\w-]*$/.test(s)) out.push("jwt-decode");
  if (/^[{[]/.test(s)) {
    try {
      JSON.parse(s);
      out.push("json-beautify");
    } catch {}
  }
  if (/^([01]{8}[\s,]*)+$/.test(s)) out.push("from-binary");
  else if (/^(0x)?([0-9a-f]{2}([\s:,-]|0x)*)+$/i.test(s) && s.replace(/0x|[\s:,-]/gi, "").length % 2 === 0 && s.length >= 4) out.push("from-hex");
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(s.replace(/\s+/g, "")) && s.length >= 8 && !/^[0-9a-f]+$/i.test(s) && s.replace(/\s+/g, "").replace(/=+$/, "").length % 4 !== 1) {
    try {
      const b = fromBase64(s);
      if (b[0] === 0x1f && b[1] === 0x8b) out.push("from-base64|gunzip");
      else if (b[0] === 0x78 && [0x01, 0x5e, 0x9c, 0xda].includes(b[1])) out.push("from-base64|inflate");
      else {
        let printable = 0;
        const txt = new TextDecoder().decode(b);
        for (const ch of txt) if (/[\p{L}\p{N}\p{P}\p{Zs}\n\r\t]/u.test(ch)) printable++;
        if (printable / Math.max(1, Array.from(txt).length) > 0.85) out.push("from-base64");
      }
    } catch {}
  }
  if (/^[A-Z2-7]+=*$/.test(s) && s.length >= 8 && s.length % 8 === 0 && !out.includes("from-base64")) out.push("from-base32");
  if (/%[0-9a-f]{2}/i.test(s)) out.push("url-decode");
  if (/&(#x?[0-9a-f]+|[a-z]+);/i.test(s)) out.push("html-decode");
  if (/\\u[0-9a-f]{4}|\\u\{[0-9a-f]+\}|\\x[0-9a-f]{2}/i.test(s)) out.push("unicode-unescape");
  if (/\bhxxps?:\/\/|\[\.\]/i.test(s)) out.push("refang");
  if (/(^|\.)xn--/i.test(s) && !/\s/.test(s)) out.push("punycode:dir=decode");
  return out.slice(0, 4);
}

export type Preset = { id: string; recipe: string; input: string };
export const PRESETS: Preset[] = [
  { id: "b64", recipe: "from-base64", input: "SGVsbG8sIE5pZmtpdCEgVGhpcyB0ZXh0IHdhcyBCYXNlNjQgZW5jb2RlZC4=" },
  { id: "b64gz", recipe: "from-base64|gunzip|json-beautify", input: "H4sIAAAAAAAAAw3IMQ6AIAxA0auYzrIZBw/hBYwDSDGVUAiFQY13t9v/7wW2CWGBlUKkBiNEYq9f8aCCg8eUFaVhEVg2CDUn46zgPCmfnR8qGpdkNg5tbxRu2L8f3DbzxFcAAAA=" },
  { id: "gzb64", recipe: "gzip|to-base64", input: '{"name":"Nifkit","tools":1649}' },
  { id: "urljson", recipe: "url-decode|json-beautify", input: "%7B%22q%22%3A%22caf%C3%A9%20near%20me%22%2C%22page%22%3A2%2C%22tags%22%3A%5B%22a%22%2C%22b%22%5D%7D" },
  { id: "jwt", recipe: "jwt-decode:part=payload", input: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTUxNjIzOTAyMn0.4_8Q2PpXl6oBR8cEwP6JRXvPh_n7ZK6IuOXCtvHB1QE" },
  { id: "hex", recipe: "from-hex", input: "48 65 6c 6c 6f 20 77 6f 72 6c 64 21" },
  { id: "sha", recipe: "trim|sha256", input: "  password123  " },
  { id: "slug", recipe: "strip-accents|kebab", input: "Crème Brûlée: A Café Classic!" },
  { id: "dedupe", recipe: "trim|remove-empty|unique-lines:ci=1|sort-lines", input: "banana\nApple\n\ncherry\napple\nBanana\n" },
];
