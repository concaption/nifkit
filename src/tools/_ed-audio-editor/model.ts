// Audio editor project model. Pure functions only: every edit takes a Project and returns a new one,
// so history is a list of snapshots that share structure. Audio itself lives in immutable Sources
// (see sources.ts); clips point at a source by id. All positions are integer frames at the project rate.

export type Track = { id: string; name: string; mute: boolean; solo: boolean; vol: number /* dB */; pan: number /* -1..1 */ };
export type Clip = {
  id: string;
  src: string;
  track: string;
  name: string;
  start: number; // timeline frame
  offset: number; // frame inside the source
  dur: number; // frames
  gain: number; // dB
  fadeIn: number; // frames
  fadeOut: number; // frames
};
export type Marker = { id: string; at: number; label: string };
export type Project = { rate: number; tracks: Track[]; clips: Clip[]; markers: Marker[] };
/** Time selection [a, b) on a set of tracks. */
export type Sel = { a: number; b: number; tracks: string[] };
/** Clipboard: clips relative to the copied range start, grouped by track order. */
export type Board = { len: number; tracks: Clip[][] };

let n = 0;
export const uid = (p = "x") => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const emptyProject = (rate: number): Project => ({ rate, tracks: [], clips: [], markers: [] });

export function newTrack(name: string): Track {
  return { id: uid("t"), name, mute: false, solo: false, vol: 0, pan: 0 };
}

export const clipEnd = (c: Clip) => c.start + c.dur;
export const projectEnd = (p: Project) => p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
export const trackClips = (p: Project, track: string) => p.clips.filter((c) => c.track === track).sort((x, y) => x.start - y.start);

/** Keep fades inside the clip and from overlapping each other. */
export function fixFades(c: Clip): Clip {
  let fi = Math.max(0, Math.min(c.fadeIn, c.dur));
  let fo = Math.max(0, Math.min(c.fadeOut, c.dur));
  if (fi + fo > c.dur) {
    const k = c.dur / (fi + fo);
    fi = Math.floor(fi * k);
    fo = Math.floor(fo * k);
  }
  return fi === c.fadeIn && fo === c.fadeOut ? c : { ...c, fadeIn: fi, fadeOut: fo };
}

/** Split every clip on `tracks` that spans frame `t`. */
export function splitAt(p: Project, tracks: string[], t: number): Project {
  const set = new Set(tracks);
  let changed = false;
  const clips: Clip[] = [];
  for (const c of p.clips) {
    if (set.has(c.track) && c.start < t && t < clipEnd(c)) {
      changed = true;
      const k = t - c.start;
      clips.push(fixFades({ ...c, dur: k, fadeOut: 0 }));
      clips.push(fixFades({ ...c, id: uid("c"), start: t, offset: c.offset + k, dur: c.dur - k, fadeIn: 0 }));
    } else clips.push(c);
  }
  return changed ? { ...p, clips } : p;
}

const allTracks = (p: Project, tracks: string[]) => p.tracks.every((t) => tracks.includes(t.id));

/** Shift clips (and markers if every track is affected) that start at or after `from` by `d` frames. */
export function shiftAfter(p: Project, tracks: string[], from: number, d: number): Project {
  if (!d) return p;
  const set = new Set(tracks);
  const clips = p.clips.map((c) => (set.has(c.track) && c.start >= from ? { ...c, start: Math.max(0, c.start + d) } : c));
  const markers = allTracks(p, tracks) ? p.markers.map((m) => (m.at >= from ? { ...m, at: Math.max(0, m.at + d) } : m)) : p.markers;
  return { ...p, clips, markers };
}

/** Remove [a, b) on tracks. With ripple, later material moves left to close the gap. */
export function removeRange(p: Project, tracks: string[], a: number, b: number, ripple: boolean): Project {
  if (b <= a) return p;
  let q = splitAt(splitAt(p, tracks, a), tracks, b);
  const set = new Set(tracks);
  q = { ...q, clips: q.clips.filter((c) => !(set.has(c.track) && c.start >= a && clipEnd(c) <= b)) };
  if (ripple) {
    if (allTracks(q, tracks)) q = { ...q, markers: q.markers.filter((m) => !(m.at > a && m.at < b)) };
    q = shiftAfter(q, tracks, b, -(b - a));
  }
  return q;
}

/** Copy [a, b) of the given tracks (in project track order). */
export function extract(p: Project, tracks: string[], a: number, b: number): Board {
  const order = p.tracks.filter((t) => tracks.includes(t.id));
  return {
    len: b - a,
    tracks: order.map((t) =>
      p.clips
        .filter((c) => c.track === t.id && c.start < b && clipEnd(c) > a)
        .map((c) => {
          const s = Math.max(a, c.start);
          const e = Math.min(b, clipEnd(c));
          return fixFades({
            ...c,
            start: s - a,
            offset: c.offset + (s - c.start),
            dur: e - s,
            fadeIn: s === c.start ? c.fadeIn : 0,
            fadeOut: e === clipEnd(c) ? c.fadeOut : 0,
          });
        }),
    ),
  };
}

/**
 * Paste the board at frame `at`, starting on `firstTrack` and going down. Missing tracks are created.
 * With ripple, material after `at` on those tracks moves right by the board length (insert).
 */
export function paste(p: Project, board: Board, firstTrack: string | null, at: number, ripple: boolean, trackName: (i: number) => string): { p: Project; tracks: string[] } {
  let q = p;
  let idx = firstTrack ? q.tracks.findIndex((t) => t.id === firstTrack) : -1;
  if (idx < 0) idx = q.tracks.length;
  const tracks = [...q.tracks];
  const used: string[] = [];
  for (let k = 0; k < board.tracks.length; k++) {
    if (!tracks[idx + k]) tracks.push(newTrack(trackName(tracks.length + 1)));
    used.push(tracks[idx + k].id);
  }
  q = { ...q, tracks };
  if (ripple) q = shiftAfter(splitAt(q, used, at), used, at, board.len);
  const added: Clip[] = [];
  board.tracks.forEach((list, k) => list.forEach((c) => added.push({ ...c, id: uid("c"), track: used[k], start: c.start + at })));
  return { p: { ...q, clips: [...q.clips, ...added] }, tracks: used };
}

export function insertSilence(p: Project, tracks: string[], at: number, len: number): Project {
  return shiftAfter(splitAt(p, tracks, at), tracks, at, len);
}

/** Keep only [a, b) on the tracks (positions unchanged). */
export function cropTo(p: Project, tracks: string[], a: number, b: number): Project {
  const end = Math.max(projectEnd(p), b) + 1;
  return removeRange(removeRange(p, tracks, b, end, false), tracks, 0, a, false);
}

/** Replace [a, b) on one track with a new clip of `len` frames; later clips on that track move by the length change. */
export function replaceRange(p: Project, track: string, a: number, b: number, src: string, len: number, name: string): Project {
  let q = removeRange(p, [track], a, b, false);
  q = shiftAfter(q, [track], b, len - (b - a));
  const clip: Clip = { id: uid("c"), src, track, name, start: a, offset: 0, dur: len, gain: 0, fadeIn: 0, fadeOut: 0 };
  return { ...q, clips: [...q.clips, clip] };
}

/** Where clips on the same track overlap, fade the first out and the next in across the overlap. */
export function crossfadeOverlaps(p: Project, tracks: string[]): { p: Project; count: number } {
  const map = new Map(p.clips.map((c) => [c.id, c]));
  let count = 0;
  for (const t of tracks) {
    const list = trackClips(p, t);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const A = map.get(list[i].id)!;
        const B = map.get(list[j].id)!;
        if (B.start >= clipEnd(A)) break;
        if (clipEnd(B) <= clipEnd(A)) continue; // fully inside: not a crossfade
        const ov = clipEnd(A) - B.start;
        map.set(A.id, fixFades({ ...A, fadeOut: ov }));
        map.set(B.id, fixFades({ ...B, fadeIn: ov }));
        count++;
      }
  }
  return { p: { ...p, clips: p.clips.map((c) => map.get(c.id)!) }, count };
}

export function updateClip(p: Project, id: string, patch: Partial<Clip>): Project {
  return { ...p, clips: p.clips.map((c) => (c.id === id ? fixFades({ ...c, ...patch }) : c)) };
}

export function updateTrack(p: Project, id: string, patch: Partial<Track>): Project {
  return { ...p, tracks: p.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export function removeTrack(p: Project, id: string): Project {
  return { ...p, tracks: p.tracks.filter((t) => t.id !== id), clips: p.clips.filter((c) => c.track !== id) };
}

export function moveTrack(p: Project, id: string, d: number): Project {
  const i = p.tracks.findIndex((t) => t.id === id);
  const j = i + d;
  if (i < 0 || j < 0 || j >= p.tracks.length) return p;
  const tracks = [...p.tracks];
  [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
  return { ...p, tracks };
}

/** Source ids any clip in these projects uses. */
export function usedSources(...ps: (Project | null | undefined)[]): Set<string> {
  const s = new Set<string>();
  for (const p of ps) if (p) for (const c of p.clips) s.add(c.src);
  return s;
}

/** Equal-power fade gain of a clip at clip-local frame i (0..dur). */
export function envAt(c: Pick<Clip, "dur" | "fadeIn" | "fadeOut">, i: number) {
  let g = 1;
  if (c.fadeIn > 0 && i < c.fadeIn) g *= Math.sin(((Math.max(0, i) / c.fadeIn) * Math.PI) / 2);
  const fo = c.dur - c.fadeOut;
  if (c.fadeOut > 0 && i > fo) g *= Math.sin(((Math.max(0, c.dur - i) / c.fadeOut) * Math.PI) / 2);
  return g;
}

/** Candidate snap points (frames): clip edges, markers, 0, plus extras. */
export function snapPoints(p: Project, exclude: Set<string>, extra: number[]): number[] {
  const pts = [0, ...extra];
  for (const c of p.clips) if (!exclude.has(c.id)) pts.push(c.start, clipEnd(c));
  for (const m of p.markers) pts.push(m.at);
  return pts;
}

/** Snap `x` to the nearest point within `tol` frames. */
export function snap(x: number, pts: number[], tol: number): number {
  let best = x;
  let d = tol + 1;
  for (const s of pts) {
    const e = Math.abs(s - x);
    if (e < d) (d = e), (best = s);
  }
  return d <= tol ? best : x;
}
