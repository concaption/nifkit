// Subtitle drawing shared by the live preview and the burn-in render, so the preview matches the output exactly.
import { decodeEntities, stripTags, type Cue } from "../_subtitles/core";

export type SubStyle = {
  font: "sans" | "serif" | "mono" | "rounded";
  size: number; // percent of video height
  bold: boolean;
  color: string;
  outline: string;
  outlineWidth: number; // percent of font size
  box: boolean;
  boxColor: string;
  boxOpacity: number; // 0..100
  position: "bottom" | "middle" | "top";
  margin: number; // percent of video height
};

const FAMILY: Record<SubStyle["font"], string> = {
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "'Courier New', ui-monospace, monospace",
  rounded: "'Trebuchet MS', Verdana, sans-serif",
};

function hexToRgba(hex: string, a: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Text of a cue as display lines: tags removed, entities decoded, long lines wrapped to the width. */
export function cueLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const raw of decodeEntities(stripTags(text)).split(/\r?\n/)) {
    const words = raw.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line);
        line = w;
      } else line = test;
    }
    if (line) out.push(line);
  }
  return out;
}

/** Draw one cue onto a transparent canvas of the video size. */
export function drawCue(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, s: SubStyle) {
  const px = Math.max(8, Math.round((h * s.size) / 100));
  ctx.font = `${s.bold ? 700 : 500} ${px}px ${FAMILY[s.font]}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "inherit";
  const lines = cueLines(ctx, text, w * 0.9);
  if (!lines.length) return;
  const lh = px * 1.25;
  const block = lines.length * lh;
  const m = (h * s.margin) / 100;
  const top = s.position === "top" ? m : s.position === "middle" ? (h - block) / 2 : h - m - block;
  const padX = px * 0.35;
  lines.forEach((ln, i) => {
    const y = top + i * lh + lh / 2;
    if (s.box) {
      const tw = ctx.measureText(ln).width;
      ctx.fillStyle = hexToRgba(s.boxColor, s.boxOpacity / 100);
      ctx.fillRect(w / 2 - tw / 2 - padX, y - lh / 2, tw + padX * 2, lh);
    }
    if (s.outlineWidth > 0) {
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.lineWidth = (px * s.outlineWidth) / 100 * 2;
      ctx.strokeStyle = s.outline;
      ctx.strokeText(ln, w / 2, y);
    }
    ctx.fillStyle = s.color;
    ctx.fillText(ln, w / 2, y);
  });
}

export function activeCue(cues: Cue[], ms: number) {
  return cues.filter((c) => ms >= c.start && ms < c.end);
}

/**
 * Timeline of overlay frames for ffmpeg's concat demuxer: one PNG per change (cue starts, ends, overlaps).
 * Each entry shows the text of every cue active during [t, next t).
 */
export function segments(cues: Cue[], durationMs: number): { start: number; end: number; text: string }[] {
  const pts = new Set<number>([0, durationMs]);
  for (const c of cues) {
    if (c.start < durationMs) pts.add(Math.max(0, c.start));
    if (c.end < durationMs) pts.add(Math.max(0, c.end));
  }
  const times = [...pts].sort((a, b) => a - b);
  const out: { start: number; end: number; text: string }[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const a = times[i];
    const b = times[i + 1];
    if (b <= a) continue;
    const text = activeCue(cues, a).map((c) => c.text).join("\n");
    const prev = out[out.length - 1];
    if (prev && prev.text === text) prev.end = b;
    else out.push({ start: a, end: b, text });
  }
  return out;
}
