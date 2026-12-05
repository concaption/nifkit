// Canvas drawing for the timeline: one canvas per track row plus the ruler.

import { dbToGain, fmtTime } from "../_media/audio";
import { clipEnd, envAt, type Clip, type Marker } from "./model";
import { minMax, type Source } from "./sources";
import type { Palette } from "./ui";

export const TITLE_H = 15;

export type TrackDraw = {
  clips: Clip[];
  sources: Map<string, Source>;
  spp: number; // frames per pixel
  x0: number; // frame at x = 0
  sel: { a: number; b: number } | null;
  selClip: string | null;
  markers: Marker[];
  pal: Palette;
  muted: boolean;
};

export function drawTrack(g: CanvasRenderingContext2D, W: number, H: number, d: TrackDraw) {
  const { spp, x0, pal } = d;
  const X = (f: number) => (f - x0) / spp;
  g.clearRect(0, 0, W, H);
  if (d.sel && d.sel.b > d.sel.a) {
    const a = X(d.sel.a);
    const b = X(d.sel.b);
    g.fillStyle = pal.brand(0.1);
    g.fillRect(a, 0, Math.max(1, b - a), H);
  }
  for (const c of d.clips) {
    const s = d.sources.get(c.src);
    const x1 = X(c.start);
    const x2 = X(clipEnd(c));
    if (x2 < -2 || x1 > W + 2 || !s) continue;
    const selected = c.id === d.selClip;
    const L = Math.max(-2, x1);
    const R = Math.min(W + 2, x2);
    const th = H >= 56 ? TITLE_H : 0;
    // body
    g.fillStyle = pal.brand(selected ? 0.16 : 0.08);
    g.fillRect(L, 0, R - L, H);
    if (th) {
      g.fillStyle = pal.brand(selected ? 0.32 : 0.18);
      g.fillRect(L, 0, R - L, th);
      if (R - L > 30) {
        g.save();
        g.beginPath();
        g.rect(L, 0, R - L - 4, th);
        g.clip();
        g.fillStyle = pal.text(0.85);
        g.font = "500 10.5px system-ui, sans-serif";
        g.textBaseline = "middle";
        const label = c.gain ? `${c.name}  ${c.gain > 0 ? "+" : ""}${c.gain.toFixed(1)} dB` : c.name;
        g.fillText(label, Math.max(L, x1) + 5, th / 2 + 0.5);
        g.restore();
      }
    }
    // waveform
    const nCh = Math.min(2, s.ch.length);
    const top = th + 1;
    const lane = (H - top - 1) / nCh;
    const gain = dbToGain(c.gain);
    const fades = c.fadeIn > 0 || c.fadeOut > 0;
    g.fillStyle = d.muted ? pal.muted(0.6) : pal.brand(selected ? 1 : 0.85);
    g.strokeStyle = g.fillStyle;
    for (let ch = 0; ch < nCh; ch++) {
      const cy = top + lane * ch + lane / 2;
      const amp = lane / 2 - 1;
      g.fillStyle = pal.border(0.6);
      g.fillRect(Math.max(L, x1), Math.round(cy), Math.min(R, x2) - Math.max(L, x1), 1);
      g.fillStyle = d.muted ? pal.muted(0.6) : pal.brand(selected ? 1 : 0.85);
      if (spp >= 1) {
        const p0 = Math.max(0, Math.floor(Math.max(L, x1)));
        const p1 = Math.min(W, Math.ceil(Math.min(R, x2)));
        for (let px = p0; px < p1; px++) {
          const la = Math.max(0, x0 + px * spp - c.start);
          const lb = Math.min(c.dur, x0 + (px + 1) * spp - c.start);
          if (lb <= la) continue;
          let [lo, hi] = minMax(s, ch, c.offset + la, c.offset + lb);
          const k = gain * (fades ? envAt(c, (la + lb) / 2) : 1);
          lo = Math.max(-1, lo * k);
          hi = Math.min(1, hi * k);
          const y1 = cy - hi * amp;
          g.fillRect(px, y1, 1, Math.max(1, (hi - lo) * amp));
        }
      } else {
        // Sample level: a line through each sample, dots when they are far apart.
        const f0 = Math.max(c.start, Math.floor(x0) - 1);
        const f1 = Math.min(clipEnd(c), Math.ceil(x0 + W * spp) + 1);
        const x = s.ch[Math.min(ch, s.ch.length - 1)];
        g.lineWidth = 1.25;
        g.beginPath();
        for (let f = f0; f < f1; f++) {
          const li = f - c.start;
          const v = Math.max(-1, Math.min(1, x[c.offset + li] * gain * (fades ? envAt(c, li) : 1)));
          const px = X(f);
          const py = cy - v * amp;
          if (f === f0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
        if (1 / spp > 6)
          for (let f = f0; f < f1; f++) {
            const li = f - c.start;
            const v = Math.max(-1, Math.min(1, x[c.offset + li] * gain * (fades ? envAt(c, li) : 1)));
            g.fillRect(X(f) - 1.5, cy - v * amp - 1.5, 3, 3);
          }
      }
    }
    // fade envelope
    if (fades) {
      g.strokeStyle = pal.text(0.55);
      g.lineWidth = 1;
      g.beginPath();
      const segs: [number, number][] = [];
      if (c.fadeIn) segs.push([0, c.fadeIn]);
      if (c.fadeOut) segs.push([c.dur - c.fadeOut, c.dur]);
      for (const [a, b] of segs) {
        const n = 24;
        for (let i = 0; i <= n; i++) {
          const li = a + ((b - a) * i) / n;
          const px = X(c.start + li);
          const py = H - 1 - envAt(c, li) * (H - top - 2);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
      }
      g.stroke();
    }
    // fade handles (small squares at the top corners of the waveform area)
    if (selected && th && x2 - x1 > 24) {
      g.fillStyle = pal.card();
      g.strokeStyle = pal.brand();
      for (const hx of [x1 + c.fadeIn / spp, x2 - c.fadeOut / spp]) {
        g.fillRect(hx - 4, top, 8, 8);
        g.strokeRect(hx - 3.5, top + 0.5, 7, 7);
      }
    }
    // outline
    g.strokeStyle = selected ? pal.brand() : pal.brand(0.45);
    g.lineWidth = selected ? 1.5 : 1;
    g.strokeRect(x1 + 0.5, 0.5, x2 - x1 - 1, H - 1);
  }
  for (const m of d.markers) {
    const x = Math.round(X(m.at)) + 0.5;
    if (x < 0 || x > W) continue;
    g.strokeStyle = pal.muted(0.7);
    g.setLineDash([3, 3]);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
    g.setLineDash([]);
  }
  if (d.sel) {
    g.fillStyle = pal.brand();
    for (const f of d.sel.a === d.sel.b ? [d.sel.a] : [d.sel.a, d.sel.b]) g.fillRect(Math.round(X(f)), 0, 1, H);
  }
}

const STEPS = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

export function drawRuler(g: CanvasRenderingContext2D, W: number, H: number, rate: number, spp: number, x0: number, pal: Palette, sel: { a: number; b: number } | null, markers: Marker[], loop: boolean) {
  g.clearRect(0, 0, W, H);
  const secPx = spp / rate;
  const step = STEPS.find((s) => s / secPx >= 90) ?? 3600;
  const minor = step / (String(step).startsWith("2") ? 4 : 5);
  const X = (f: number) => (f - x0) / spp;
  if (sel && sel.b > sel.a) {
    g.fillStyle = pal.brand(loop ? 0.3 : 0.16);
    g.fillRect(X(sel.a), 0, X(sel.b) - X(sel.a), H);
  }
  const tStart = Math.floor(x0 / rate / minor) * minor;
  const tEnd = (x0 + W * spp) / rate;
  const dec = step < 0.001 ? 4 : step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  g.font = "10.5px system-ui, sans-serif";
  g.textBaseline = "top";
  for (let k = 0, t = tStart; t <= tEnd + minor; k++, t = tStart + k * minor) {
    const x = Math.round(t * rate - x0) / spp;
    const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    g.fillStyle = pal.muted(major ? 0.9 : 0.5);
    g.fillRect(Math.round(x), major ? H - 10 : H - 5, 1, major ? 10 : 5);
    if (major && t >= 0) {
      g.fillStyle = pal.muted();
      g.fillText(fmtTime(Math.round(t / step) * step, dec), Math.round(x) + 3, 3);
    }
  }
  for (const m of markers) {
    const x = Math.round(X(m.at));
    if (x < -40 || x > W + 4) continue;
    g.fillStyle = pal.text(0.8);
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x - 4, H - 7);
    g.lineTo(x + 4, H - 7);
    g.closePath();
    g.fill();
    if (m.label) {
      g.font = "500 10px system-ui, sans-serif";
      g.fillText(m.label, x + 6, H - 13);
    }
  }
  g.fillStyle = pal.border();
  g.fillRect(0, H - 1, W, 1);
}
