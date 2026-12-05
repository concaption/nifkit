// Real-time preview: composites the active clips of the timeline onto a canvas and plays their audio in sync.
// Each video/audio clip borrows a media element from a small per-file pool (so 40 cuts of one file do not
// create 40 decoders). Audio runs through Web Audio for volume above 100%, fades and the recorder.
import { layoutMain, placeAll, projectDuration, srcTime, fadeGain, trackOf, type Clip, type Placed, type Project } from "./model";
import { drawPicture, drawText, mainAlpha, mainAudioGain, type Box } from "./render";
import type { Runtime } from "./media";

type Slot = {
  el: HTMLMediaElement;
  mediaId: string;
  owner: string | null;
  src?: MediaElementAudioSourceNode;
  gain?: GainNode;
};

export class Engine {
  project: Project | null = null;
  rt = new Map<string, Runtime>();
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  host: HTMLElement;
  W = 1280;
  H = 720;
  t = 0;
  playing = false;
  /** Clip boxes drawn on the last frame, in frame pixels. */
  boxes = new Map<string, Box>();
  onTime: (t: number) => void = () => {};
  onPlayState: (playing: boolean) => void = () => {};
  private p0 = 0;
  private t0 = 0;
  private raf = 0;
  private drawQueued = 0;
  private pools = new Map<string, Slot[]>();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private stopAt = Infinity;
  private dead = false;
  private held = 0;
  private drewOnce = false;

  constructor(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d")!;
    this.host = host;
  }

  get duration() {
    return this.project ? projectDuration(this.project) : 0;
  }

  setProject(p: Project, rt: Map<string, Runtime>) {
    this.project = p;
    this.rt = rt;
    // Drop pools for media that left the bin or lost their file.
    for (const [id, slots] of this.pools) {
      if (!rt.has(id) || !p.media.some((m) => m.id === id)) {
        for (const s of slots) this.killSlot(s);
        this.pools.delete(id);
      } else {
        for (const s of slots) if (s.el.src !== rt.get(id)!.url) {
          this.killSlot(s);
          slots.splice(slots.indexOf(s), 1);
        }
      }
    }
    this.sync(this.t);
    this.requestDraw();
  }

  setSize(W: number, H: number) {
    if (this.W === W && this.H === H) return;
    this.W = W;
    this.H = H;
    this.canvas.width = W;
    this.canvas.height = H;
    this.requestDraw();
  }

  seek(t: number) {
    this.t = Math.max(0, Math.min(t, Math.max(0, this.duration)));
    if (this.playing) {
      this.t0 = this.t;
      this.p0 = performance.now();
    }
    this.sync(this.t);
    this.requestDraw();
    this.onTime(this.t);
  }

  /** Must be called from a user gesture the first time (Web Audio). */
  play() {
    if (this.playing || !this.project) return;
    this.ensureAudio();
    if (this.t >= this.duration - 0.02) this.t = 0;
    this.playing = true;
    this.t0 = this.t;
    this.p0 = performance.now();
    this.onPlayState(true);
    const tick = () => {
      if (!this.playing || this.dead) return;
      const t = this.t0 + (performance.now() - this.p0) / 1000;
      const end = Math.min(this.duration, this.stopAt);
      if (t >= end) {
        this.t = end;
        this.draw(end);
        this.pause();
        this.onTime(this.t);
        return;
      }
      this.t = t;
      this.sync(t);
      this.draw(t);
      this.onTime(t);
      this.raf = requestAnimationFrame(tick);
    };
    this.sync(this.t);
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const slots of this.pools.values()) for (const s of slots) if (!s.el.paused) s.el.pause();
    this.sync(this.t);
    this.onPlayState(false);
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  destroy() {
    this.dead = true;
    this.pause();
    for (const slots of this.pools.values()) for (const s of slots) this.killSlot(s);
    this.pools.clear();
    this.ctx?.close().catch(() => {});
  }

  /* ---------- recording (real time) ---------- */

  /** Play from 0 to the end while recording the canvas and the mix. Resolves with a WebM/MP4 blob. */
  record(onProgress: (f: number) => void): { done: Promise<Blob>; cancel: () => void } {
    this.ensureAudio();
    const ctx = this.ctx!;
    if (!this.recDest) {
      this.recDest = ctx.createMediaStreamDestination();
      this.master!.connect(this.recDest);
    }
    const stream = this.canvas.captureStream(30);
    for (const tr of this.recDest.stream.getAudioTracks()) stream.addTrack(tr);
    const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4"];
    const type = types.find((x) => MediaRecorder.isTypeSupported(x)) ?? "";
    const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    let cancelled = false;
    const prevTime = this.onTime;
    const done = new Promise<Blob>((res, rej) => {
      rec.onstop = () => {
        this.onTime = prevTime;
        stream.getVideoTracks().forEach((t) => t.stop());
        if (cancelled) rej(new Error("cancelled"));
        else res(new Blob(chunks, { type: (rec.mimeType || type || "video/webm").split(";")[0] }));
      };
    });
    const total = this.duration;
    this.pause();
    this.seek(0);
    // Give the first frames a moment to decode before the clock starts.
    setTimeout(() => {
      if (cancelled) return;
      rec.start(500);
      this.onTime = (t) => {
        prevTime(t);
        onProgress(total ? t / total : 1);
      };
      const prevState = this.onPlayState;
      this.onPlayState = (p) => {
        prevState(p);
        if (!p) {
          this.onPlayState = prevState;
          if (rec.state !== "inactive") rec.stop();
        }
      };
      this.play();
    }, 400);
    return {
      done,
      cancel: () => {
        cancelled = true;
        this.pause();
        if (rec.state !== "inactive") rec.stop();
        else rec.onstop?.(new Event("stop"));
      },
    };
  }

  /* ---------- internals ---------- */

  private ensureAudio() {
    if (this.ctx) {
      void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      for (const slots of this.pools.values()) for (const s of slots) this.wire(s);
    } catch {
      this.ctx = null;
    }
  }

  private wire(s: Slot) {
    if (!this.ctx || s.src) return;
    try {
      s.src = this.ctx.createMediaElementSource(s.el);
      s.gain = this.ctx.createGain();
      s.src.connect(s.gain).connect(this.master!);
      s.el.muted = false;
      s.el.volume = 1;
    } catch {
      /* element already wired elsewhere */
    }
  }

  private killSlot(s: Slot) {
    try {
      s.el.pause();
      s.gain?.disconnect();
      s.src?.disconnect();
      s.el.removeAttribute("src");
      s.el.load();
      s.el.remove();
    } catch {
      /* gone */
    }
  }

  private acquire(c: Clip): Slot | null {
    const id = c.mediaId;
    if (!id) return null;
    const rt = this.rt.get(id);
    if (!rt) return null;
    let slots = this.pools.get(id);
    if (!slots) this.pools.set(id, (slots = []));
    let s = slots.find((x) => x.owner === c.id) ?? slots.find((x) => x.owner == null);
    if (!s) {
      const el = document.createElement(c.kind === "audio" ? "audio" : "video");
      el.preload = "auto";
      el.src = rt.url;
      el.muted = !this.ctx;
      (el as HTMLVideoElement).playsInline = true;
      el.addEventListener("seeked", () => this.requestDraw());
      el.addEventListener("loadeddata", () => this.requestDraw());
      this.host.appendChild(el);
      s = { el, mediaId: id, owner: null };
      this.wire(s);
      slots.push(s);
    }
    s.owner = c.id;
    return s;
  }

  private slotOf(c: Clip) {
    return c.mediaId ? this.pools.get(c.mediaId)?.find((x) => x.owner === c.id) : undefined;
  }

  /** Bring every media element in line with time t. */
  sync(t: number) {
    const p = this.project;
    if (!p) return;
    const playing = this.playing;
    const main = layoutMain(p);
    const mainId = main[0]?.clip.trackId;
    const needed = new Set<string>();
    for (const pl of placeAll(p)) {
      const c = pl.clip;
      if (c.kind !== "video" && c.kind !== "audio") continue;
      const pre = playing ? 0.6 : 0;
      if (t < pl.start - pre || t >= pl.end) continue;
      const s = this.acquire(c);
      if (!s) continue;
      needed.add(c.id);
      const el = s.el;
      const active = t >= pl.start;
      const want = Math.min(c.out - 0.001, srcTime(pl, Math.max(t, pl.start)));
      const tr = trackOf(p, c.trackId);
      let gain = c.muted || tr?.muted ? 0 : c.volume * fadeGain(pl, t);
      if (c.trackId === mainId) {
        const i = main.findIndex((x) => x.clip.id === c.id);
        gain *= mainAudioGain(main, i, t);
      }
      if (s.gain && this.ctx) s.gain.gain.setTargetAtTime(active ? gain : 0, this.ctx.currentTime, 0.015);
      else el.volume = Math.min(1, Math.max(0, gain));
      if (playing && active) {
        if (Math.abs(el.playbackRate - c.speed) > 1e-3) el.playbackRate = c.speed;
        if (el.paused) {
          if (Math.abs(el.currentTime - want) > 0.05) el.currentTime = want;
          void el.play().catch(() => {});
        } else if (Math.abs(el.currentTime - want) > 0.3) el.currentTime = want;
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - want) > 0.02 && !el.seeking) el.currentTime = want;
      }
    }
    for (const slots of this.pools.values())
      for (const s of slots)
        if (s.owner && !needed.has(s.owner)) {
          if (!s.el.paused) s.el.pause();
          s.owner = null;
        }
  }

  requestDraw() {
    if (this.drawQueued || this.playing) return;
    this.drawQueued = requestAnimationFrame(() => {
      this.drawQueued = 0;
      this.draw(this.t);
    });
  }

  private picture(pl: Placed): [CanvasImageSource, number, number] | null {
    const c = pl.clip;
    if (c.kind === "image") {
      const img = c.mediaId ? this.rt.get(c.mediaId)?.img : undefined;
      return img && img.complete ? [img, img.naturalWidth, img.naturalHeight] : null;
    }
    if (c.kind === "video") {
      const s = this.slotOf(c);
      const v = s?.el as HTMLVideoElement | undefined;
      return v && v.readyState >= 2 && v.videoWidth ? [v, v.videoWidth, v.videoHeight] : null;
    }
    return null;
  }

  draw(t: number) {
    const p = this.project;
    const g = this.g;
    const { W, H } = this;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.filter = "none";
    if (!p) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      g.restore();
      return;
    }
    const main = layoutMain(p);
    // Hold the last frame while a visible video is still seeking, instead of flashing black (at most ~0.5 s).
    const waiting = placeAll(p).some((pl) => pl.clip.kind === "video" && t >= pl.start && t < pl.end && pl.clip.mediaId && this.rt.has(pl.clip.mediaId) && !this.picture(pl) && !trackOf(p, pl.clip.trackId)?.hidden);
    if (waiting && this.held < 30 && this.drewOnce) {
      this.held++;
      g.restore();
      return;
    }
    this.held = 0;
    this.drewOnce = true;
    this.boxes.clear();
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    main.forEach((pl, i) => {
      if (t < pl.start || t >= pl.end) return;
      const a = mainAlpha(main, i, t);
      if (a <= 0) return;
      g.globalAlpha = a;
      g.fillStyle = p.background;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      const pic = this.picture(pl);
      if (pic) {
        const b = drawPicture(g, pic[0], pic[1], pic[2], pl.clip, true, W, H, a);
        if (b) this.boxes.set(pl.clip.id, b);
      } else if (pl.clip.mediaId && !this.rt.has(pl.clip.mediaId)) this.missing(0, 0, W, H, a);
    });
    const placed = placeAll(p);
    for (const tr of [...p.tracks].reverse()) {
      if (tr.kind !== "overlay" || tr.hidden) continue;
      for (const pl of placed) {
        if (pl.clip.trackId !== tr.id || t < pl.start || t >= pl.end) continue;
        const c = pl.clip;
        const a = c.opacity * fadeGain(pl, t);
        if (c.kind === "text") {
          const b = drawText(g, c, W, H, a);
          if (b) this.boxes.set(c.id, b);
          continue;
        }
        const pic = this.picture(pl);
        if (pic) {
          const b = drawPicture(g, pic[0], pic[1], pic[2], c, false, W, H, a);
          if (b) this.boxes.set(c.id, b);
        } else if (c.mediaId && !this.rt.has(c.mediaId)) {
          const s = c.scale * W;
          this.missing(c.x * W - s / 2, c.y * H - s / 4, s, s / 2, a);
        }
      }
    }
    g.restore();
  }

  private missing(x: number, y: number, w: number, h: number, a: number) {
    const g = this.g;
    g.save();
    g.globalAlpha = a;
    g.fillStyle = "#3a3a3a";
    g.fillRect(x, y, w, h);
    g.strokeStyle = "#888";
    g.lineWidth = Math.max(2, h / 60);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y + h);
    g.moveTo(x + w, y);
    g.lineTo(x, y + h);
    g.stroke();
    g.restore();
  }
}
