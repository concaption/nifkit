// Playback and mixdown. The same graph builder feeds the live AudioContext (play, loop, VU meter)
// and an OfflineAudioContext (export), so what you hear is what you export.

import { audioCtx, dbToGain, fromBuffer, type Pcm } from "../_media/audio";
import { clipEnd, envAt, type Clip, type Project, type Track } from "./model";
import type { Source } from "./sources";

const ended = new WeakSet<AudioBufferSourceNode>();
const watch = (n: AudioBufferSourceNode) => (n.onended = () => ended.add(n));

type TrackNodes = Map<string, { gain: GainNode; pan: StereoPannerNode }>;

export function trackGain(p: Project, t: Track) {
  const solo = p.tracks.some((x) => x.solo);
  return t.mute || (solo && !t.solo) ? 0 : dbToGain(t.vol);
}

function makeTracks(ctx: BaseAudioContext, p: Project, dest: AudioNode): TrackNodes {
  const m: TrackNodes = new Map();
  for (const t of p.tracks) {
    const gain = ctx.createGain();
    gain.gain.value = trackGain(p, t);
    const pan = ctx.createStereoPanner();
    pan.pan.value = t.pan;
    gain.connect(pan).connect(dest);
    m.set(t.id, { gain, pan });
  }
  return m;
}

function curve(c: Clip, a: number, b: number, g: number, points = 64) {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) out[i] = g * envAt(c, a + ((b - a) * i) / (points - 1));
  return out;
}

/**
 * Schedule every clip overlapping timeline frames [from, to) so that frame `from` sounds at context time `when`.
 * Returns the started nodes (to stop them later).
 */
function schedule(ctx: BaseAudioContext, p: Project, sources: Map<string, Source>, tracks: TrackNodes, from: number, to: number, when: number) {
  const nodes: AudioBufferSourceNode[] = [];
  const r = p.rate;
  for (const c of p.clips) {
    const s = sources.get(c.src);
    const tn = tracks.get(c.track);
    if (!s || !tn || c.start >= to || clipEnd(c) <= from) continue;
    const a = Math.max(from, c.start);
    const b = Math.min(to, clipEnd(c));
    const la = a - c.start; // clip-local frames
    const lb = b - c.start;
    const t0 = when + (a - from) / r;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    const g = ctx.createGain();
    const lin = dbToGain(c.gain);
    g.gain.value = lin * envAt(c, la);
    try {
      if (c.fadeIn > la) {
        const e = Math.min(c.fadeIn, lb);
        g.gain.setValueCurveAtTime(curve(c, la, e, lin), t0, Math.max(1e-3, (e - la) / r - 1e-4));
        g.gain.setValueAtTime(lin * envAt(c, e), t0 + (e - la) / r);
      }
      const fo = c.dur - c.fadeOut;
      if (c.fadeOut > 0 && fo < lb) {
        const s0 = Math.max(fo, la, c.fadeIn > la ? Math.min(c.fadeIn, lb) : la);
        if (lb > s0) g.gain.setValueCurveAtTime(curve(c, s0, lb, lin), t0 + (s0 - la) / r + 2e-4, Math.max(1e-3, (lb - s0) / r - 2e-4));
      }
    } catch {
      /* overlapping automation on a tiny clip: plain gain is fine */
    }
    src.connect(g).connect(tn.gain);
    src.start(Math.max(when, t0), (c.offset + la) / s.rate, (b - a) / r);
    nodes.push(src);
  }
  return nodes;
}

/** Render [from, to) of the project to PCM at `rate` with 1 or 2 channels. */
export async function mixdown(p: Project, sources: Map<string, Source>, from: number, to: number, rate: number, channels: 1 | 2): Promise<Pcm> {
  const len = Math.max(1, Math.ceil(((to - from) / p.rate) * rate));
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: len, sampleRate: rate });
  const tracks = makeTracks(ctx, p, ctx.destination);
  schedule(ctx, p, sources, tracks, from, to, 0);
  const out = fromBuffer(await ctx.startRendering());
  if (channels === 2) return out;
  const L = out.ch[0];
  const R = out.ch[1];
  const m = new Float32Array(L.length);
  for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) * 0.5;
  return { ch: [m], rate };
}

/** Live playback with loop, VU levels and live mixer changes. */
export class Engine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private an: AnalyserNode[] = [];
  private nodes: AudioBufferSourceNode[] = [];
  private tracks: TrackNodes = new Map();
  private timer = 0;
  private buf = new Float32Array(2048);
  playing = false;
  mode: "project" | "preview" = "project";
  private from = 0;
  private to = 0;
  private loop: [number, number] | null = null;
  private rate = 48000;
  private t0 = 0; // ctx time at which frame `from` played
  private passEnd = 0; // ctx time when the current scheduled pass ends
  private nextScheduled = false;
  private proj: Project | null = null;
  private sources: Map<string, Source> = new Map();
  onEnd: (() => void) | null = null;

  private setup() {
    const ctx = audioCtx();
    if (this.ctx !== ctx) {
      this.ctx = ctx;
      this.master = ctx.createGain();
      const split = ctx.createChannelSplitter(2);
      this.an = [0, 1].map(() => {
        const a = ctx.createAnalyser();
        a.fftSize = 2048;
        return a;
      });
      this.master.connect(ctx.destination);
      this.master.connect(split);
      split.connect(this.an[0], 0);
      split.connect(this.an[1], 1);
    }
    return this.ctx;
  }

  /** Play [from, to); with `loop`, repeat [loop[0], loop[1]) gaplessly after reaching loop[1]. */
  play(p: Project, sources: Map<string, Source>, from: number, to: number, loop: [number, number] | null) {
    this.stop();
    const ctx = this.setup();
    if (to <= from) return;
    this.proj = p;
    this.sources = sources;
    this.rate = p.rate;
    this.from = from;
    this.to = to;
    this.loop = loop && loop[1] - loop[0] > p.rate * 0.02 ? loop : null;
    this.tracks = makeTracks(ctx, p, this.master!);
    const when = ctx.currentTime + 0.05;
    this.t0 = when;
    this.nodes = schedule(ctx, p, sources, this.tracks, from, to, when);
    this.nodes.forEach(watch);
    this.mode = "project";
    this.passEnd = when + (to - from) / p.rate;
    this.nextScheduled = false;
    this.playing = true;
    this.timer = window.setInterval(() => this.tick(), 40);
  }

  private tick() {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (this.loop) {
      if (!this.nextScheduled && now > this.passEnd - 0.3) {
        const [a, b] = this.loop;
        const more = schedule(ctx, this.proj!, this.sources, this.tracks, a, b, this.passEnd);
        this.nodes = [...this.nodes.filter((n) => !ended.has(n)), ...more];
        more.forEach(watch);
        this.nextScheduled = true;
        this.nextStart = this.passEnd;
      }
      if (this.nextScheduled && now >= this.nextStart) {
        this.from = this.loop[0];
        this.to = this.loop[1];
        this.t0 = this.nextStart;
        this.passEnd = this.nextStart + (this.to - this.from) / this.rate;
        this.nextScheduled = false;
      }
    } else if (now >= this.passEnd + 0.05) {
      this.stop();
      this.onEnd?.();
    }
  }
  private nextStart = 0;

  /** Current timeline frame. */
  position() {
    if (!this.playing || !this.ctx) return this.from;
    const now = this.ctx.currentTime;
    const f = this.from + Math.max(0, now - this.t0) * this.rate;
    return Math.min(this.to, f);
  }

  /** Apply mute/solo/volume/pan changes while playing. */
  updateMix(p: Project) {
    if (!this.playing || !this.ctx) return;
    for (const t of p.tracks) {
      const n = this.tracks.get(t.id);
      if (!n) continue;
      n.gain.gain.setTargetAtTime(trackGain(p, t), this.ctx.currentTime, 0.015);
      n.pan.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.015);
    }
  }

  setLoop(loop: [number, number] | null) {
    this.loop = loop;
  }

  stop() {
    clearInterval(this.timer);
    for (const n of this.nodes) {
      try {
        n.stop();
      } catch {
        /* not started */
      }
      n.disconnect();
    }
    this.nodes = [];
    for (const t of this.tracks.values()) t.pan.disconnect();
    this.tracks = new Map();
    this.playing = false;
  }

  /** Peak levels (0..1) of the left and right master channels right now. */
  levels(): [number, number] {
    if (!this.playing || !this.an.length) return [0, 0];
    return this.an.map((a) => {
      const b = this.buf.subarray(0, a.fftSize);
      a.getFloatTimeDomainData(b);
      let m = 0;
      for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]));
      return m;
    }) as [number, number];
  }

  /** Play a standalone PCM (effect preview). */
  preview(pcm: Pcm) {
    this.stop();
    const ctx = this.setup();
    const b = new AudioBuffer({ length: Math.max(1, pcm.ch[0].length), numberOfChannels: pcm.ch.length, sampleRate: pcm.rate });
    pcm.ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.master!);
    src.start();
    this.nodes = [src];
    this.playing = true;
    this.mode = "preview";
    this.from = 0;
    this.to = b.length;
    this.rate = pcm.rate;
    this.t0 = ctx.currentTime;
    this.passEnd = ctx.currentTime + b.duration;
    this.loop = null;
    this.timer = window.setInterval(() => this.tick(), 40);
  }
}
