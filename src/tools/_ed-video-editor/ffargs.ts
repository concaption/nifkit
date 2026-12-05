// Pure builder: timeline model -> ffmpeg arguments (one filter_complex). No DOM, unit-tested in node.
// Input paths use the "@in/<name>" convention of _media/ffmpeg.ts runFfmpeg (mounted read-only).
import { FPS, layoutMain, mediaOf, placeAll, projectDuration, trackOf, type Clip, type Placed, type Project } from "./model";

export type OutFormat = "mp4" | "webm" | "gif" | "mp3";

export type BuildOpts = {
  format: OutFormat;
  w: number;
  h: number;
  /** x264 scale: 18 best .. 30 small. */
  crf: number;
  preset?: string;
  /** media id -> the file has an audio stream. */
  hasAudio: Record<string, boolean>;
  /** media id -> mounted file name. */
  fileName: Record<string, string>;
  /** text clip id -> mounted full-frame (w x h) transparent PNG of the text. */
  textPng: Record<string, string>;
  gifFps?: number;
  gifWidth?: number;
};

export type Built = { args: string[]; output: string; mime: string; duration: number; graph: string };

const n = (x: number) => String(Math.round(x * 1000) / 1000);
const hex = (c: string) => "0x" + (/^#?([0-9a-f]{6})$/i.exec(c)?.[1] ?? "000000");

/** atempo only takes 0.5..2 per instance, so chain it. */
export function atempoChain(speed: number): string[] {
  const out: string[] = [];
  let s = speed;
  if (!(s > 0) || Math.abs(s - 1) < 1e-6) return out;
  while (s > 2 + 1e-9) {
    out.push("atempo=2");
    s /= 2;
  }
  while (s < 0.5 - 1e-9) {
    out.push("atempo=0.5");
    s /= 0.5;
  }
  if (Math.abs(s - 1) > 1e-6) out.push(`atempo=${n(s)}`);
  return out;
}

/** Crop, rotate/flip and colour filters for a clip, matching the canvas preview. */
export function pictureFilters(c: Clip, frameH: number): string[] {
  const f: string[] = [];
  const cw = 1 - c.cropL - c.cropR;
  const ch = 1 - c.cropT - c.cropB;
  if (c.cropL > 0 || c.cropT > 0 || c.cropR > 0 || c.cropB > 0) f.push(`crop=trunc(iw*${n(cw)}/2)*2:trunc(ih*${n(ch)}/2)*2:trunc(iw*${n(c.cropL)}):trunc(ih*${n(c.cropT)})`);
  if (c.rotate === 90) f.push("transpose=1");
  else if (c.rotate === 270) f.push("transpose=2");
  else if (c.rotate === 180) f.push("hflip", "vflip");
  if (c.flipH) f.push("hflip");
  if (c.flipV) f.push("vflip");
  if (Math.abs(c.brightness - 1) > 1e-3) f.push(`colorchannelmixer=rr=${n(c.brightness)}:gg=${n(c.brightness)}:bb=${n(c.brightness)}`);
  const eq: string[] = [];
  if (Math.abs(c.contrast - 1) > 1e-3) eq.push(`contrast=${n(c.contrast)}`);
  if (Math.abs(c.saturation - 1) > 1e-3) eq.push(`saturation=${n(c.saturation)}`);
  if (eq.length) f.push(`eq=${eq.join(":")}`);
  if (c.grayscale) f.push("hue=s=0");
  if (c.blur > 0) f.push(`gblur=sigma=${n((c.blur / 100) * frameH)}`);
  return f;
}

function fades(c: Clip, len: number, alpha: boolean): string[] {
  const f: string[] = [];
  const a = alpha ? ":alpha=1" : "";
  if (c.fadeIn > 0) f.push(`fade=t=in:st=0:d=${n(Math.min(c.fadeIn, len))}${a}`);
  if (c.fadeOut > 0) f.push(`fade=t=out:st=${n(Math.max(0, len - c.fadeOut))}:d=${n(Math.min(c.fadeOut, len))}${a}`);
  return f;
}

function afades(c: Clip, len: number): string[] {
  const f: string[] = [];
  if (c.fadeIn > 0) f.push(`afade=t=in:st=0:d=${n(Math.min(c.fadeIn, len))}`);
  if (c.fadeOut > 0) f.push(`afade=t=out:st=${n(Math.max(0, len - c.fadeOut))}:d=${n(Math.min(c.fadeOut, len))}`);
  return f;
}

const AFMT = "aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";

// WebM audio is Vorbis: libopus in ffmpeg.wasm 0.12.10 crashes (memory access out of bounds) on stereo input.
export function encoderArgs(format: OutFormat, crf: number, preset = "veryfast"): string[] {
  if (format === "mp3") return ["-vn", "-c:a", "libmp3lame", "-b:a", "192k"];
  if (format === "gif") return ["-an", "-loop", "0"];
  if (format === "webm") return ["-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-crf", String(Math.round(4 + ((crf - 18) * 46) / 17)), "-b:v", "8M", "-c:a", "libvorbis", "-q:a", "5"];
  return ["-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"];
}

export const MIME: Record<OutFormat, string> = { mp4: "video/mp4", webm: "video/webm", gif: "image/gif", mp3: "audio/mpeg" };

/** Build the whole ffmpeg command for the project. Throws a plain Error with a short message when nothing can be rendered. */
export function buildFfmpeg(p: Project, o: BuildOpts): Built {
  const W = o.w;
  const H = o.h;
  const T = projectDuration(p);
  if (!(T > 0)) throw new Error("empty");
  const wantVideo = o.format !== "mp3";
  const wantAudio = o.format === "mp4" || o.format === "webm" || o.format === "mp3";
  const bg = hex(p.background);

  const args: string[] = [];
  const graph: string[] = [];
  let inputs = 0;
  const inputOf = new Map<string, number>();
  let lab = 0;
  const L = (p0: string) => `${p0}${lab++}`;

  const fileInput = (pl: Placed): number => {
    const key = pl.clip.id;
    const got = inputOf.get(key);
    if (got != null) return got;
    const c = pl.clip;
    const name = c.kind === "text" ? o.textPng[c.id] : c.mediaId ? o.fileName[c.mediaId] : undefined;
    if (!name) throw new Error(`missing:${c.mediaId ?? c.id}`);
    if (c.kind === "image" || c.kind === "text") args.push("-loop", "1", "-framerate", String(FPS), "-t", n(pl.len + 0.1), "-i", `@in/${name}`);
    else args.push("-ss", n(c.in), "-t", n(c.out - c.in), "-i", `@in/${name}`);
    inputOf.set(key, inputs);
    return inputs++;
  };

  const audible = (c: Clip) => {
    if (c.kind !== "video" && c.kind !== "audio") return false;
    const tr = trackOf(p, c.trackId);
    return !c.muted && c.volume > 0 && !tr?.muted && !!c.mediaId && !!o.hasAudio[c.mediaId];
  };

  const audioChain = (pl: Placed, k: number, delay: number, padTo?: number) => {
    const c = pl.clip;
    const f = ["asetpts=PTS-STARTPTS", ...atempoChain(c.speed), ...(Math.abs(c.volume - 1) > 1e-3 ? [`volume=${n(c.volume)}`] : []), AFMT, ...afades(c, pl.len)];
    if (padTo != null) f.push("apad", `atrim=duration=${n(padTo)}`);
    if (delay > 0) f.push(`adelay=${Math.round(delay * 1000)}:all=1`);
    const out = L("a");
    graph.push(`[${k}:a]${f.join(",")}[${out}]`);
    return out;
  };

  const silence = (len: number) => {
    const out = L("s");
    graph.push(`anullsrc=r=48000:cl=stereo,${AFMT},atrim=duration=${n(len)}[${out}]`);
    return out;
  };

  /* ---------- main track ---------- */
  const main = layoutMain(p);
  let vBase: string | null = null;
  let aBase: string | null = null;
  let mainLen = 0;
  for (let i = 0; i < main.length; i++) {
    const pl = main[i];
    const c = pl.clip;
    let v: string | null = null;
    let a: string | null = null;
    if (wantVideo) {
      const k = fileInput(pl);
      const f: string[] = [c.kind === "video" && Math.abs(c.speed - 1) > 1e-6 ? `setpts=(PTS-STARTPTS)/${n(c.speed)}` : "setpts=PTS-STARTPTS", ...pictureFilters(c, H)];
      if (c.fit === "fill") f.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`);
      else f.push(`scale=${W}:${H}:force_original_aspect_ratio=decrease`, `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${bg}`);
      f.push("setsar=1", `fps=${FPS}`, "format=yuv420p", "tpad=stop_mode=clone:stop_duration=1", `trim=duration=${n(pl.len)}`, "setpts=PTS-STARTPTS", ...fades(c, pl.len, false));
      v = L("v");
      graph.push(`[${k}:v]${f.join(",")}[${v}]`);
    }
    if (wantAudio) a = audible(c) ? audioChain(pl, fileInput(pl), 0, pl.len) : silence(pl.len);
    if (i === 0) {
      vBase = v;
      aBase = a;
      mainLen = pl.len;
      continue;
    }
    const d = pl.trans;
    if (d > 0) {
      const tr = c.transition?.type === "fadeblack" ? "fadeblack" : "fade";
      if (v && vBase) {
        const out = L("x");
        graph.push(`[${vBase}][${v}]xfade=transition=${tr}:duration=${n(d)}:offset=${n(mainLen - d)}[${out}]`);
        vBase = out;
      }
      if (a && aBase) {
        const out = L("y");
        graph.push(`[${aBase}][${a}]acrossfade=d=${n(d)}:c1=tri:c2=tri[${out}]`);
        aBase = out;
      }
    } else {
      if (v && vBase) {
        const out = L("x");
        graph.push(`[${vBase}][${v}]concat=n=2:v=1:a=0[${out}]`);
        vBase = out;
      }
      if (a && aBase) {
        const out = L("y");
        graph.push(`[${aBase}][${a}]concat=n=2:v=0:a=1[${out}]`);
        aBase = out;
      }
    }
    mainLen += pl.len - d;
  }

  if (wantVideo) {
    if (!vBase) {
      vBase = L("v");
      graph.push(`color=c=${bg}:s=${W}x${H}:r=${FPS}:d=${n(T)},format=yuv420p,setsar=1[${vBase}]`);
    } else if (T - mainLen > 1e-3) {
      const out = L("v");
      graph.push(`[${vBase}]tpad=stop_mode=add:stop_duration=${n(T - mainLen)}:color=${bg}[${out}]`);
      vBase = out;
    }
  }
  if (wantAudio) {
    if (!aBase) aBase = silence(T);
    else if (T - mainLen > 1e-3) {
      const out = L("y");
      graph.push(`[${aBase}]apad,atrim=duration=${n(T)}[${out}]`);
      aBase = out;
    }
  }

  /* ---------- overlay tracks (bottom track first, the top track is drawn last) ---------- */
  const mainId = p.tracks.find((t) => t.kind === "main")?.id;
  const placed = placeAll(p).filter((x) => x.clip.trackId !== mainId);
  const extraAudio: string[] = [];
  const trackOrder = [...p.tracks].reverse();
  for (const tr of trackOrder) {
    if (tr.kind === "main") continue;
    const list = placed.filter((x) => x.clip.trackId === tr.id).sort((a, b) => a.start - b.start);
    for (const pl of list) {
      const c = pl.clip;
      if (c.kind === "video" || c.kind === "image" || c.kind === "text") {
        if (wantVideo && !tr.hidden) {
          const k = fileInput(pl);
          const f: string[] = [];
          if (c.kind === "text") f.push("format=rgba");
          else {
            f.push(c.kind === "video" && Math.abs(c.speed - 1) > 1e-6 ? `setpts=(PTS-STARTPTS)/${n(c.speed)}` : "setpts=PTS-STARTPTS", ...pictureFilters(c, H));
            const ow = Math.max(2, Math.round((W * c.scale) / 2) * 2);
            f.push(`scale=${ow}:-2`, `fps=${FPS}`, "format=rgba");
          }
          if (c.opacity < 1) f.push(`colorchannelmixer=aa=${n(c.opacity)}`);
          f.push(`trim=duration=${n(pl.len)}`, "setpts=PTS-STARTPTS", ...fades(c, pl.len, true), `setpts=PTS+${n(pl.start)}/TB`);
          const ov = L("o");
          graph.push(`[${k}:v]${f.join(",")}[${ov}]`);
          const out = L("v");
          const pos = c.kind === "text" ? "x=0:y=0" : `x=${n(c.x * W)}-w/2:y=${n(c.y * H)}-h/2`;
          graph.push(`[${vBase}][${ov}]overlay=${pos}:eof_action=pass:enable='between(t,${n(pl.start)},${n(pl.end)})'[${out}]`);
          vBase = out;
        }
      }
      if (wantAudio && audible(c)) extraAudio.push(audioChain(pl, fileInput(pl), pl.start));
    }
  }

  let aOut = aBase;
  if (wantAudio && extraAudio.length) {
    aOut = L("m");
    graph.push(`[${aBase}]${extraAudio.map((x) => `[${x}]`).join("")}amix=inputs=${extraAudio.length + 1}:duration=first:dropout_transition=0:normalize=0[${aOut}]`);
  }

  const maps: string[] = [];
  if (o.format === "gif") {
    const gw = Math.min(o.gifWidth ?? 480, W);
    graph.push(`[${vBase}]fps=${o.gifFps ?? 12},scale=${gw}:-1:flags=lanczos,split[g1][g2];[g1]palettegen=stats_mode=diff[pal];[g2][pal]paletteuse=dither=bayer:bayer_scale=4[gout]`);
    maps.push("-map", "[gout]");
  } else {
    if (wantVideo) {
      // Overlays can leave an alpha plane (yuva420p), which libvpx refuses with its defaults.
      const out = L("v");
      graph.push(`[${vBase}]format=yuv420p[${out}]`);
      maps.push("-map", `[${out}]`);
    }
    if (wantAudio) maps.push("-map", `[${aOut}]`);
  }
  const g = graph.join(";");
  const all = [...args, "-filter_complex", g, ...maps, ...encoderArgs(o.format, o.crf, o.preset), "-t", n(T)];
  return { args: all, output: `output.${o.format}`, mime: MIME[o.format], duration: T, graph: g };
}

/** Media ids the export needs (for mounting and the audio probe). */
export function usedMedia(p: Project): string[] {
  const ids = new Set<string>();
  for (const c of p.clips) if (c.mediaId && mediaOf(p, c.mediaId)) ids.add(c.mediaId);
  return [...ids];
}
