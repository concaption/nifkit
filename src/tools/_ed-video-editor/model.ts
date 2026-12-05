// Video editor timeline model: plain data plus pure functions (no DOM), so the
// ffmpeg argument builder and the timeline maths can be unit-tested in node.

export type MediaKind = "video" | "image" | "audio";
export type ClipKind = MediaKind | "text";

/** A file in the media bin. Only this metadata is saved in the project; the File lives in memory. */
export type MediaMeta = {
  id: string;
  name: string;
  kind: MediaKind;
  size: number;
  /** Seconds (images: 0). */
  duration: number;
  width: number;
  height: number;
};

export type TrackKind = "main" | "overlay" | "audio";
export type Track = { id: string; kind: TrackKind; muted?: boolean; hidden?: boolean };

export type TransitionType = "fade" | "fadeblack";
export type Fit = "fit" | "fill";

export type TextStyle = {
  text: string;
  font: string;
  /** Font size as a fraction of the frame height. */
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
  box: boolean;
  boxColor: string;
  /** Box opacity 0..1 */
  boxOpacity: number;
  outline: boolean;
};

export type Clip = {
  id: string;
  trackId: string;
  kind: ClipKind;
  mediaId?: string;
  /** Timeline start in seconds. Ignored on the main track (clips there sit end to end). */
  start: number;
  /** Source in/out points in seconds. Images and text: in = 0 and out = length on the timeline. */
  in: number;
  out: number;
  speed: number;
  /** 0..2 (1 = original). */
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  /** Transition with the previous clip on the main track. */
  transition?: { type: TransitionType; dur: number };
  // Picture
  fit: Fit;
  cropL: number;
  cropT: number;
  cropR: number;
  cropB: number;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** Overlay placement: centre as a fraction of the frame, width as a fraction of the frame width. */
  x: number;
  y: number;
  scale: number;
  opacity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: boolean;
  /** Blur radius as a percentage of the frame height (0..5). */
  blur: number;
  textStyle?: TextStyle;
};

export type Aspect = "16:9" | "9:16" | "1:1" | "4:5" | "original";

export type Project = {
  version: 1;
  name: string;
  aspect: Aspect;
  background: string;
  media: MediaMeta[];
  tracks: Track[];
  clips: Clip[];
};

export const MIN_LEN = 0.1;
export const FPS = 30;
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

let seq = 0;
export const uid = (p = "c") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function newProject(name = "Untitled"): Project {
  return {
    version: 1,
    name,
    aspect: "16:9",
    background: "#000000",
    media: [],
    tracks: [
      { id: "ov1", kind: "overlay" },
      { id: "main", kind: "main" },
      { id: "au1", kind: "audio" },
    ],
    clips: [],
  };
}

export const DEFAULT_TEXT: TextStyle = {
  text: "Your title",
  font: "Inter, system-ui, sans-serif",
  size: 0.08,
  color: "#ffffff",
  bold: true,
  italic: false,
  align: "center",
  box: false,
  boxColor: "#000000",
  boxOpacity: 0.5,
  outline: true,
};

export function baseClip(trackId: string, kind: ClipKind): Clip {
  return {
    id: uid(),
    trackId,
    kind,
    start: 0,
    in: 0,
    out: 5,
    speed: 1,
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    fit: "fit",
    cropL: 0,
    cropT: 0,
    cropR: 0,
    cropB: 0,
    rotate: 0,
    flipH: false,
    flipV: false,
    x: 0.5,
    y: 0.5,
    scale: kind === "text" ? 1 : 0.35,
    opacity: 1,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    grayscale: false,
    blur: 0,
  };
}

/* ---------- time maths ---------- */

export const hasTime = (c: Clip) => c.kind === "video" || c.kind === "audio";

/** Length of a clip on the timeline, in seconds. */
export function clipLen(c: Clip) {
  const src = Math.max(0, c.out - c.in);
  return hasTime(c) ? src / (c.speed || 1) : src;
}

export const trackOf = (p: Project, id: string) => p.tracks.find((t) => t.id === id);
export const mainTrack = (p: Project) => p.tracks.find((t) => t.kind === "main")!;
export const mediaOf = (p: Project, id?: string) => (id ? p.media.find((m) => m.id === id) : undefined);

/** Main track clips in order. */
export const mainClips = (p: Project) => p.clips.filter((c) => c.trackId === mainTrack(p).id);

/** The transition length actually usable between two main clips (never more than half of either). */
export function transDur(prev: Clip, c: Clip) {
  if (!c.transition) return 0;
  return Math.max(0, Math.min(c.transition.dur, clipLen(prev) / 2 - 0.01, clipLen(c) / 2 - 0.01));
}

export type Placed = { clip: Clip; start: number; end: number; len: number; trans: number };

/** Main track layout: each clip starts where the previous ends, minus the transition overlap. */
export function layoutMain(p: Project): Placed[] {
  const out: Placed[] = [];
  let t = 0;
  let prev: Clip | null = null;
  for (const c of mainClips(p)) {
    const len = clipLen(c);
    const tr = prev ? transDur(prev, c) : 0;
    const start = Math.max(0, t - tr);
    out.push({ clip: c, start, end: start + len, len, trans: tr });
    t = start + len;
    prev = c;
  }
  return out;
}

/** Every clip with its timeline start/end. */
export function placeAll(p: Project): Placed[] {
  const main = layoutMain(p);
  const mainId = mainTrack(p).id;
  const rest = p.clips
    .filter((c) => c.trackId !== mainId)
    .map((c) => {
      const len = clipLen(c);
      return { clip: c, start: c.start, end: c.start + len, len, trans: 0 };
    });
  return [...main, ...rest];
}

export function projectDuration(p: Project) {
  return placeAll(p).reduce((m, x) => Math.max(m, x.end), 0);
}

/** Which tracks a clip kind may sit on. */
export function accepts(track: Track, kind: ClipKind) {
  if (track.kind === "main") return kind === "video" || kind === "image";
  if (track.kind === "overlay") return kind === "video" || kind === "image" || kind === "text";
  return kind === "audio";
}

/** Output frame size for an aspect and a short-side resolution ("source" uses the first video's short side). */
export function frameSize(p: Project, res: "source" | number): { w: number; h: number } {
  const first = mainClips(p)
    .map((c) => mediaOf(p, c.mediaId))
    .find((m) => m && m.width && m.height);
  let ratio: number;
  if (p.aspect === "original") ratio = first ? rotW(first, mainClips(p)[0]) : 16 / 9;
  else {
    const [a, b] = p.aspect.split(":").map(Number);
    ratio = a / b;
  }
  const short = res === "source" ? (first ? Math.min(first.width, first.height) : 1080) : res;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return ratio >= 1 ? { w: even(short * ratio), h: even(short) } : { w: even(short), h: even(short / ratio) };
}

function rotW(m: MediaMeta, c?: Clip) {
  const w = m.width * (1 - (c?.cropL ?? 0) - (c?.cropR ?? 0));
  const h = m.height * (1 - (c?.cropT ?? 0) - (c?.cropB ?? 0));
  return c && (c.rotate === 90 || c.rotate === 270) ? h / w : w / h;
}

/* ---------- edits (pure, return a new project) ---------- */

const replaceClip = (p: Project, c: Clip): Project => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? c : x)) });

export function updateClip(p: Project, id: string, patch: Partial<Clip>): Project {
  const c = p.clips.find((x) => x.id === id);
  return c ? replaceClip(p, { ...c, ...patch }) : p;
}

/** Split the clip at timeline time `t`. Returns the project and the id of the right half. */
export function splitAt(p: Project, id: string, t: number): { p: Project; right?: string } {
  const pl = placeAll(p).find((x) => x.clip.id === id);
  if (!pl || t <= pl.start + MIN_LEN / 2 || t >= pl.end - MIN_LEN / 2) return { p };
  const c = pl.clip;
  const rel = t - pl.start;
  const srcCut = c.in + (hasTime(c) ? rel * c.speed : rel);
  const left: Clip = { ...c, out: srcCut, fadeOut: 0 };
  const right: Clip = { ...c, id: uid(), in: srcCut, start: t, fadeIn: 0, transition: undefined };
  if (!hasTime(c)) {
    left.in = 0;
    left.out = rel;
    right.in = 0;
    right.out = c.out - c.in - rel;
  }
  const i = p.clips.findIndex((x) => x.id === id);
  const clips = [...p.clips];
  clips.splice(i, 1, left, right);
  return { p: { ...p, clips }, right: right.id };
}

/** Split every clip under the playhead (or just the selected one). */
export function splitAll(p: Project, t: number, onlyId?: string): Project {
  let q = p;
  for (const pl of placeAll(p)) {
    if (onlyId && pl.clip.id !== onlyId) continue;
    if (t > pl.start && t < pl.end) q = splitAt(q, pl.clip.id, t).p;
  }
  return q;
}

/**
 * Delete clips. Ripple: on a free track, later clips on that track slide left to close the gap; when a main
 * track clip is ripple-deleted, every free-track clip after it slides left too, so overlays and music stay in sync.
 */
export function deleteClips(p: Project, ids: string[], ripple = false): Project {
  let q = p;
  for (const id of ids) {
    const pl = placeAll(q).find((x) => x.clip.id === id);
    if (!pl) continue;
    const isMain = pl.clip.trackId === mainTrack(q).id;
    let clips = q.clips.filter((x) => x.id !== id);
    if (ripple) {
      const gap = pl.len - (isMain ? pl.trans : 0);
      clips = clips.map((x) => {
        if (x.trackId === mainTrack(q).id) return x;
        if (!isMain && x.trackId !== pl.clip.trackId) return x;
        if (x.start >= pl.end - 1e-6) return { ...x, start: Math.max(0, x.start - gap) };
        return x;
      });
    }
    q = { ...q, clips };
  }
  return q;
}

export function duplicateClip(p: Project, id: string): { p: Project; id?: string } {
  const pl = placeAll(p).find((x) => x.clip.id === id);
  if (!pl) return { p };
  const copy: Clip = { ...pl.clip, id: uid(), transition: undefined };
  const i = p.clips.findIndex((x) => x.id === id);
  if (copy.trackId !== mainTrack(p).id) copy.start = freeSpot(p, copy.trackId, pl.end, pl.len, copy.id);
  const clips = [...p.clips];
  clips.splice(i + 1, 0, copy);
  return { p: { ...p, clips }, id: copy.id };
}

/** First start time >= `want` on a free track where a clip of `len` does not overlap another. */
export function freeSpot(p: Project, trackId: string, want: number, len: number, ignore?: string) {
  const others = placeAll(p)
    .filter((x) => x.clip.trackId === trackId && x.clip.id !== ignore)
    .sort((a, b) => a.start - b.start);
  let s = Math.max(0, want);
  for (let k = 0; k < others.length + 1; k++) {
    const hit = others.find((o) => s < o.end - 1e-6 && s + len > o.start + 1e-6);
    if (!hit) return s;
    s = hit.end;
  }
  return s;
}

/** Move a clip on the main track to index `to` (in main-track order). */
export function reorderMain(p: Project, id: string, to: number): Project {
  const mainId = mainTrack(p).id;
  const main = mainClips(p);
  const from = main.findIndex((c) => c.id === id);
  if (from < 0) return p;
  const list = [...main];
  const [c] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, to)), 0, c);
  // The first clip cannot have a transition.
  if (list[0]?.transition) list[0] = { ...list[0], transition: undefined };
  const others = p.clips.filter((x) => x.trackId !== mainId);
  return { ...p, clips: [...list, ...others] };
}

/** Put a clip on a track. Main track: insert at index `index`. Free tracks: at `start` (moved to a free spot). */
export function placeClip(p: Project, clip: Clip, trackId: string, at: { index?: number; start?: number }): Project {
  const tr = trackOf(p, trackId);
  if (!tr || !accepts(tr, clip.kind)) return p;
  const without = p.clips.filter((x) => x.id !== clip.id);
  const base = { ...p, clips: without };
  if (tr.kind === "main") {
    const c = { ...clip, trackId, start: 0 };
    const main = mainClips(base);
    const idx = Math.max(0, Math.min(main.length, at.index ?? main.length));
    const list = [...main];
    list.splice(idx, 0, c);
    if (list[0]?.transition) list[0] = { ...list[0], transition: undefined };
    return { ...p, clips: [...list, ...without.filter((x) => x.trackId !== trackId)] };
  }
  const len = clipLen(clip);
  const start = freeSpot(base, trackId, at.start ?? 0, len, clip.id);
  return { ...p, clips: [...without, { ...clip, trackId, start, transition: undefined }] };
}

/** Main-track insert index for a drop at time `t` (before the first clip whose middle is after t). */
export function mainIndexAt(p: Project, t: number, ignore?: string) {
  const lay = layoutMain(p).filter((x) => x.clip.id !== ignore);
  const i = lay.findIndex((x) => t < (x.start + x.end) / 2);
  return i < 0 ? lay.length : i;
}

/** Trim one edge. `edge` start or end, `t` is the new timeline time of that edge. */
export function trimClip(p: Project, id: string, edge: "start" | "end", t: number, media?: MediaMeta): Project {
  const pl = placeAll(p).find((x) => x.clip.id === id);
  if (!pl) return p;
  const c = pl.clip;
  const isMain = c.trackId === mainTrack(p).id;
  const sp = hasTime(c) ? c.speed : 1;
  const maxSrc = hasTime(c) ? (media?.duration ?? c.out) : Infinity;
  if (edge === "end") {
    const len = Math.max(MIN_LEN, t - pl.start);
    const out = Math.min(maxSrc, c.in + len * sp);
    if (!hasTime(c)) return updateClip(p, id, { in: 0, out: Math.max(MIN_LEN, t - pl.start) });
    return updateClip(p, id, { out: Math.max(c.in + MIN_LEN * sp, out) });
  }
  // start edge
  const delta = t - pl.start; // + trims away, - extends
  if (!hasTime(c)) {
    const len = Math.max(MIN_LEN, pl.len - delta);
    const d = pl.len - len;
    return updateClip(p, id, { in: 0, out: len, start: isMain ? 0 : Math.max(0, c.start + d) });
  }
  let nin = c.in + delta * sp;
  nin = Math.max(0, Math.min(c.out - MIN_LEN * sp, nin));
  const d = (nin - c.in) / sp;
  return updateClip(p, id, { in: nin, start: isMain ? 0 : Math.max(0, c.start + d) });
}

/** Snap `t` to the nearest point within `tol` seconds. */
export function snap(t: number, points: number[], tol: number) {
  let best = t;
  let bd = tol;
  for (const s of points) {
    const d = Math.abs(s - t);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

export function snapPoints(p: Project, playhead: number, ignore?: string) {
  const pts = [0, playhead];
  for (const x of placeAll(p)) {
    if (x.clip.id === ignore) continue;
    pts.push(x.start, x.end);
  }
  return pts;
}

/** Clips visible/audible at time t (main first, then other tracks in their visual order bottom-up). */
export function activeAt(p: Project, t: number) {
  return placeAll(p).filter((x) => t >= x.start && t < x.end);
}

/** Source time of a clip at timeline time t. */
export function srcTime(pl: Placed, t: number) {
  const c = pl.clip;
  return c.in + (t - pl.start) * (hasTime(c) ? c.speed : 1);
}

/** Fade envelope 0..1 at timeline time t for a placed clip (fades only, not transitions). */
export function fadeGain(pl: Placed, t: number) {
  const c = pl.clip;
  const r = t - pl.start;
  let g = 1;
  if (c.fadeIn > 0 && r < c.fadeIn) g = Math.min(g, Math.max(0, r / c.fadeIn));
  if (c.fadeOut > 0 && pl.end - t < c.fadeOut) g = Math.min(g, Math.max(0, (pl.end - t) / c.fadeOut));
  return g;
}

/** Check a parsed JSON is a project. */
export function isProject(x: unknown): x is Project {
  const p = x as Project;
  return !!p && p.version === 1 && Array.isArray(p.media) && Array.isArray(p.tracks) && Array.isArray(p.clips);
}
