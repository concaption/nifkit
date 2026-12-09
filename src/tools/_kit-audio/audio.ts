"use client";
// Browser audio plumbing for the audio kit: one shared low-latency AudioContext, feature detection, microphone
// capture through an AudioWorklet (with an AnalyserNode fallback), Web MIDI input, and offline rendering.
// Nothing here sends audio anywhere: the microphone stream only feeds local analysis.

let shared: AudioContext | null = null;

/** The kit's AudioContext, created lazily (call from a user gesture the first time so it can start). */
export function getCtx(): AudioContext {
  if (!shared || shared.state === "closed") shared = new AudioContext({ latencyHint: "interactive" });
  if (shared.state === "suspended") void shared.resume();
  return shared;
}

export const hasAudio = () => typeof window !== "undefined" && typeof window.AudioContext === "function";
export const hasMic = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
export const hasMidi = () => typeof navigator !== "undefined" && "requestMIDIAccess" in navigator;
export const hasWorklet = () => typeof window !== "undefined" && typeof AudioWorkletNode === "function";

/** String key (looked up in a tool's `t`) for a getUserMedia failure. */
export function micErrorKey(e: unknown): "errDenied" | "errNotFound" | "errBusy" | "errOther" {
  const name = e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "errDenied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "errNotFound";
  if (name === "NotReadableError" || name === "AbortError") return "errBusy";
  return "errOther";
}

// Forwards raw input in blocks of 1024 frames (8 render quanta), so the main thread gets ~45 messages a second.
const CAPTURE = `class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===1024){this.port.postMessage(this.b.slice(0));this.n=0}}}return true}}registerProcessor("kit-audio-capture",C)`;
const loaded = new WeakSet<BaseAudioContext>();

export type MicSession = {
  ctx: AudioContext;
  sampleRate: number;
  /** The most recent `n` samples (n <= ring size), oldest first. */
  latest: (n: number) => Float32Array;
  /** Total frames received so far. */
  frames: () => number;
  /** Every sample from start (only when `keep` was set), for recording. */
  recorded: () => Float32Array;
  deviceLabel: string;
  stop: () => void;
};

/**
 * Open the microphone with the browser's voice processing turned off (echo cancellation, noise suppression and
 * auto gain all bend pitch and level readings) and start collecting samples into a ring buffer.
 * `voice` keeps that processing on instead (better for speech recognition). `stream` captures a stream the caller
 * already has (for example shared tab audio); the session owns it from then on and stops its tracks on `stop()`.
 */
export async function openMic({
  ring = 16384,
  keep = false,
  deviceId,
  onBlock,
  voice = false,
  stream: given,
}: { ring?: number; keep?: boolean; deviceId?: string; onBlock?: (block: Float32Array) => void; voice?: boolean; stream?: MediaStream } = {}): Promise<MicSession> {
  const stream =
    given ??
    (await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: voice, noiseSuppression: voice, autoGainControl: voice, deviceId: deviceId ? { exact: deviceId } : undefined },
    }));
  const ctx = getCtx();
  const src = ctx.createMediaStreamSource(stream);
  const buf = new Float32Array(ring);
  let write = 0;
  let total = 0;
  const kept: Float32Array[] = [];
  const take = (block: Float32Array) => {
    for (let i = 0; i < block.length; i++) {
      buf[write] = block[i];
      write = (write + 1) % ring;
    }
    total += block.length;
    if (keep) kept.push(block);
    onBlock?.(block);
  };

  let node: AudioNode;
  let timer = 0;
  const sink = ctx.createGain();
  sink.gain.value = 0;
  if (hasWorklet()) {
    if (!loaded.has(ctx)) {
      const url = URL.createObjectURL(new Blob([CAPTURE], { type: "application/javascript" }));
      try {
        await ctx.audioWorklet.addModule(url);
        loaded.add(ctx);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const w = new AudioWorkletNode(ctx, "kit-audio-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
    w.port.onmessage = (e: MessageEvent<Float32Array>) => take(e.data);
    node = w;
  } else {
    // Fallback: poll an analyser. Gaps are possible but the detector only needs recent frames.
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    const block = new Float32Array(an.fftSize);
    let last = ctx.currentTime;
    timer = window.setInterval(() => {
      const now = ctx.currentTime;
      const n = Math.min(block.length, Math.round((now - last) * ctx.sampleRate));
      last = now;
      if (n <= 0) return;
      an.getFloatTimeDomainData(block);
      take(block.slice(block.length - n));
    }, 20);
    node = an;
  }
  src.connect(node);
  // Keep the graph pulled (some browsers stop processing nodes with no path to the destination).
  node.connect(sink).connect(ctx.destination);

  const track = stream.getAudioTracks()[0];
  return {
    ctx,
    sampleRate: ctx.sampleRate,
    deviceLabel: track?.label ?? "",
    frames: () => total,
    latest: (n: number) => {
      n = Math.min(n, ring);
      const out = new Float32Array(n);
      const start = (write - n + ring) % ring;
      for (let i = 0; i < n; i++) out[i] = buf[(start + i) % ring];
      return out;
    },
    recorded: () => {
      const len = kept.reduce((s, b) => s + b.length, 0);
      const out = new Float32Array(len);
      let o = 0;
      for (const b of kept) {
        out.set(b, o);
        o += b.length;
      }
      return out;
    },
    stop: () => {
      if (timer) clearInterval(timer);
      try {
        src.disconnect();
        node.disconnect();
        sink.disconnect();
      } catch {
        /* already gone */
      }
      if (node instanceof AudioWorkletNode) node.port.onmessage = null;
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/* ---------------------------------------------------------------------- MIDI */

export type MidiMessage = { type: "on" | "off"; note: number; velocity: number } | { type: "cc"; controller: number; value: number };

/** Listen to every connected MIDI input (and ones plugged in later). Returns the input names and a stop function. */
export async function listenMidi(onMessage: (m: MidiMessage) => void, onDevices?: (names: string[]) => void): Promise<() => void> {
  const access = await (navigator as Navigator & { requestMIDIAccess: (o?: { sysex?: boolean }) => Promise<MIDIAccess> }).requestMIDIAccess({ sysex: false });
  const handler = (e: Event) => {
    const d = (e as MIDIMessageEvent).data;
    if (!d || d.length < 2) return;
    const hi = d[0] & 0xf0;
    if (hi === 0x90 && d[2] > 0) onMessage({ type: "on", note: d[1], velocity: d[2] });
    else if (hi === 0x80 || (hi === 0x90 && d[2] === 0)) onMessage({ type: "off", note: d[1], velocity: 0 });
    else if (hi === 0xb0) onMessage({ type: "cc", controller: d[1], value: d[2] });
  };
  const bind = () => {
    const names: string[] = [];
    access.inputs.forEach((input) => {
      input.onmidimessage = handler;
      names.push(input.name || input.manufacturer || "MIDI");
    });
    onDevices?.(names);
  };
  bind();
  access.onstatechange = bind;
  return () => {
    access.onstatechange = null;
    access.inputs.forEach((input) => (input.onmidimessage = null));
  };
}

/* ------------------------------------------------------------- offline render */

/** Render through an OfflineAudioContext. `build` schedules everything on the given context and destination. */
export async function renderOffline(seconds: number, build: (ctx: OfflineAudioContext, out: AudioNode) => void, sampleRate = 44100, channels = 2): Promise<Float32Array[]> {
  const len = Math.max(1, Math.ceil(seconds * sampleRate));
  const ctx = new OfflineAudioContext(channels, len, sampleRate);
  const out = ctx.createGain();
  out.connect(ctx.destination);
  build(ctx, out);
  const buf = await ctx.startRendering();
  return Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
}
