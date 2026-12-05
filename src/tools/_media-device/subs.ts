// Parse the stream list ffmpeg prints for `-i file`, and pick output settings per subtitle codec.
// Pure (no DOM, no ffmpeg) so it is tested in node.

export type SubStream = {
  /** Index among subtitle streams, for -map 0:s:N. */
  n: number;
  /** Absolute stream index (#0:K). */
  index: number;
  lang: string;
  codec: string;
  title: string;
  isDefault: boolean;
  forced: boolean;
  /** Bitmap subtitles (Blu-ray PGS, DVD) cannot become text without OCR. */
  image: boolean;
};

const IMAGE = new Set(["hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle", "xsub", "dvb_teletext"]);

export function parseStreams(log: string): { subs: SubStream[]; duration: number | null; video: number; audio: number } {
  const lines = log.split(/\r?\n/);
  const subs: SubStream[] = [];
  let video = 0,
    audio = 0;
  let duration: number | null = null;
  let last: SubStream | null = null;
  let inMeta = false;
  for (const line of lines) {
    const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
    if (d && duration == null) duration = +d[1] * 3600 + +d[2] * 60 + +d[3];
    const m = /Stream #\d+:(\d+)(?:\[[^\]]*\])?(?:\(([^)]*)\))?(?:\[[^\]]*\])?:\s*(Video|Audio|Subtitle|Data|Attachment):\s*([^\s,(]+)(.*)$/.exec(line);
    if (m) {
      inMeta = false;
      last = null;
      if (m[3] === "Video") video++;
      else if (m[3] === "Audio") audio++;
      else if (m[3] === "Subtitle") {
        const rest = m[5] || "";
        last = {
          n: subs.length,
          index: +m[1],
          lang: m[2] && m[2] !== "und" ? m[2] : "",
          codec: m[4],
          title: "",
          isDefault: /\(default\)/.test(rest),
          forced: /\(forced\)/.test(rest),
          image: IMAGE.has(m[4]),
        };
        subs.push(last);
      }
      continue;
    }
    if (/^\s*Metadata:\s*$/.test(line)) {
      inMeta = !!last;
      continue;
    }
    if (inMeta && last) {
      const kv = /^\s+(\w+)\s*:\s?(.*)$/.exec(line);
      if (!kv) {
        inMeta = false;
        continue;
      }
      if (kv[1].toLowerCase() === "title") last.title = kv[2].trim();
      if (kv[1].toLowerCase() === "language" && !last.lang) last.lang = kv[2].trim();
    }
  }
  return { subs, duration, video, audio };
}

export type SubFormat = "srt" | "vtt" | "ass";

/** ffmpeg codec arguments for one output. ASS to ASS is copied so styling survives. */
export function subCodec(s: SubStream, f: SubFormat): string[] {
  if (f === "srt") return ["-c:s", "srt"];
  if (f === "vtt") return ["-c:s", "webvtt"];
  return s.codec === "ass" || s.codec === "ssa" ? ["-c:s", "copy"] : ["-c:s", "ass"];
}

/** A safe file name: video-name.eng.2.srt */
export function subName(base: string, s: SubStream, f: SubFormat, all: SubStream[]) {
  const tag = (s.lang || "track").replace(/[^\w-]/g, "");
  const dup = all.filter((x) => (x.lang || "track") === (s.lang || "track")).length > 1;
  const extra = s.forced ? ".forced" : "";
  return `${base}.${tag}${dup ? `.${s.n + 1}` : ""}${extra}.${f}`;
}
