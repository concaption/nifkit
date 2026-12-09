// File writers for the audio kit: 16-bit PCM WAV and Standard MIDI Files (type 0 or 1). Pure byte builders, no DOM.

/** Encode channels of float samples (-1..1) as a 16-bit PCM WAV. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  const nch = Math.max(1, channels.length);
  const len = channels[0]?.length ?? 0;
  const bytes = 44 + len * nch * 2;
  const buf = new ArrayBuffer(bytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, bytes - 8, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nch * 2, true);
  v.setUint16(32, nch * 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, len * nch * 2, true);
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

/** Read the PCM back from a WAV written by encodeWav (16-bit only). For tests and round trips. */
export function decodeWav16(bytes: Uint8Array): { channels: Float32Array[]; sampleRate: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nch = v.getUint16(22, true);
  const sampleRate = v.getUint32(24, true);
  const dataLen = v.getUint32(40, true);
  const len = dataLen / (nch * 2);
  const channels = Array.from({ length: nch }, () => new Float32Array(len));
  let o = 44;
  for (let i = 0; i < len; i++)
    for (let c = 0; c < nch; c++) {
      const s = v.getInt16(o, true);
      channels[c][i] = s < 0 ? s / 0x8000 : s / 0x7fff;
      o += 2;
    }
  return { channels, sampleRate };
}

/** Peak-normalise in place to `target` (linear) if louder or much quieter than it. Returns the gain applied. */
export function normalizePeak(channels: Float32Array[], target = 0.89): number {
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  if (peak < 1e-6) return 1;
  const g = target / peak;
  if (g >= 1 && g < 4) return 1; // already in range: leave quiet material alone
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= g;
  return g;
}

/* ---------------------------------------------------------------------- MIDI */

export type MidiNote = {
  /** Start in seconds. */
  time: number;
  /** Length in seconds. */
  duration: number;
  midi: number;
  /** 1-127. */
  velocity: number;
  /** 0-15 (9 = General MIDI drums). */
  channel?: number;
};

export type MidiTrack = { name?: string; notes: MidiNote[]; program?: number; channel?: number; cc?: { time: number; controller: number; value: number }[] };

function vlq(n: number): number[] {
  n = Math.max(0, Math.round(n));
  const out = [n & 0x7f];
  n >>= 7;
  while (n > 0) {
    out.unshift((n & 0x7f) | 0x80);
    n >>= 7;
  }
  return out;
}

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const text = (s: string) => Array.from(new TextEncoder().encode(s));

type Ev = { tick: number; order: number; data: number[] };

/**
 * Standard MIDI File. One track = type 0; several = type 1 with a tempo track first. Times are seconds, converted
 * at `bpm` with `ppq` ticks per quarter note. Note-offs sort before note-ons on the same tick.
 */
export function writeMidi(tracks: MidiTrack[], { bpm = 120, ppq = 480, timeSig = [4, 4] as [number, number] } = {}): Uint8Array<ArrayBuffer> {
  const ticksPerSec = (ppq * bpm) / 60;
  const tempoUs = Math.round(60_000_000 / bpm);
  const meta: number[][] = [
    [0x00, 0xff, 0x51, 0x03, (tempoUs >> 16) & 255, (tempoUs >> 8) & 255, tempoUs & 255],
    [0x00, 0xff, 0x58, 0x04, timeSig[0], Math.log2(timeSig[1]), 24, 8],
  ];
  const chunks: number[][] = [];

  const trackBytes = (tr: MidiTrack | null, withMeta: boolean) => {
    const evs: Ev[] = [];
    if (tr) {
      const ch = (tr.channel ?? 0) & 15;
      if (tr.program != null && ch !== 9) evs.push({ tick: 0, order: 0, data: [0xc0 | ch, tr.program & 127] });
      for (const c of tr.cc ?? []) evs.push({ tick: Math.round(c.time * ticksPerSec), order: 1, data: [0xb0 | ch, c.controller & 127, c.value & 127] });
      for (const n of tr.notes) {
        const nc = (n.channel ?? ch) & 15;
        const on = Math.round(n.time * ticksPerSec);
        const off = Math.max(on + 1, Math.round((n.time + n.duration) * ticksPerSec));
        const key = Math.max(0, Math.min(127, Math.round(n.midi)));
        evs.push({ tick: on, order: 2, data: [0x90 | nc, key, Math.max(1, Math.min(127, Math.round(n.velocity)))] });
        evs.push({ tick: off, order: 0, data: [0x80 | nc, key, 0] });
      }
    }
    evs.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const body: number[] = [];
    if (tr?.name) body.push(0x00, 0xff, 0x03, ...vlq(text(tr.name).length), ...text(tr.name));
    if (withMeta) meta.forEach((m) => body.push(...m));
    let last = 0;
    for (const e of evs) {
      body.push(...vlq(e.tick - last), ...e.data);
      last = e.tick;
    }
    body.push(0x00, 0xff, 0x2f, 0x00);
    return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
  };

  const format = tracks.length <= 1 ? 0 : 1;
  if (format === 0) chunks.push(trackBytes(tracks[0] ?? { notes: [] }, true));
  else {
    chunks.push(trackBytes(null, true));
    for (const t of tracks) chunks.push(trackBytes(t, false));
  }
  const header = [0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(format), ...u16(chunks.length), ...u16(ppq)];
  const all = header.concat(...chunks);
  const out = new Uint8Array(new ArrayBuffer(all.length));
  out.set(all);
  return out;
}

/** Minimal SMF reader (note on/off and tempo), enough to round-trip what writeMidi produces. */
export function readMidiNotes(bytes: Uint8Array): { ppq: number; bpm: number; notes: MidiNote[] } {
  let p = 0;
  const rd = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 8) | bytes[p++];
    return v >>> 0;
  };
  const rvlq = () => {
    let v = 0;
    let b: number;
    do {
      b = bytes[p++];
      v = (v << 7) | (b & 0x7f);
    } while (b & 0x80);
    return v;
  };
  if (rd(4) !== 0x4d546864) throw new Error("not midi");
  rd(4);
  rd(2);
  const ntr = rd(2);
  const ppq = rd(2);
  let tempo = 500000;
  const notes: MidiNote[] = [];
  for (let t = 0; t < ntr; t++) {
    rd(4);
    const len = rd(4);
    const end = p + len;
    let tick = 0;
    let status = 0;
    const open = new Map<string, { tick: number; vel: number }>();
    while (p < end) {
      tick += rvlq();
      let b = bytes[p];
      if (b & 0x80) p++;
      else b = status;
      status = b;
      if (b === 0xff) {
        const type = bytes[p++];
        const l = rvlq();
        if (type === 0x51) tempo = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
        p += l;
      } else if (b === 0xf0 || b === 0xf7) p += rvlq();
      else {
        const hi = b & 0xf0;
        const ch = b & 15;
        const d1 = bytes[p++];
        const d2 = hi === 0xc0 || hi === 0xd0 ? 0 : bytes[p++];
        const key = `${ch}:${d1}`;
        if (hi === 0x90 && d2 > 0) open.set(key, { tick, vel: d2 });
        else if (hi === 0x80 || (hi === 0x90 && d2 === 0)) {
          const o = open.get(key);
          if (o) {
            const spt = tempo / 1e6 / ppq;
            notes.push({ time: o.tick * spt, duration: (tick - o.tick) * spt, midi: d1, velocity: o.vel, channel: ch });
            open.delete(key);
          }
        }
      }
    }
    p = end;
  }
  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  return { ppq, bpm: 60_000_000 / tempo, notes };
}
