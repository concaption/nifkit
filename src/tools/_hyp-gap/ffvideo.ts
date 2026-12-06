// Pure ffmpeg argument builders for video-merge and video-reframe (no DOM, unit-tested in node).
// Input paths use the "@in/<name>" form that runFfmpeg in ../_media/ffmpeg rewrites.

export type Fit = "letterbox" | "fill";
export type Clip = { name: string; duration: number; hasAudio: boolean };

export const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const num = (x: number) => String(Math.round(x * 1000) / 1000);
const hex = (c: string) => "0x" + (/^#?([0-9a-f]{6})$/i.exec(c)?.[1] ?? "000000");

/** Scale-and-fit filter for one stream into W x H. */
export function fitChain(W: number, H: number, fit: Fit, pad = "#000000") {
  return fit === "fill"
    ? `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`
    : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${hex(pad)}`;
}

/**
 * Join clips end to end: every clip is fitted to W x H at a common fps, clips without sound get
 * silence of their own length, then one concat filter. `audio: false` drops all sound.
 */
export function buildMerge(clips: Clip[], o: { w: number; h: number; fps: number; fit: Fit; audio: boolean; pad?: string }) {
  const W = even(o.w),
    H = even(o.h);
  const args: string[] = [];
  for (const c of clips) args.push("-i", `@in/${c.name}`);
  const g: string[] = [];
  const seq: string[] = [];
  clips.forEach((c, i) => {
    g.push(`[${i}:v]${fitChain(W, H, o.fit, o.pad)},setsar=1,fps=${o.fps},format=yuv420p,setpts=PTS-STARTPTS[v${i}]`);
    seq.push(`[v${i}]`);
    if (o.audio) {
      const d = num(c.duration);
      g.push(
        c.hasAudio
          ? `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=0:${d},asetpts=PTS-STARTPTS[a${i}]`
          : `anullsrc=r=48000:cl=stereo,atrim=0:${d},asetpts=PTS-STARTPTS[a${i}]`,
      );
      seq.push(`[a${i}]`);
    }
  });
  g.push(`${seq.join("")}concat=n=${clips.length}:v=1:a=${o.audio ? 1 : 0}${o.audio ? "[v][a]" : "[v]"}`);
  args.push("-filter_complex", g.join(";"), "-map", "[v]");
  if (o.audio) args.push("-map", "[a]");
  return { args, w: W, h: H, duration: clips.reduce((s, c) => s + c.duration, 0) };
}

export type ReframeMode = "crop" | "blur" | "color";

/**
 * Reframe one video into W x H. crop: fill and crop, `pos` 0..1 slides the window along the
 * axis that has room. blur: the video fitted on top of a blurred, filled copy of itself.
 * color: the video fitted on a solid colour.
 */
export function buildReframe(o: { w: number; h: number; mode: ReframeMode; pos: number; blur: number; color: string; input?: string }) {
  const W = even(o.w),
    H = even(o.h);
  const p = num(Math.max(0, Math.min(1, o.pos)));
  const input = o.input ?? "@input";
  if (o.mode === "crop")
    return { args: ["-i", input, "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}:(iw-ow)*${p}:(ih-oh)*${p},setsar=1`], w: W, h: H };
  if (o.mode === "color") return { args: ["-i", input, "-vf", `${fitChain(W, H, "letterbox", o.color)},setsar=1`], w: W, h: H };
  // Blur on a small copy (fast in wasm), then scale it back up: the upscale softens it further.
  const { sw, sh, r } = blurPlan(W, H, o.blur);
  const graph = [
    `[0:v]split=2[bg][fg]`,
    `[bg]scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},boxblur=${r}:2,scale=${W}:${H}:flags=bilinear,eq=brightness=-0.06[bgb]`,
    `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos[fgs]`,
    `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]`,
  ].join(";");
  return { args: ["-i", input, "-filter_complex", graph, "-map", "[v]", "-map", "0:a?"], w: W, h: H };
}

/** Background blur: done on a 1/8 size copy; the radius is capped so chroma planes stay valid. */
export function blurPlan(W: number, H: number, blur: number) {
  const sw = even(W / 8),
    sh = even(H / 8);
  const r = Math.max(1, Math.min(Math.floor(Math.min(sw, sh) / 4) - 1, Math.round(blur)));
  /** Roughly the same softness as a canvas blur() at full size, in pixels. */
  return { sw, sh, r, cssPx: r * (W / sw) * 0.58 };
}

/** Visible window (fractions of the source) for crop mode: what the live preview draws. */
export function cropWindow(srcW: number, srcH: number, W: number, H: number, pos: number) {
  const s = Math.max(W / srcW, H / srcH);
  const cw = W / s,
    ch = H / s;
  return { sx: (srcW - cw) * pos, sy: (srcH - ch) * pos, sw: cw, sh: ch };
}

/** Where a fitted (letterboxed) source sits inside W x H. */
export function fitRect(srcW: number, srcH: number, W: number, H: number) {
  const s = Math.min(W / srcW, H / srcH);
  const w = srcW * s,
    h = srcH * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
