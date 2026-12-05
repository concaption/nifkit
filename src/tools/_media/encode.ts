// Turn PCM into a downloadable file. WAV is written here; compressed formats go through ffmpeg.wasm.
import { frames, type Pcm } from "./audio";
import { runFfmpeg, type Status } from "./ffmpeg";

export type WavBits = 16 | 24 | 32;

export function encodeWav(p: Pcm, bits: WavBits = 16): Blob {
  const nc = p.ch.length;
  const n = frames(p);
  const bps = bits / 8;
  const dataLen = n * nc * bps;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + dataLen, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, bits === 32 ? 3 : 1, true); // 3 = IEEE float
  v.setUint16(22, nc, true);
  v.setUint32(24, p.rate, true);
  v.setUint32(28, p.rate * nc * bps, true);
  v.setUint16(32, nc * bps, true);
  v.setUint16(34, bits, true);
  str(36, "data");
  v.setUint32(40, dataLen, true);
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < nc; c++) {
      let s = p.ch[c][i];
      if (bits === 32) {
        v.setFloat32(o, s, true);
        o += 4;
        continue;
      }
      s = s > 1 ? 1 : s < -1 ? -1 : s;
      if (bits === 16) {
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      } else {
        const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        v.setUint8(o, x & 0xff);
        v.setUint8(o + 1, (x >> 8) & 0xff);
        v.setUint8(o + 2, (x >> 16) & 0xff);
        o += 3;
      }
    }
  return new Blob([buf], { type: "audio/wav" });
}

export type OutFormat = "wav16" | "wav24" | "wav32" | "mp3-128" | "mp3-192" | "mp3-320" | "m4a" | "ogg" | "flac";

export const OUT_FORMATS: { value: OutFormat; label: string }[] = [
  { value: "wav16", label: "WAV 16-bit" },
  { value: "wav24", label: "WAV 24-bit" },
  { value: "wav32", label: "WAV 32-bit float" },
  { value: "mp3-320", label: "MP3 320 kbps" },
  { value: "mp3-192", label: "MP3 192 kbps" },
  { value: "mp3-128", label: "MP3 128 kbps" },
  { value: "m4a", label: "M4A (AAC 192 kbps)" },
  { value: "ogg", label: "Ogg (Opus 128 kbps)" },
  { value: "flac", label: "FLAC" },
];

export const needsConverter = (f: OutFormat) => !f.startsWith("wav");

export function extOf(f: OutFormat) {
  return f.startsWith("wav") ? "wav" : f.startsWith("mp3") ? "mp3" : f;
}

export async function encodeAudio(p: Pcm, f: OutFormat, onStatus?: (s: Status) => void, onProgress?: (x: number) => void): Promise<Blob> {
  if (f === "wav16") return encodeWav(p, 16);
  if (f === "wav24") return encodeWav(p, 24);
  if (f === "wav32") return encodeWav(p, 32);
  const wav = encodeWav(p, f === "flac" ? 24 : 16);
  let args: string[];
  let mime: string;
  if (f.startsWith("mp3")) {
    args = ["-c:a", "libmp3lame", "-b:a", `${f.slice(4)}k`];
    mime = "audio/mpeg";
  } else if (f === "m4a") {
    args = ["-c:a", "aac", "-b:a", "192k"];
    mime = "audio/mp4";
  } else if (f === "ogg") {
    // Opus only takes 48 kHz and friends; let ffmpeg resample.
    args = ["-c:a", "libopus", "-b:a", "128k", "-ar", "48000"];
    mime = "audio/ogg";
  } else {
    args = ["-c:a", "flac", "-sample_fmt", "s32"];
    mime = "audio/flac";
  }
  const out = `out.${extOf(f)}`;
  return runFfmpeg({ inputs: [{ name: "in.wav", data: wav }], args: ["-i", "@in/in.wav", "-vn", ...args], output: out, mime, duration: frames(p) / p.rate, onStatus, onProgress });
}

/** Fallback decoder: let ffmpeg turn anything into WAV, then decode it. */
export async function convertToWav(file: Blob, name: string, onStatus?: (s: Status) => void): Promise<Blob> {
  const ext = (/\.[a-z0-9]+$/i.exec(name)?.[0] ?? "").toLowerCase();
  return runFfmpeg({ inputs: [{ name: "src" + ext, data: file }], args: ["-i", "@in/src" + ext, "-vn", "-c:a", "pcm_f32le"], output: "decoded.wav", mime: "audio/wav", onStatus });
}
