// Sample media generated in code, so a first-time visitor can see a tool work without
// picking a file. Nothing is fetched: audio is synthesised, video is a canvas animation
// recorded with MediaRecorder (takes as long as the clip, a few seconds).
import { audioCtx, type Pcm } from "./audio";
import { encodeWav } from "./encode";

/**
 * About 9 s of stereo music: plucked pentatonic notes over a soft pad, a beat, a quiet
 * lead-in and tail and a short pause in the middle (so silence and fade tools have work to do).
 * Peak around 0.6, leaving headroom for volume and normalise tools.
 */
export function samplePcm(rate = 44100): Pcm {
  const dur = 9;
  const n = Math.round(dur * rate);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const add = (t0: number, len: number, f: (t: number) => number, pan: number, g: number) => {
    const a = Math.max(0, Math.round(t0 * rate));
    const b = Math.min(n, a + Math.round(len * rate));
    const gl = g * Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = g * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = a; i < b; i++) {
      const s = f((i - a) / rate);
      L[i] += s * gl;
      R[i] += s * gr;
    }
  };
  const pluck = (m: number) => {
    const f = hz(m);
    return (t: number) => Math.exp(-t * 4.5) * Math.min(1, t * 400) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t));
  };
  const pad = (ms: number[], len: number) => (t: number) => {
    const env = Math.min(1, t / 0.4) * Math.min(1, (len - t) / 0.5);
    let s = 0;
    for (const m of ms) s += Math.sin(2 * Math.PI * hz(m) * t + Math.sin(2 * Math.PI * 0.3 * t));
    return (s / ms.length) * env;
  };
  const kick = (t: number) => Math.exp(-t * 18) * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-t * 30)) * t);
  let seed = 9;
  const noise = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const hat = (t: number) => Math.exp(-t * 60) * noise();
  const beat = 0.5; // 120 BPM
  const melody = [69, 72, 74, 76, 79, 76, 74, 72, 74, 76, 81, 79, 76, 74, 72, 69];
  // Two phrases (0.5 s to 4 s, 5.2 s to 8.4 s) with a pause between them.
  for (const [start, chords] of [
    [
      0.5,
      [
        [57, 60, 64],
        [53, 57, 60],
      ],
    ],
    [
      5.2,
      [
        [55, 59, 62],
        [57, 60, 64],
      ],
    ],
  ] as [number, number[][]][]) {
    chords.forEach((ch, k) => add(start + k * 1.6, 1.75, pad(ch, 1.75), 0, 0.12));
    for (let i = 0; i < 7; i++) {
      add(start + i * beat, 0.5, kick, 0, i % 2 ? 0.25 : 0.4);
      add(start + i * beat + beat / 2, 0.1, hat, 0.4, 0.05);
    }
    for (let i = 0; i < 13; i++) add(start + i * beat * 0.5, 0.9, pluck(melody[(i + (start > 1 ? 3 : 0)) % melody.length]), i % 2 ? 0.5 : -0.5, 0.16);
  }
  // Short fades on the very ends.
  for (let i = 0; i < 400; i++) {
    const g = i / 400;
    L[i] *= g;
    R[i] *= g;
    L[n - 1 - i] *= g;
    R[n - 1 - i] *= g;
  }
  return { ch: [L, R], rate };
}

export function sampleAudio(): File {
  return new File([encodeWav(samplePcm(), 16)], "sample-music.wav", {
    type: "audio/wav",
    lastModified: Date.now(),
  });
}

function pickVideoType() {
  const types = ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
  return types.find((x) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(x)) ?? "";
}

/**
 * A 4 s, 640x360 clip with moving shapes, a running clock and a tone, recorded from a canvas.
 * Rejects where MediaRecorder or canvas capture is missing.
 */
export async function sampleVideo(seconds = 4): Promise<File> {
  const type = pickVideoType();
  const cv = document.createElement("canvas");
  cv.width = 640;
  cv.height = 360;
  const g = cv.getContext("2d")!;
  if (typeof MediaRecorder === "undefined" || !cv.captureStream) throw new Error("unsupported");
  const stream = cv.captureStream(30);
  // Soundtrack: a soft arpeggio, so audio tools and "mute" have something to work on.
  const ctx = audioCtx();
  await ctx.resume().catch(() => {});
  const dest = ctx.createMediaStreamDestination();
  const t0 = ctx.currentTime + 0.05;
  const notes = [57, 64, 69, 72, 76, 72, 69, 64];
  for (let i = 0; i < seconds * 4; i++) {
    const o = ctx.createOscillator();
    const env = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = 440 * Math.pow(2, (notes[i % notes.length] - 69) / 12);
    const at = t0 + i * 0.25;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.25, at + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    o.connect(env).connect(dest);
    o.start(at);
    o.stop(at + 0.25);
  }
  for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));
  const start = performance.now();
  const draw = () => {
    const t = (performance.now() - start) / 1000;
    const bg = g.createLinearGradient(0, 0, 640, 360);
    bg.addColorStop(0, `hsl(${(210 + t * 20) % 360} 60% 22%)`);
    bg.addColorStop(1, `hsl(${(280 + t * 20) % 360} 55% 38%)`);
    g.fillStyle = bg;
    g.fillRect(0, 0, 640, 360);
    for (let i = 0; i < 6; i++) {
      const a = t * (0.8 + i * 0.15) + i;
      g.fillStyle = `hsla(${(i * 55 + t * 40) % 360} 85% 60% / 0.85)`;
      g.beginPath();
      g.arc(320 + Math.cos(a) * (90 + i * 22), 180 + Math.sin(a * 1.3) * (60 + i * 10), 18 + i * 4, 0, Math.PI * 2);
      g.fill();
    }
    // A bar sweeping left to right so trims and frames are easy to tell apart.
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillRect(20, 330, ((t % seconds) / seconds) * 600, 8);
    g.font = "bold 44px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillStyle = "#fff";
    g.fillText(`${t.toFixed(1)} s`, 320, 70);
  };
  draw();
  rec.start(250);
  await new Promise<void>((res) => {
    const id = setInterval(() => {
      draw();
      if (performance.now() - start >= seconds * 1000) {
        clearInterval(id);
        res();
      }
    }, 1000 / 30);
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
  const mime = (rec.mimeType || type || "video/webm").split(";")[0];
  return new File(chunks, `sample-clip.${mime.includes("mp4") ? "mp4" : "webm"}`, { type: mime, lastModified: Date.now() });
}

/** The sample split into two clips, for tools that take several files. */
export function sampleAudioParts(): File[] {
  const p = samplePcm();
  const cut = (a: number, b: number): Pcm => ({ ch: p.ch.map((c) => c.slice(Math.round(a * p.rate), Math.round(b * p.rate))), rate: p.rate });
  return [cut(0.3, 4.4), cut(4.9, 8.8)].map((x, i) => new File([encodeWav(x, 16)], `sample-part-${i + 1}.wav`, { type: "audio/wav", lastModified: Date.now() }));
}

/** Six 480x320 PNG frames of a bouncing ball over a sunset, for tools that take a set of images. */
export async function sampleFrames(n = 6): Promise<File[]> {
  const out: File[] = [];
  for (let i = 0; i < n; i++) {
    const cv = document.createElement("canvas");
    cv.width = 480;
    cv.height = 320;
    const g = cv.getContext("2d")!;
    const sky = g.createLinearGradient(0, 0, 0, 320);
    sky.addColorStop(0, `hsl(${220 + i * 8} 55% 35%)`);
    sky.addColorStop(1, `hsl(${25 + i * 4} 85% 65%)`);
    g.fillStyle = sky;
    g.fillRect(0, 0, 480, 320);
    g.fillStyle = "#1f2d3a";
    g.fillRect(0, 260, 480, 60);
    const p = i / (n - 1);
    const x = 60 + p * 360;
    const y = 250 - Math.abs(Math.sin(p * Math.PI * 2)) * 170;
    g.fillStyle = "rgba(0,0,0,.25)";
    g.beginPath();
    g.ellipse(x, 262, 26, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffd166";
    g.beginPath();
    g.arc(x, y - 10, 24, 0, Math.PI * 2);
    g.fill();
    g.font = "bold 28px system-ui, sans-serif";
    g.fillStyle = "#fff";
    g.fillText(String(i + 1), 20, 40);
    const blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/png"));
    out.push(new File([blob], `frame-${i + 1}.png`, { type: "image/png", lastModified: Date.now() }));
  }
  return out;
}
