// Shared SRT / WebVTT parser and serializer for the subtitles pack.
// Times are integer milliseconds. Parsing is forgiving: BOMs, CRLF, missing cue numbers,
// "," or "." millisecond separators, hours omitted (mm:ss.ttt) and stray blank lines are all accepted.

export type Cue = {
  start: number;
  end: number;
  text: string;
  /** VTT cue identifier (or the SRT number as read). */
  id?: string;
  /** VTT cue settings after the timing ("align:start line:90%"). */
  settings?: string;
};

export type SubFormat = "srt" | "vtt";

export type ParsedSubs = {
  format: SubFormat;
  cues: Cue[];
  /** VTT blocks that are not cues (STYLE, REGION, NOTE), kept verbatim. */
  blocks: string[];
  /** Text after "WEBVTT" on the first line. */
  header: string;
  /** Blocks that could not be read as cues. */
  skipped: number;
};

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,3}))?/;
const TIMING = new RegExp(`^\\s*(${TIME.source})\\s*-->\\s*(${TIME.source})(.*)$`);

/** "01:02:03,456", "02:03.4", "1:02:03:45" -> ms. NaN when unreadable. */
export function parseTime(s: string): number {
  const m = TIME.exec(s.trim());
  if (!m) return NaN;
  const h = m[1] ? +m[1] : 0;
  const frac = m[4] ? +m[4].padEnd(3, "0") : 0;
  return ((h * 60 + +m[2]) * 60 + +m[3]) * 1000 + frac;
}

/** ms -> "HH:MM:SS,mmm" (srt) or "HH:MM:SS.mmm" (vtt). Negative values clamp to 0. */
export function formatTime(ms: number, format: SubFormat = "srt"): string {
  let v = Math.max(0, Math.round(ms));
  const msPart = v % 1000;
  v = (v - msPart) / 1000;
  const s = v % 60;
  v = (v - s) / 60;
  const m = v % 60;
  const h = (v - m) / 60;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}${format === "srt" ? "," : "."}${p(msPart, 3)}`;
}

/** Short human time for UI: "1:02:03.4" or "2:03.4". */
export function shortTime(ms: number): string {
  const neg = ms < 0;
  let v = Math.abs(Math.round(ms / 100));
  const tenth = v % 10;
  v = (v - tenth) / 10;
  const s = v % 60;
  v = (v - s) / 60;
  const m = v % 60;
  const h = (v - m) / 60;
  const ss = String(s).padStart(2, "0");
  return `${neg ? "-" : ""}${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${ss}.${tenth}`;
}

export function detectFormat(text: string): SubFormat {
  return /^\uFEFF?\s*WEBVTT/.test(text) ? "vtt" : "srt";
}

export function parseSubs(input: string): ParsedSubs {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const format = detectFormat(text);
  const lines = text.split("\n");
  let header = "";
  let i = 0;
  if (format === "vtt") {
    header = lines[0].replace(/^\s*WEBVTT/, "").trim();
    i = 1;
    // Header metadata lines run until the first blank line.
    while (i < lines.length && lines[i].trim() !== "") i++;
  }
  const cues: Cue[] = [];
  const blocks: string[] = [];
  let skipped = 0;
  while (i < lines.length) {
    while (i < lines.length && lines[i].trim() === "") i++;
    if (i >= lines.length) break;
    const block: string[] = [];
    // A cue ends at a blank line, unless that blank line is followed by more text that is not a new cue
    // (some SRT files have blank lines inside cue text). We treat a following "number + timing" or "timing" as a new cue.
    while (i < lines.length) {
      if (lines[i].trim() === "") {
        let j = i;
        while (j < lines.length && lines[j].trim() === "") j++;
        if (j >= lines.length) break;
        const next = lines[j];
        const nextIsCue = TIMING.test(next) || (j + 1 < lines.length && TIMING.test(lines[j + 1])) || /^(NOTE|STYLE|REGION)\b/.test(next);
        if (nextIsCue || format === "vtt") break;
        // A blank line inside SRT text: keep it as a line break only if the block already has a timing line.
        if (!block.some((l) => TIMING.test(l))) break;
        block.push("");
        i = j;
        continue;
      }
      block.push(lines[i]);
      i++;
    }
    const first = block[0] ?? "";
    if (format === "vtt" && /^(NOTE|STYLE|REGION)\b/.test(first)) {
      blocks.push(block.join("\n"));
      continue;
    }
    const ti = TIMING.test(first) ? 0 : TIMING.test(block[1] ?? "") ? 1 : -1;
    if (ti < 0) {
      skipped++;
      continue;
    }
    const m = TIMING.exec(block[ti])!;
    const start = parseTime(m[1]);
    const end = parseTime(m[6]);
    if (isNaN(start) || isNaN(end)) {
      skipped++;
      continue;
    }
    const cue: Cue = { start, end, text: block.slice(ti + 1).join("\n").replace(/\n+$/, "") };
    if (ti === 1) cue.id = first.trim();
    const settings = m[11]?.trim();
    if (settings) cue.settings = settings;
    cues.push(cue);
  }
  return { format, cues, blocks, header, skipped };
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${formatTime(c.start)} --> ${formatTime(c.end)}\n${c.text}`).join("\n\n") + (cues.length ? "\n" : "");
}

export type VttOptions = { ids?: boolean; settings?: boolean; header?: string; blocks?: string[] };

export function toVtt(cues: Cue[], o: VttOptions = {}): string {
  const head = `WEBVTT${o.header ? ` ${o.header}` : ""}\n\n`;
  const pre = o.blocks?.length ? o.blocks.join("\n\n") + "\n\n" : "";
  const body = cues
    .map((c) => {
      const id = o.ids && c.id ? `${c.id}\n` : "";
      const st = o.settings !== false && c.settings ? ` ${c.settings}` : "";
      // "-->" may not appear in VTT cue text.
      return `${id}${formatTime(c.start, "vtt")} --> ${formatTime(c.end, "vtt")}${st}\n${c.text.replace(/-->/g, "->")}`;
    })
    .join("\n\n");
  return head + pre + body + (cues.length ? "\n" : "");
}

export function serialize(cues: Cue[], format: SubFormat, o?: VttOptions): string {
  return format === "vtt" ? toVtt(cues, o) : toSrt(cues);
}

/** Remove VTT-only markup (voice, class, lang, ruby, inline timestamps). Keeps <i>, <b>, <u> unless `all`. */
export function stripVttMarkup(text: string, all = false): string {
  let s = text
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}>/g, "")
    .replace(/<rt>[\s\S]*?<\/rt>/g, "")
    .replace(/<\/?(?:c|v|lang|ruby|rt)(?:[.\s][^>]*)?>/g, "");
  if (all) s = stripTags(s);
  return decodeEntities(s);
}

/** Remove every HTML-like tag and SSA override blocks ({\an8}). */
export function stripTags(text: string): string {
  return text.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/\{\\[^}]*\}/g, "");
}

export function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot|#39);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f", quot: '"', "#39": "'" })[e as string] ?? _);
}

export function sortCues(cues: Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.start - b.start || a.end - b.end);
}

export function totalDuration(cues: Cue[]): number {
  return cues.reduce((m, c) => Math.max(m, c.end), 0);
}

/** Visible characters of a line (tags removed). */
export function visibleLength(line: string): number {
  return [...stripTags(line)].length;
}

/** Decode file bytes: BOM-aware UTF-8 / UTF-16, falling back to Windows-1252 when UTF-8 is invalid. */
export function decodeSubtitleBytes(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}

export const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:03,200
[MUSIC PLAYING]

2
00:00:03,500 --> 00:00:06,000
JOHN: Did you hear that?
It came from the basement.

3
00:00:06,400 --> 00:00:09,100
- I didn't hear anything.
- (whispers) Listen.

4
00:00:09,800 --> 00:00:13,500
<i>Somewhere below them, a door creaked open very slowly and then closed again.</i>

5
00:00:14,000 --> 00:00:16,250
♪ Soft piano music ♪

6
00:00:16,500 --> 00:00:19,000
Okay. Let's go and see what it is.
`;

export const SAMPLE_VTT = `WEBVTT Kind: captions

STYLE
::cue { color: yellow; }

NOTE This file was exported from an editor.

intro
00:00:01.000 --> 00:00:03.200 align:start line:90%
<v Narrator>Welcome to the <c.highlight>tour</c>.</v>

00:00:03.500 --> 00:00:06.000
<i>Today</i> we look at the old harbour,
<00:00:04.800>built in 1854.

00:00:06.400 --> 00:00:09.100 position:20%
<v.loud Guide>Follow me, please!</v>
`;
