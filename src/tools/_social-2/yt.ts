// YouTube URL and time helpers for the social-2 pack. Pure string work, no network.

export type YtRef = { id: string; list?: string; t?: number; shorts?: boolean };

const ID = /^[A-Za-z0-9_-]{11}$/;

/** Parse a YouTube URL (watch, youtu.be, shorts, embed, live, music, nocookie, mobile) or a bare 11-character id. */
export function parseYouTube(input: string): YtRef | null {
  const s = input.trim();
  if (!s) return null;
  if (ID.test(s)) return { id: s };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  let id = "";
  let shorts = false;
  if (host === "youtu.be") id = parts[0] ?? "";
  else if (/^(youtube\.com|youtube-nocookie\.com)$/.test(host)) {
    if (u.searchParams.get("v")) id = u.searchParams.get("v")!;
    else if (["embed", "shorts", "live", "v", "e"].includes(parts[0])) {
      id = parts[1] ?? "";
      shorts = parts[0] === "shorts";
    }
  } else return null;
  const list = u.searchParams.get("list") ?? undefined;
  if (!ID.test(id)) return list ? { id: "", list } : null;
  const tt = u.searchParams.get("t") ?? u.searchParams.get("start") ?? (u.hash.match(/t=([^&]+)/)?.[1] ?? null);
  const t = tt ? parseTime(tt) : null;
  return { id, list, t: t ?? undefined, shorts };
}

/** "1:02:03", "62:03", "125", "1h2m3s", "2m", "90s" -> seconds. null when not understood. */
export function parseTime(s: string): number | null {
  const v = s.trim().toLowerCase();
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Math.floor(+v);
  const hms = /^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s?)?$/.exec(v);
  if (hms && (hms[1] || hms[2] || hms[3])) return (+(hms[1] ?? 0)) * 3600 + (+(hms[2] ?? 0)) * 60 + +(hms[3] ?? 0);
  const col = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(v);
  if (col) return col[3] !== undefined ? +col[1] * 3600 + +col[2] * 60 + +col[3] : +col[1] * 60 + +col[2];
  return null;
}

/** Seconds -> "1:02:03" or "2:03" (YouTube description style; `pad` forces hours). */
export function formatTime(sec: number, pad = false) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const ss = String(s).padStart(2, "0");
  return h || pad ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Seconds -> "1h2m3s" (YouTube's own t= style). */
export const compactTime = (sec: number) => {
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s || (!h && !m) ? `${s}s` : ""}`;
};
