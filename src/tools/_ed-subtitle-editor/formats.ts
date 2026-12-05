// Subtitle model, parsers and writers (SRT, WebVTT, ASS/SSA, SBV, plain text) and timing operations.
// Pure functions, no DOM; unit-tested from the scratch folder.

export type Fmt = "srt" | "vtt" | "ass" | "sbv" | "txt";
export type Cue = {
  id: string;
  start: number; // ms
  end: number; // ms
  text: string; // lines joined with \n; may hold <i>-style tags (srt/vtt) or {\tags} (ass)
  // ASS fields (kept for round trips)
  layer?: number;
  style?: string;
  actor?: string;
  marginL?: number;
  marginR?: number;
  marginV?: number;
  effect?: string;
  // WebVTT fields
  ident?: string;
  settings?: string;
};
export type Doc = {
  format: Fmt;
  cues: Cue[];
  /** ASS: every section before [Events], verbatim. */
  assBefore?: string;
  /** ASS: sections after [Events] (fonts, graphics), verbatim. */
  assAfter?: string;
  /** WebVTT: text after "WEBVTT" on the first line plus STYLE / REGION blocks. */
  vttHeader?: string;
};

export const FORMATS: { id: Fmt; label: string; ext: string; mime: string }[] = [
  { id: "srt", label: "SRT", ext: "srt", mime: "application/x-subrip" },
  { id: "vtt", label: "WebVTT", ext: "vtt", mime: "text/vtt" },
  { id: "ass", label: "ASS", ext: "ass", mime: "text/x-ssa" },
  { id: "sbv", label: "SBV", ext: "sbv", mime: "text/plain" },
  { id: "txt", label: "TXT", ext: "txt", mime: "text/plain" },
];

let n = 0;
export const newId = () => `c${Date.now().toString(36)}${(n++).toString(36)}`;

// ---------------------------------------------------------------- time

/** Parse "1:02:03,456", "02:03.4", "0:00:01.50" (ASS centiseconds) and similar into ms. NaN when invalid. */
export function parseTime(s: string): number {
  const m = /^\s*(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,3}))?\s*$/.exec(s);
  if (!m) {
    const sec = /^\s*(\d+(?:\.\d+)?)\s*s?\s*$/.exec(s);
    return sec ? Math.round(parseFloat(sec[1]) * 1000) : NaN;
  }
  const [, h, mm, ss, frac = "0"] = m;
  return (+(h ?? 0) * 3600 + +mm * 60 + +ss) * 1000 + Math.round(+`0.${frac}` * 1000);
}

const pad = (v: number, w = 2) => String(Math.floor(v)).padStart(w, "0");

/** Format ms. "srt": 00:00:01,000, "vtt"/"sbv"-like: 00:00:01.000, "ass": 0:00:01.00, "short": 1:01.000 or 1:02:03.000. */
export function formatTime(ms: number, kind: "srt" | "vtt" | "ass" | "sbv" | "short" = "vtt"): string {
  ms = Math.max(0, Math.round(ms));
  if (kind === "ass") {
    const cs = Math.round(ms / 10);
    const h = Math.floor(cs / 360000);
    return `${h}:${pad((cs / 6000) % 60)}:${pad((cs / 100) % 60)}.${pad(cs % 100)}`;
  }
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const f = pad(ms % 1000, 3);
  if (kind === "srt") return `${pad(h)}:${pad(m)}:${pad(s)},${f}`;
  if (kind === "sbv") return `${h}:${pad(m)}:${pad(s)}.${f}`;
  if (kind === "short") return h ? `${h}:${pad(m)}:${pad(s)}.${f}` : `${m}:${pad(s)}.${f}`;
  return `${pad(h)}:${pad(m)}:${pad(s)}.${f}`;
}

// ---------------------------------------------------------------- detect + parse

export function detectFormat(text: string, name = ""): Fmt {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "ssa" || ext === "ass") return "ass";
  if (ext === "srt" || ext === "vtt" || ext === "sbv") return ext;
  const head = text.replace(/^\uFEFF/, "").trimStart();
  if (/^WEBVTT/.test(head)) return "vtt";
  if (/^\[Script Info\]/i.test(head) || /^Dialogue:/m.test(head)) return "ass";
  if (/^\d+:\d{2}:\d{2}\.\d{3},\d+:\d{2}:\d{2}\.\d{3}\s*$/m.test(head)) return "sbv";
  if (/-->/.test(head)) return "srt";
  return "txt";
}

const blocks = (text: string) =>
  text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((b) => b.replace(/^\n+|\s+$/g, ""))
    .filter(Boolean);

const TIMING = /^\s*(\S+)\s+-->\s+(\S+)(.*)$/;

function parseSrt(text: string): Doc {
  const cues: Cue[] = [];
  for (const b of blocks(text)) {
    const lines = b.split("\n");
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) continue;
    const m = TIMING.exec(lines[ti]);
    if (!m) continue;
    const start = parseTime(m[1]);
    const end = parseTime(m[2]);
    if (isNaN(start) || isNaN(end)) continue;
    cues.push({ id: newId(), start, end, text: lines.slice(ti + 1).join("\n") });
  }
  return { format: "srt", cues };
}

function parseVtt(text: string): Doc {
  const bs = blocks(text);
  const cues: Cue[] = [];
  const header: string[] = [];
  const first = bs[0] ?? "";
  if (/^WEBVTT/.test(first)) {
    // The header block may also hold metadata lines; keep it as is.
    header.push(first.replace(/^WEBVTT/, ""));
    bs.shift();
  }
  for (const b of bs) {
    if (/^(NOTE)(\s|$)/.test(b)) continue;
    if (/^(STYLE|REGION)(\s|$)/.test(b)) {
      header.push("\n\n" + b);
      continue;
    }
    const lines = b.split("\n");
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) continue;
    const m = TIMING.exec(lines[ti]);
    if (!m) continue;
    const start = parseTime(m[1]);
    const end = parseTime(m[2]);
    if (isNaN(start) || isNaN(end)) continue;
    const cue: Cue = { id: newId(), start, end, text: lines.slice(ti + 1).join("\n") };
    if (ti > 0) cue.ident = lines.slice(0, ti).join(" ");
    if (m[3].trim()) cue.settings = m[3].trim();
    cues.push(cue);
  }
  return { format: "vtt", cues, vttHeader: header.join("") };
}

function parseSbv(text: string): Doc {
  const cues: Cue[] = [];
  for (const b of blocks(text)) {
    const lines = b.split("\n");
    const m = /^\s*([\d:.]+)\s*,\s*([\d:.]+)\s*$/.exec(lines[0]);
    if (!m) continue;
    const start = parseTime(m[1]);
    const end = parseTime(m[2]);
    if (isNaN(start) || isNaN(end)) continue;
    cues.push({ id: newId(), start, end, text: lines.slice(1).join("\n").replace(/\[br\]/gi, "\n") });
  }
  return { format: "sbv", cues };
}

/** Plain text: one cue per non-empty line, laid end to end with a duration that fits the line length. */
function parseTxt(text: string): Doc {
  const cues: Cue[] = [];
  let t = 0;
  for (const raw of text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const dur = Math.min(7000, Math.max(1500, Math.round(line.length * 70)));
    cues.push({ id: newId(), start: t, end: t + dur, text: line });
    t += dur + 100;
  }
  return { format: "txt", cues };
}

const ASS_EVENT_FORMAT = ["Layer", "Start", "End", "Style", "Name", "MarginL", "MarginR", "MarginV", "Effect", "Text"];

function parseAss(text: string): Doc {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const evStart = lines.findIndex((l) => /^\s*\[Events\]\s*$/i.test(l));
  if (evStart < 0) return { format: "ass", cues: [], assBefore: src };
  let evEnd = lines.length;
  for (let i = evStart + 1; i < lines.length; i++)
    if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) {
      evEnd = i;
      break;
    }
  let fields = ASS_EVENT_FORMAT.map((f) => f.toLowerCase());
  const cues: Cue[] = [];
  for (const line of lines.slice(evStart + 1, evEnd)) {
    const fm = /^\s*Format\s*:\s*(.*)$/i.exec(line);
    if (fm) {
      fields = fm[1].split(",").map((f) => f.trim().toLowerCase());
      continue;
    }
    const dm = /^\s*Dialogue\s*:\s*(.*)$/i.exec(line);
    if (!dm) continue;
    const parts = dm[1].split(",");
    const head = parts.slice(0, fields.length - 1);
    const body = parts.slice(fields.length - 1).join(",");
    const get = (k: string) => {
      const i = fields.indexOf(k);
      return i < 0 ? undefined : i === fields.length - 1 ? body : head[i]?.trim();
    };
    const start = parseTime(get("start") ?? "");
    const end = parseTime(get("end") ?? "");
    if (isNaN(start) || isNaN(end)) continue;
    const num = (k: string) => {
      const v = get(k);
      return v === undefined || v === "" ? undefined : parseInt(v, 10) || 0;
    };
    const layer = get("layer");
    cues.push({
      id: newId(),
      start,
      end,
      text: assToText(get("text") ?? ""),
      layer: layer !== undefined && /^\d+$/.test(layer) ? +layer : 0,
      style: get("style") ?? "Default",
      actor: get("name") ?? get("actor") ?? "",
      marginL: num("marginl"),
      marginR: num("marginr"),
      marginV: num("marginv"),
      effect: get("effect") ?? "",
    });
  }
  return {
    format: "ass",
    cues,
    assBefore: lines.slice(0, evStart).join("\n").replace(/\s+$/, ""),
    assAfter: lines.slice(evEnd).join("\n").replace(/\s+$/, ""),
  };
}

/** ASS line breaks to \n (override tags stay). */
const assToText = (s: string) => s.replace(/\\N/g, "\n").replace(/\\n/g, "\n").replace(/\\h/g, "\u00a0");
const textToAss = (s: string) => s.replace(/\r?\n/g, "\\N");

export function parse(text: string, name = "", force?: Fmt): Doc {
  const f = force ?? detectFormat(text, name);
  const doc = f === "srt" ? parseSrt(text) : f === "vtt" ? parseVtt(text) : f === "ass" ? parseAss(text) : f === "sbv" ? parseSbv(text) : parseTxt(text);
  doc.cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return doc;
}

// ---------------------------------------------------------------- tag conversion

/** {\i1}...{\i0} -> <i>...</i>; other override blocks dropped. */
export function assTagsToHtml(s: string) {
  return s
    .replace(/\{([^}]*)\}/g, (_, body: string) => {
      let out = "";
      for (const m of body.matchAll(/\\([biu])([01])/g)) out += m[2] === "1" ? `<${m[1]}>` : `</${m[1]}>`;
      return out;
    })
    .replace(/\u00a0/g, " ");
}
/** <i>...</i> -> {\i1}...{\i0}; other tags dropped. */
export function htmlTagsToAss(s: string) {
  return s.replace(/<(\/?)([biu])>/gi, (_, close: string, tag: string) => `{\\${tag.toLowerCase()}${close ? 0 : 1}}`).replace(/<[^>]+>/g, "");
}
/** Visible text only: no tags of either kind. */
export function plainText(s: string) {
  return s.replace(/\{[^}]*\}/g, "").replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ");
}

// ---------------------------------------------------------------- write

const textFor = (cue: Cue, from: Fmt, to: Fmt) => {
  if (from === "ass" && to !== "ass") return to === "txt" || to === "sbv" ? plainText(cue.text) : assTagsToHtml(cue.text);
  if (from !== "ass" && to === "ass") return htmlTagsToAss(cue.text);
  if (to === "txt" || to === "sbv") return plainText(cue.text);
  return cue.text;
};

export const DEFAULT_ASS_HEADER = `[Script Info]
; Script generated by Nifkit Subtitle editor
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,64,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,3,1,2,40,40,50,1`;

/** Write a document in `to` format. Cues are written in time order and numbered from 1. */
export function write(doc: Doc, to: Fmt): string {
  const cues = [...doc.cues].sort((a, b) => a.start - b.start || a.end - b.end);
  const from = doc.format;
  if (to === "srt") return cues.map((c, i) => `${i + 1}\n${formatTime(c.start, "srt")} --> ${formatTime(c.end, "srt")}\n${textFor(c, from, to)}`).join("\n\n") + "\n";
  if (to === "vtt") {
    const head = "WEBVTT" + (from === "vtt" ? (doc.vttHeader ?? "") : "");
    const body = cues.map((c) => `${c.ident && from === "vtt" ? c.ident + "\n" : ""}${formatTime(c.start, "vtt")} --> ${formatTime(c.end, "vtt")}${c.settings && from === "vtt" ? " " + c.settings : ""}\n${textFor(c, from, to).replace(/-->/g, "->")}`);
    return [head, ...body].join("\n\n") + "\n";
  }
  if (to === "sbv") return cues.map((c) => `${formatTime(c.start, "sbv")},${formatTime(c.end, "sbv")}\n${textFor(c, from, to)}`).join("\n\n") + "\n";
  if (to === "txt") return cues.map((c) => textFor(c, from, to).replace(/\s*\n\s*/g, " ")).join("\n") + "\n";
  // ASS
  const header = from === "ass" && doc.assBefore && /\[V4\+ Styles\]/i.test(doc.assBefore) ? doc.assBefore : DEFAULT_ASS_HEADER;
  const ev = cues.map((c) => {
    const keepStyle = from === "ass" && header === doc.assBefore;
    return `Dialogue: ${c.layer ?? 0},${formatTime(c.start, "ass")},${formatTime(c.end, "ass")},${keepStyle ? (c.style ?? "Default") : "Default"},${c.actor ?? ""},${c.marginL ?? 0},${c.marginR ?? 0},${c.marginV ?? 0},${c.effect ?? ""},${textToAss(textFor(c, from, to))}`;
  });
  const after = from === "ass" && doc.assAfter ? `\n\n${doc.assAfter}` : "";
  return `${header}\n\n[Events]\nFormat: ${ASS_EVENT_FORMAT.join(", ")}\n${ev.join("\n")}${after}\n`;
}

// ---------------------------------------------------------------- analysis

export const visibleChars = (c: Cue) => plainText(c.text).replace(/\s*\n\s*/g, " ").trim().length;
export const cps = (c: Cue) => (c.end > c.start ? visibleChars(c) / ((c.end - c.start) / 1000) : Infinity);

/** Ids of cues that overlap the cue after them (in time order). */
export function overlapIds(cues: Cue[]): Set<string> {
  const s = [...cues].sort((a, b) => a.start - b.start);
  const out = new Set<string>();
  let maxEnd = -1;
  let maxId = "";
  for (const c of s) {
    if (c.start < maxEnd) {
      out.add(c.id);
      out.add(maxId);
    }
    if (c.end > maxEnd) (maxEnd = c.end), (maxId = c.id);
  }
  return out;
}

// ---------------------------------------------------------------- operations

export const sortCues = (cues: Cue[]) => [...cues].sort((a, b) => a.start - b.start || a.end - b.end);

export function shiftCues(cues: Cue[], delta: number, ids?: Set<string>): Cue[] {
  return cues.map((c) => (!ids || ids.has(c.id) ? { ...c, start: Math.max(0, c.start + delta), end: Math.max(0, c.end + delta) } : c));
}

/** Two-point sync: the time `a1` moves to `b1` and `a2` to `b2`; everything between and beyond scales linearly. */
export function stretchCues(cues: Cue[], a1: number, b1: number, a2: number, b2: number, ids?: Set<string>): Cue[] {
  if (a1 === a2) return cues;
  const k = (b2 - b1) / (a2 - a1);
  const f = (t: number) => Math.max(0, Math.round(b1 + (t - a1) * k));
  return cues.map((c) => (!ids || ids.has(c.id) ? { ...c, start: f(c.start), end: f(c.end) } : c));
}

/** Retime subtitles made for `from` fps video to play against `to` fps video (e.g. 23.976 -> 25 PAL speed-up). */
export function convertFps(cues: Cue[], from: number, to: number, ids?: Set<string>): Cue[] {
  const k = from / to;
  return cues.map((c) => (!ids || ids.has(c.id) ? { ...c, start: Math.round(c.start * k), end: Math.round(c.end * k) } : c));
}

/** Split a cue at `at` ms. Text splits at the line break or word nearest its share of the duration. */
export function splitCue(c: Cue, at: number): [Cue, Cue] | null {
  if (at <= c.start + 50 || at >= c.end - 50) at = Math.round((c.start + c.end) / 2);
  const share = (at - c.start) / (c.end - c.start);
  let a: string;
  let b: string;
  const lines = c.text.split("\n");
  if (lines.length > 1) {
    const k = Math.max(1, Math.min(lines.length - 1, Math.round(lines.length * share)));
    a = lines.slice(0, k).join("\n");
    b = lines.slice(k).join("\n");
  } else {
    const words = c.text.split(/(\s+)/);
    const target = c.text.length * share;
    let len = 0;
    let cut = 0;
    for (let i = 0; i < words.length; i++) {
      if (len + words[i].length / 2 > target && i > 0) break;
      len += words[i].length;
      cut = i + 1;
    }
    a = words.slice(0, cut).join("").trim();
    b = words.slice(cut).join("").trim();
    if (!a || !b) (a = c.text), (b = "");
  }
  return [
    { ...c, end: at, text: a },
    { ...c, id: newId(), start: at, text: b },
  ];
}

export function mergeCues(list: Cue[]): Cue {
  const s = sortCues(list);
  return { ...s[0], start: Math.min(...s.map((c) => c.start)), end: Math.max(...s.map((c) => c.end)), text: s.map((c) => c.text).filter((x) => x.trim()).join("\n") };
}

export type FixOpts = { overlaps: boolean; gapMs: number; tooShort: boolean; minMs: number; empty: boolean; spaces: boolean };
export type FixReport = { overlaps: number; short: number; empty: number; spaces: number };

/** Clean up common problems. Returns the new cues (sorted) and how many of each were fixed. */
export function fixIssues(input: Cue[], o: FixOpts): { cues: Cue[]; report: FixReport } {
  const r: FixReport = { overlaps: 0, short: 0, empty: 0, spaces: 0 };
  let cues = sortCues(input);
  if (o.empty) {
    const before = cues.length;
    cues = cues.filter((c) => plainText(c.text).trim());
    r.empty = before - cues.length;
  }
  if (o.spaces)
    cues = cues.map((c) => {
      const t = c.text
        .split("\n")
        .map((l) => l.replace(/[ \t]{2,}/g, " ").trim())
        .filter((l, i, a) => l || a.length === 1)
        .join("\n");
      if (t !== c.text) r.spaces++;
      return t === c.text ? c : { ...c, text: t };
    });
  if (o.tooShort)
    cues = cues.map((c, i) => {
      if (c.end - c.start >= o.minMs) return c;
      const next = cues[i + 1];
      const limit = next ? next.start - (o.overlaps ? o.gapMs : 0) : Infinity;
      const end = Math.min(c.start + o.minMs, Math.max(c.end, limit));
      if (end === c.end) return c;
      r.short++;
      return { ...c, end };
    });
  if (o.overlaps)
    cues = cues.map((c, i) => {
      const next = cues[i + 1];
      if (!next || c.end + o.gapMs <= next.start) return c;
      const end = Math.max(c.start + 1, next.start - o.gapMs);
      if (end >= c.end) return c;
      r.overlaps++;
      return { ...c, end };
    });
  return { cues, report: r };
}

/** Replace in cue text. Throws on a bad regular expression. */
export function replaceInCues(cues: Cue[], find: string, repl: string, o: { regex: boolean; caseSensitive: boolean }, ids?: Set<string>): { cues: Cue[]; count: number } {
  if (!find) return { cues, count: 0 };
  const re = new RegExp(o.regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), o.caseSensitive ? "g" : "gi");
  let count = 0;
  const out = cues.map((c) => {
    if (ids && !ids.has(c.id)) return c;
    const t = c.text.replace(re, (...args) => {
      count++;
      if (!o.regex) return repl;
      // Expand $1, $& and friends like String.replace does.
      const m = args[0] as string;
      const groups = args.slice(1, -2) as string[];
      return repl.replace(/\$(\$|&|\d{1,2})/g, (_, k: string) => (k === "$" ? "$" : k === "&" ? m : (groups[+k - 1] ?? "")));
    });
    return t === c.text ? c : { ...c, text: t };
  });
  return { cues: out, count };
}

export function matchesCue(c: Cue, find: string, o: { regex: boolean; caseSensitive: boolean }): boolean {
  if (!find) return true;
  try {
    return new RegExp(o.regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), o.caseSensitive ? "" : "i").test(c.text);
  } catch {
    return false;
  }
}
