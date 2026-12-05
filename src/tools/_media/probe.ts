// Read container details straight from the file bytes (no decoding): MP4/MOV/M4A boxes,
// WAV and FLAC headers, MP3 frame headers and ID3v2 tags. Returns label/value rows.

export type Row = [string, string];
export type TrackInfo = {
  kind: "video" | "audio" | "other";
  codec: string;
  rows: Row[];
};
export type Probe = { container: string; rows: Row[]; tracks: TrackInfo[]; tags: Row[] };

const fourcc = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const kbps = (bits: number) => `${Math.round(bits / 1000)} kbps`;

async function bytes(f: Blob, a: number, b: number) {
  return new DataView(await f.slice(a, b).arrayBuffer());
}

export async function probe(file: File): Promise<Probe | null> {
  const head = await bytes(file, 0, 64);
  if (head.byteLength < 12) return null;
  const tag4 = fourcc(head, 0);
  if (fourcc(head, 4) === "ftyp" || ["moov", "mdat", "free", "wide"].includes(fourcc(head, 4))) return mp4(file);
  if (tag4 === "RIFF" && fourcc(head, 8) === "WAVE") return wav(file);
  if (tag4 === "fLaC") return flac(file);
  if (tag4.startsWith("ID3") || (head.getUint8(0) === 0xff && (head.getUint8(1) & 0xe0) === 0xe0)) return mp3(file);
  if (tag4 === "OggS") return { container: "Ogg", rows: [], tracks: [], tags: [] };
  if (head.getUint32(0) === 0x1a45dfa3) return { container: /\.webm$/i.test(file.name) ? "WebM (Matroska)" : "Matroska", rows: [], tracks: [], tags: [] };
  return null;
}

/* ---------- MP4 / MOV ---------- */

type Box = { type: string; start: number; size: number; hdr: number };

function boxes(v: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = v.getUint32(o);
    const type = fourcc(v, o + 4);
    let hdr = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(o + 8));
      hdr = 16;
    } else if (size === 0) size = end - o;
    if (size < hdr) break;
    out.push({ type, start: o, size, hdr });
    o += size;
  }
  return out;
}
const child = (v: DataView, b: Box, type: string, skip = 0) => boxes(v, b.start + b.hdr + skip, b.start + b.size).find((x) => x.type === type);

async function mp4(file: File): Promise<Probe> {
  // Walk top-level boxes with small reads to find moov (it may be at the end).
  let o = 0;
  let moov: DataView | null = null;
  let brand = "";
  while (o < file.size) {
    const h = await bytes(file, o, o + 16);
    if (h.byteLength < 8) break;
    let size = h.getUint32(0);
    const type = fourcc(h, 4);
    if (size === 1) size = Number(h.getBigUint64(8));
    else if (size === 0) size = file.size - o;
    if (size < 8) break;
    if (type === "ftyp") brand = fourcc(await bytes(file, o + 8, o + 12), 0);
    if (type === "moov") {
      if (size > 200 * 1024 * 1024) break;
      moov = await bytes(file, o, o + size);
      break;
    }
    o += size;
  }
  const qt = brand === "qt  ";
  const res: Probe = { container: qt ? "QuickTime (MOV)" : brand === "M4A " ? "MPEG-4 audio (M4A)" : "MPEG-4", rows: [], tracks: [], tags: [] };
  if (brand) res.rows.push(["Brand", brand.trim()]);
  if (!moov) return res;
  const v = moov;
  const root: Box = { type: "moov", start: 0, size: v.byteLength, hdr: 8 };
  const mvhd = child(v, root, "mvhd");
  if (mvhd) {
    const p = mvhd.start + mvhd.hdr;
    const ver = v.getUint8(p);
    const created = ver ? Number(v.getBigUint64(p + 4)) : v.getUint32(p + 4);
    const ts = ver ? v.getUint32(p + 20) : v.getUint32(p + 12);
    const dur = ver ? Number(v.getBigUint64(p + 24)) : v.getUint32(p + 16);
    if (ts) res.rows.push(["Duration", `${(dur / ts).toFixed(3)} s`]);
    if (created > 0) {
      const d = new Date((created - 2082844800) * 1000);
      if (d.getFullYear() > 1971 && d.getFullYear() < 2200) res.rows.push(["Created", d.toISOString().replace("T", " ").slice(0, 19) + " UTC"]);
    }
  }
  for (const trak of boxes(v, root.start + root.hdr, root.size).filter((b) => b.type === "trak")) {
    const t = track(v, trak);
    if (t) res.tracks.push(t);
  }
  const udta = child(v, root, "udta");
  const meta = udta && child(v, udta, "meta", 4);
  const ilst = meta && child(v, meta, "ilst");
  if (ilst) {
    const names: Record<string, string> = { "©nam": "Title", "©ART": "Artist", "©alb": "Album", "©day": "Year", "©too": "Encoder", "©cmt": "Comment", "©gen": "Genre" };
    for (const it of boxes(v, ilst.start + ilst.hdr, ilst.start + ilst.size)) {
      const data = child(v, it, "data");
      if (!data || !names[it.type]) continue;
      const s = new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + data.start + 16, data.size - 16));
      res.tags.push([names[it.type], s]);
    }
  }
  return res;
}

function track(v: DataView, trak: Box): TrackInfo | null {
  const tkhd = child(v, trak, "tkhd");
  const mdia = child(v, trak, "mdia");
  if (!mdia) return null;
  const mdhd = child(v, mdia, "mdhd");
  const hdlr = child(v, mdia, "hdlr");
  const handler = hdlr ? fourcc(v, hdlr.start + hdlr.hdr + 8) : "";
  const kind = handler === "vide" ? "video" : handler === "soun" ? "audio" : "other";
  const rows: Row[] = [];
  let timescale = 0;
  let duration = 0;
  if (mdhd) {
    const p = mdhd.start + mdhd.hdr;
    const ver = v.getUint8(p);
    timescale = ver ? v.getUint32(p + 20) : v.getUint32(p + 12);
    duration = ver ? Number(v.getBigUint64(p + 24)) : v.getUint32(p + 16);
    const lang = v.getUint16(p + (ver ? 32 : 20));
    const code = String.fromCharCode(((lang >> 10) & 31) + 96, ((lang >> 5) & 31) + 96, (lang & 31) + 96);
    if (/^[a-z]{3}$/.test(code) && code !== "und") rows.push(["Language", code]);
  }
  const secs = timescale ? duration / timescale : 0;
  if (secs) rows.push(["Duration", `${secs.toFixed(3)} s`]);
  const stbl = (() => {
    const minf = child(v, mdia, "minf");
    return minf && child(v, minf, "stbl");
  })();
  let codec = handler || "?";
  if (stbl) {
    const stsd = child(v, stbl, "stsd");
    if (stsd) {
      const entry = boxes(v, stsd.start + stsd.hdr + 8, stsd.start + stsd.size)[0];
      if (entry) {
        codec = entry.type;
        const e = entry.start + 8;
        if (kind === "video") {
          rows.push(["Coded size", `${v.getUint16(e + 24)}×${v.getUint16(e + 26)}`]);
          const sub = boxes(v, e + 78, entry.start + entry.size);
          const avcC = sub.find((b) => b.type === "avcC");
          if (avcC) {
            const p = avcC.start + avcC.hdr;
            const prof = v.getUint8(p + 1);
            const level = v.getUint8(p + 3);
            const names: Record<number, string> = { 66: "Baseline", 77: "Main", 88: "Extended", 100: "High", 110: "High 10", 122: "High 4:2:2", 244: "High 4:4:4" };
            codec = `avc1.${[prof, v.getUint8(p + 2), level].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
            rows.push(["Profile", `H.264 ${names[prof] ?? prof} @ L${(level / 10).toFixed(1)}`]);
          }
          if (sub.some((b) => b.type === "hvcC")) rows.push(["Profile", "H.265 / HEVC"]);
          if (sub.some((b) => b.type === "av1C")) rows.push(["Profile", "AV1"]);
          if (sub.some((b) => b.type === "vpcC")) rows.push(["Profile", "VP9"]);
        } else if (kind === "audio") {
          rows.push(["Channels", String(v.getUint16(e + 16))]);
          rows.push(["Sample size", `${v.getUint16(e + 18)}-bit`]);
          rows.push(["Sample rate", `${v.getUint32(e + 24) >>> 16} Hz`]);
          const esds = boxes(v, e + 28, entry.start + entry.size).find((b) => b.type === "esds");
          if (esds) {
            // DecoderConfigDescriptor: objectTypeIndication 0x40 = AAC.
            const raw = new Uint8Array(v.buffer, v.byteOffset + esds.start, esds.size);
            const i = raw.indexOf(0x04, 12);
            if (i > 0) {
              let j = i + 1;
              while (raw[j] & 0x80) j++;
              const ot = raw[j + 1];
              if (ot === 0x40) rows.push(["Profile", "AAC"]);
              else if (ot === 0x6b || ot === 0x69) rows.push(["Profile", "MP3"]);
            }
          }
        }
      }
    }
    const stts = child(v, stbl, "stts");
    let samples = 0;
    if (stts) {
      const n = v.getUint32(stts.start + stts.hdr + 4);
      for (let i = 0; i < n; i++) samples += v.getUint32(stts.start + stts.hdr + 8 + i * 8);
    }
    const stsz = child(v, stbl, "stsz");
    let bytesTotal = 0;
    if (stsz) {
      const p = stsz.start + stsz.hdr;
      const fixed = v.getUint32(p + 4);
      const count = v.getUint32(p + 8);
      if (fixed) bytesTotal = fixed * count;
      else for (let i = 0; i < count && p + 12 + i * 4 + 4 <= v.byteLength; i++) bytesTotal += v.getUint32(p + 12 + i * 4);
    }
    if (kind === "video" && samples) {
      rows.push(["Frames", String(samples)]);
      if (secs) rows.push(["Frame rate", `${(samples / secs).toFixed(3).replace(/\.?0+$/, "")} fps`]);
    }
    if (bytesTotal && secs) rows.push(["Bitrate", kbps((bytesTotal * 8) / secs)]);
  }
  if (tkhd && kind === "video") {
    const p = tkhd.start + tkhd.hdr;
    const ver = v.getUint8(p);
    const m = p + (ver ? 52 : 40);
    const a = v.getInt32(m) / 65536;
    const b = v.getInt32(m + 4) / 65536;
    const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
    const w = v.getUint32(p + (ver ? 88 : 76)) / 65536;
    const h = v.getUint32(p + (ver ? 92 : 80)) / 65536;
    if (w && h) rows.push(["Display size", `${Math.round(w)}×${Math.round(h)}`]);
    if (deg) rows.push(["Rotation", `${(deg + 360) % 360}°`]);
  }
  return { kind, codec, rows };
}

/* ---------- WAV / FLAC / MP3 ---------- */

async function wav(file: File): Promise<Probe> {
  const v = await bytes(file, 0, Math.min(file.size, 1 << 16));
  const res: Probe = { container: "WAV (RIFF)", rows: [], tracks: [], tags: [] };
  for (let o = 12; o + 8 <= v.byteLength; ) {
    const id = fourcc(v, o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      const fmt = v.getUint16(o + 8, true);
      const names: Record<number, string> = { 1: "PCM", 3: "IEEE float", 6: "A-law", 7: "µ-law", 0x11: "IMA ADPCM", 0x55: "MP3", 0xfffe: "Extensible" };
      res.tracks.push({
        kind: "audio",
        codec: names[fmt] ?? `0x${fmt.toString(16)}`,
        rows: [
          ["Channels", String(v.getUint16(o + 10, true))],
          ["Sample rate", `${v.getUint32(o + 12, true)} Hz`],
          ["Bit depth", `${v.getUint16(o + 22, true)}-bit`],
          ["Bitrate", kbps(v.getUint32(o + 16, true) * 8)],
        ],
      });
    }
    if (id === "data") break;
    o += 8 + size + (size & 1);
  }
  return res;
}

async function flac(file: File): Promise<Probe> {
  const v = await bytes(file, 0, Math.min(file.size, 1 << 17));
  const res: Probe = { container: "FLAC", rows: [], tracks: [], tags: [] };
  let o = 4;
  while (o + 4 <= v.byteLength) {
    const h = v.getUint8(o);
    const type = h & 0x7f;
    const len = (v.getUint8(o + 1) << 16) | (v.getUint8(o + 2) << 8) | v.getUint8(o + 3);
    const p = o + 4;
    if (type === 0 && p + 18 <= v.byteLength) {
      const rate = (v.getUint8(p + 10) << 12) | (v.getUint8(p + 11) << 4) | (v.getUint8(p + 12) >> 4);
      const ch = ((v.getUint8(p + 12) >> 1) & 7) + 1;
      const bits = (((v.getUint8(p + 12) & 1) << 4) | (v.getUint8(p + 13) >> 4)) + 1;
      res.tracks.push({ kind: "audio", codec: "FLAC", rows: [["Channels", String(ch)], ["Sample rate", `${rate} Hz`], ["Bit depth", `${bits}-bit`]] });
    }
    if (type === 4 && p + len <= v.byteLength) {
      // Vorbis comments (little-endian lengths).
      let q = p;
      const vl = v.getUint32(q, true);
      q += 4 + vl;
      const n = v.getUint32(q, true);
      q += 4;
      for (let i = 0; i < n && q + 4 <= p + len; i++) {
        const l = v.getUint32(q, true);
        const s = new TextDecoder().decode(new Uint8Array(v.buffer, q + 4, l));
        q += 4 + l;
        const k = s.indexOf("=");
        if (k > 0) res.tags.push([s.slice(0, k).toLowerCase().replace(/^./, (x) => x.toUpperCase()), s.slice(k + 1)]);
      }
    }
    if (h & 0x80) break;
    o = p + len;
  }
  return res;
}

const ID3_NAMES: Record<string, string> = { TIT2: "Title", TPE1: "Artist", TALB: "Album", TYER: "Year", TDRC: "Year", TCON: "Genre", TRCK: "Track", TPE2: "Album artist", TCOM: "Composer", TSSE: "Encoder", TBPM: "BPM", TKEY: "Key" };

async function mp3(file: File): Promise<Probe> {
  const res: Probe = { container: "MP3", rows: [], tracks: [], tags: [] };
  let v = await bytes(file, 0, 10);
  let audioStart = 0;
  if (fourcc(v, 0).startsWith("ID3")) {
    const ver = v.getUint8(3);
    const size = ((v.getUint8(6) & 0x7f) << 21) | ((v.getUint8(7) & 0x7f) << 14) | ((v.getUint8(8) & 0x7f) << 7) | (v.getUint8(9) & 0x7f);
    audioStart = 10 + size;
    res.rows.push(["ID3", `v2.${ver}`]);
    const tag = await bytes(file, 10, Math.min(audioStart, 10 + 512 * 1024));
    for (let o = 0; o + 10 <= tag.byteLength; ) {
      const id = fourcc(tag, o);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const len = ver === 4 ? ((tag.getUint8(o + 4) & 0x7f) << 21) | ((tag.getUint8(o + 5) & 0x7f) << 14) | ((tag.getUint8(o + 6) & 0x7f) << 7) | (tag.getUint8(o + 7) & 0x7f) : tag.getUint32(o + 4);
      if (ID3_NAMES[id] && len > 1 && o + 10 + len <= tag.byteLength) {
        const enc = tag.getUint8(o + 10);
        const raw = new Uint8Array(tag.buffer, o + 11, len - 1);
        const s = new TextDecoder(enc === 1 ? "utf-16" : enc === 2 ? "utf-16be" : enc === 3 ? "utf-8" : "latin1").decode(raw).replace(/\0+$/g, "").replace(/\0/g, " / ");
        if (s) res.tags.push([ID3_NAMES[id], s]);
      }
      o += 10 + len;
    }
  }
  v = await bytes(file, audioStart, audioStart + 4096);
  for (let o = 0; o + 4 <= v.byteLength; o++) {
    const h = v.getUint32(o);
    if ((h & 0xffe00000) >>> 0 !== 0xffe00000) continue;
    const verBits = (h >> 19) & 3;
    const layer = (h >> 17) & 3;
    const bi = (h >> 12) & 15;
    const si = (h >> 10) & 3;
    if (verBits === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) continue;
    const mpeg1 = verBits === 3;
    const rates = mpeg1 ? [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const sr = [[11025, 12000, 8000], [0, 0, 0], [22050, 24000, 16000], [44100, 48000, 32000]][verBits][si];
    const mode = ["Stereo", "Joint stereo", "Dual channel", "Mono"][(h >> 6) & 3];
    // Xing/Info header means VBR (Xing) or CBR from LAME (Info).
    const text = new TextDecoder("latin1").decode(new Uint8Array(v.buffer, o, Math.min(200, v.byteLength - o)));
    const vbr = text.includes("Xing") || text.includes("VBRI");
    res.tracks.push({
      kind: "audio",
      codec: `MPEG-${mpeg1 ? "1" : verBits === 2 ? "2" : "2.5"} Layer III`,
      rows: [
        ["Bitrate", vbr ? "VBR" : `${rates[bi - 1]} kbps`],
        ["Sample rate", `${sr} Hz`],
        ["Channel mode", mode],
      ],
    });
    break;
  }
  return res;
}
