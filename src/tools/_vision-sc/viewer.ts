// File type sniffing and small formatters for the file viewer. Pure functions, no DOM.

export type Kind = "pdf" | "image" | "video" | "audio" | "docx" | "sheet" | "markdown" | "html" | "json" | "text" | "zip" | "binary";

const EXT: Record<string, Kind> = {};
const add = (k: Kind, list: string) => list.split(" ").forEach((e) => (EXT[e] = k));
add("pdf", "pdf");
add("image", "png jpg jpeg gif webp avif bmp ico svg apng jfif");
add("video", "mp4 webm mov m4v ogv mkv");
add("audio", "mp3 wav ogg oga m4a aac flac opus weba");
add("docx", "docx");
add("sheet", "xlsx xlsm xlsb xls ods fods csv tsv numbers");
add("markdown", "md markdown mdown mkd");
add("html", "html htm xhtml");
add("json", "json geojson jsonld webmanifest ipynb");
add("zip", "zip jar apk epub odt odp");
add(
  "text",
  "txt log ini cfg conf env toml yaml yml xml rss atom srt vtt ass ssa css scss less js mjs cjs jsx ts tsx py rb php java kt go rs c h cpp hpp cs swift sh bash zsh ps1 bat sql graphql gql r m lua pl dart vue svelte astro tex bib diff patch gitignore dockerfile makefile properties rst adoc org",
);

export function ext(name: string) {
  const base = name.toLowerCase().split(/[\\/]/).pop() ?? "";
  if (!base.includes(".")) return base; // "Dockerfile", "Makefile"
  return base.slice(base.lastIndexOf(".") + 1);
}

const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Looks like text: valid UTF-8 (or UTF-16 with BOM) and almost no control bytes in the first few KB. */
export function looksText(b: Uint8Array) {
  if (starts(b, [0xff, 0xfe]) || starts(b, [0xfe, 0xff])) return true;
  const n = Math.min(b.length, 8192);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const x = b[i];
    if (x === 0) return false;
    if (x < 32 && x !== 9 && x !== 10 && x !== 13 && x !== 12 && x !== 27) bad++;
  }
  if (bad > n * 0.02) return false;
  try {
    // Trim a possibly cut multi-byte character at the end of the sample.
    new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, n), { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** Decide how to show a file from its first bytes, its name and its MIME type. Magic bytes win over the name. */
export function sniff(head: Uint8Array, name: string, mime = ""): Kind {
  const e = ext(name);
  if (starts(head, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  if (starts(head, [0x89, 0x50, 0x4e, 0x47]) || starts(head, [0xff, 0xd8, 0xff]) || starts(head, [0x47, 0x49, 0x46, 0x38])) return "image";
  if (starts(head, [0x52, 0x49, 0x46, 0x46]) && starts(head, [0x57, 0x45, 0x42, 0x50], 8)) return "image";
  if (starts(head, [0x52, 0x49, 0x46, 0x46]) && starts(head, [0x57, 0x41, 0x56, 0x45], 8)) return "audio";
  if (starts(head, [0x50, 0x4b, 0x03, 0x04]) || starts(head, [0x50, 0x4b, 0x05, 0x06])) {
    if (e === "docx") return "docx";
    if (EXT[e] === "sheet") return "sheet";
    return "zip";
  }
  if (starts(head, [0xd0, 0xcf, 0x11, 0xe0])) return EXT[e] === "sheet" ? "sheet" : "binary";
  if (EXT[e]) return EXT[e];
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/json") return "json";
  if (mime === "text/html") return "html";
  if (mime === "text/markdown") return "markdown";
  return looksText(head) ? "text" : "binary";
}

/** Decode text bytes, honouring a UTF-16 or UTF-8 BOM. */
export function decodeText(b: Uint8Array) {
  if (starts(b, [0xff, 0xfe])) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (starts(b, [0xfe, 0xff])) return new TextDecoder("utf-16be").decode(b.subarray(2));
  return new TextDecoder("utf-8").decode(starts(b, [0xef, 0xbb, 0xbf]) ? b.subarray(3) : b);
}

/** Classic hex dump: offset, 16 hex bytes, printable ASCII. */
export function hexDump(b: Uint8Array, max = 4096) {
  const out: string[] = [];
  const n = Math.min(b.length, max);
  for (let off = 0; off < n; off += 16) {
    const row = b.subarray(off, Math.min(off + 16, n));
    const hex = [...row].map((x) => x.toString(16).padStart(2, "0"));
    const left = hex.slice(0, 8).join(" ");
    const right = hex.slice(8).join(" ");
    const ascii = [...row].map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : ".")).join("");
    out.push(`${off.toString(16).padStart(8, "0")}  ${left.padEnd(23)}  ${right.padEnd(23)}  ${ascii}`);
  }
  return out.join("\n");
}

/** Pretty JSON when it parses, else null. */
export function prettyJson(s: string): string | null {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return null;
  }
}

/** Line and word counts for text. */
export function textStats(s: string) {
  const lines = s ? s.split(/\r\n|\r|\n/).length : 0;
  const words = (s.match(/\S+/g) ?? []).length;
  return { lines, words, chars: [...s].length };
}
