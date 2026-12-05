// ID3 tags for MP3, in-house. Reads ID3v2.2 / 2.3 / 2.4 (unsynchronisation, extended headers, per-frame data length
// indicators) and ID3v1/1.1; writes ID3v2.3 (widest player support) or 2.4, keeping frames it does not edit.

export type Picture = { mime: string; type: number; desc: string; data: Uint8Array };
export type Tags = {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  year: string;
  track: string;
  disc: string;
  genre: string;
  composer: string;
  bpm: string;
  publisher: string;
  copyright: string;
  comment: string;
  lyrics: string;
  pictures: Picture[];
};
export const EMPTY: Tags = { title: "", artist: "", album: "", albumArtist: "", year: "", track: "", disc: "", genre: "", composer: "", bpm: "", publisher: "", copyright: "", comment: "", lyrics: "", pictures: [] };

type Frame = { id: string; data: Uint8Array };
export type Parsed = { version: number; tags: Tags; other: Frame[]; audio: Uint8Array; hadV1: boolean; hadV2: boolean };

export const GENRES = [
  "Blues", "Classic Rock", "Country", "Dance", "Disco", "Funk", "Grunge", "Hip-Hop", "Jazz", "Metal", "New Age", "Oldies", "Other", "Pop", "R&B", "Rap", "Reggae", "Rock", "Techno", "Industrial",
  "Alternative", "Ska", "Death Metal", "Pranks", "Soundtrack", "Euro-Techno", "Ambient", "Trip-Hop", "Vocal", "Jazz+Funk", "Fusion", "Trance", "Classical", "Instrumental", "Acid", "House", "Game", "Sound Clip", "Gospel", "Noise",
  "Alternative Rock", "Bass", "Soul", "Punk", "Space", "Meditative", "Instrumental Pop", "Instrumental Rock", "Ethnic", "Gothic", "Darkwave", "Techno-Industrial", "Electronic", "Pop-Folk", "Eurodance", "Dream", "Southern Rock", "Comedy", "Cult", "Gangsta",
  "Top 40", "Christian Rap", "Pop/Funk", "Jungle", "Native American", "Cabaret", "New Wave", "Psychedelic", "Rave", "Showtunes", "Trailer", "Lo-Fi", "Tribal", "Acid Punk", "Acid Jazz", "Polka", "Retro", "Musical", "Rock & Roll", "Hard Rock",
  "Folk", "Folk-Rock", "National Folk", "Swing", "Fast Fusion", "Bebop", "Latin", "Revival", "Celtic", "Bluegrass", "Avantgarde", "Gothic Rock", "Progressive Rock", "Psychedelic Rock", "Symphonic Rock", "Slow Rock", "Big Band", "Chorus", "Easy Listening", "Acoustic",
  "Humour", "Speech", "Chanson", "Opera", "Chamber Music", "Sonata", "Symphony", "Booty Bass", "Primus", "Porn Groove", "Satire", "Slow Jam", "Club", "Tango", "Samba", "Folklore", "Ballad", "Power Ballad", "Rhythmic Soul", "Freestyle",
  "Duet", "Punk Rock", "Drum Solo", "A Cappella", "Euro-House", "Dance Hall", "Goa", "Drum & Bass", "Club-House", "Hardcore", "Terror", "Indie", "BritPop", "Afro-Punk", "Polsk Punk", "Beat", "Christian Gangsta Rap", "Heavy Metal", "Black Metal", "Crossover",
  "Contemporary Christian", "Christian Rock", "Merengue", "Salsa", "Thrash Metal", "Anime", "JPop", "Synthpop",
];

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

const syncsafe = (b: Uint8Array, o: number) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
const be32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

/** Remove unsynchronisation: every FF 00 becomes FF. */
function deunsync(b: Uint8Array) {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, j);
}

function decodeUtf16(b: Uint8Array, be: boolean) {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(be ? (b[i] << 8) | b[i + 1] : b[i] | (b[i + 1] << 8));
  return s;
}

/** Decode text in ID3 encoding `enc` (0 latin1, 1 UTF-16 BOM, 2 UTF-16BE, 3 UTF-8). */
function decodeText(enc: number, b: Uint8Array) {
  if (enc === 0) return latin1.decode(b);
  if (enc === 3) return utf8.decode(b);
  if (enc === 2) return decodeUtf16(b, true);
  if (b[0] === 0xfe && b[1] === 0xff) return decodeUtf16(b.subarray(2), true);
  if (b[0] === 0xff && b[1] === 0xfe) return decodeUtf16(b.subarray(2), false);
  return decodeUtf16(b, false);
}

/** Index of the terminator for encoding `enc` starting at `o` (1 or 2 zero bytes, aligned for UTF-16). */
function termAt(b: Uint8Array, o: number, enc: number) {
  if (enc === 1 || enc === 2) {
    for (let i = o; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i;
    return b.length;
  }
  const i = b.indexOf(0, o);
  return i < 0 ? b.length : i;
}
const termLen = (enc: number) => (enc === 1 || enc === 2 ? 2 : 1);

function textFrame(d: Uint8Array) {
  if (!d.length) return "";
  // v2.4 allows several values separated by NUL; show them joined.
  return decodeText(d[0], d.subarray(1))
    .split("\u0000")
    .filter(Boolean)
    .join(" / ");
}

/** COMM / USLT: enc, lang[3], description, text. */
function langFrame(d: Uint8Array) {
  const enc = d[0];
  const e = termAt(d, 4, enc);
  return { desc: decodeText(enc, d.subarray(4, e)), text: decodeText(enc, d.subarray(e + termLen(enc))).replace(/\u0000+$/, "") };
}

function apic(d: Uint8Array, v22: boolean): Picture {
  const enc = d[0];
  let o = 1;
  let mime: string;
  if (v22) {
    const f = latin1.decode(d.subarray(1, 4)).toUpperCase();
    mime = f === "PNG" ? "image/png" : "image/jpeg";
    o = 4;
  } else {
    const e = d.indexOf(0, 1);
    mime = latin1.decode(d.subarray(1, e)) || "image/jpeg";
    o = e + 1;
  }
  const type = d[o++];
  const e = termAt(d, o, enc);
  const desc = decodeText(enc, d.subarray(o, e));
  if (!/^image\//.test(mime)) mime = mime.toLowerCase() === "png" ? "image/png" : "image/jpeg";
  return { mime, type, desc, data: d.slice(e + termLen(enc)) };
}

const V22: Record<string, string> = { TT2: "TIT2", TP1: "TPE1", TP2: "TPE2", TAL: "TALB", TYE: "TYER", TRK: "TRCK", TPA: "TPOS", TCO: "TCON", COM: "COMM", ULT: "USLT", PIC: "APIC", TCM: "TCOM", TBP: "TBPM", TPB: "TPUB", TCR: "TCOP" };
const TEXT_KEYS: Record<string, keyof Tags> = { TIT2: "title", TPE1: "artist", TALB: "album", TPE2: "albumArtist", TRCK: "track", TPOS: "disc", TCON: "genre", TCOM: "composer", TBPM: "bpm", TPUB: "publisher", TCOP: "copyright" };
const OWNED = new Set([...Object.keys(TEXT_KEYS), "TYER", "TDRC", "TDAT", "TIME", "TRDA", "COMM", "USLT", "APIC"]);

/** "(17)" or "17" or "(17)Rock" -> genre name. */
function genreName(s: string) {
  const m = /^\((\d+)\)(.*)$/.exec(s) ?? /^(\d+)$/.exec(s);
  if (!m) return s;
  return m[2]?.trim() || GENRES[+m[1]] || s;
}

function readFrames(body: Uint8Array, ver: number): Frame[] {
  const frames: Frame[] = [];
  const idLen = ver === 2 ? 3 : 4;
  const hdr = ver === 2 ? 6 : 10;
  let o = 0;
  const validId = (at: number) => at + idLen <= body.length && /^[A-Z0-9]+$/.test(latin1.decode(body.subarray(at, at + idLen)));
  while (o + hdr <= body.length) {
    if (body[o] === 0) break; // padding
    const id = latin1.decode(body.subarray(o, o + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let size: number;
    if (ver === 2) size = (body[o + 3] << 16) | (body[o + 4] << 8) | body[o + 5];
    else if (ver === 3) size = be32(body, o + 4);
    else {
      size = syncsafe(body, o + 4);
      // Some old writers used plain sizes in 2.4: prefer whichever lands on another frame or the padding.
      const plain = be32(body, o + 4);
      if (plain !== size) {
        const nextSafe = o + hdr + size,
          nextPlain = o + hdr + plain;
        const ok = (n: number) => n === body.length || body[n] === 0 || validId(n);
        if (!ok(nextSafe) && nextPlain <= body.length && ok(nextPlain)) size = plain;
      }
    }
    const flags = ver === 2 ? 0 : (body[o + 8] << 8) | body[o + 9];
    let data = body.subarray(o + hdr, Math.min(body.length, o + hdr + size));
    o += hdr + size;
    if (ver === 3 && flags & 0xc0) continue; // compressed or encrypted: cannot rewrite safely, drop
    if (ver === 4) {
      if (flags & 0x0c) continue;
      if (flags & 0x40) data = data.subarray(1); // group id
      if (flags & 0x01) data = data.subarray(4); // data length indicator
      if (flags & 0x02) data = deunsync(data);
    }
    frames.push({ id: ver === 2 ? (V22[id] ?? id) : id, data });
  }
  return frames;
}

function readV1(b: Uint8Array): Partial<Tags> | null {
  if (b.length < 128) return null;
  const t = b.subarray(b.length - 128);
  if (t[0] !== 0x54 || t[1] !== 0x41 || t[2] !== 0x47) return null;
  const str = (a: number, n: number) => latin1.decode(t.subarray(a, a + n)).replace(/\u0000.*$/, "").trim();
  const v11 = t[125] === 0 && t[126] !== 0;
  return {
    title: str(3, 30),
    artist: str(33, 30),
    album: str(63, 30),
    year: str(93, 4),
    comment: str(97, v11 ? 28 : 30),
    track: v11 ? String(t[126]) : "",
    genre: t[127] < GENRES.length ? GENRES[t[127]] : "",
  };
}

export function parse(buf: Uint8Array): Parsed {
  const tags: Tags = { ...EMPTY, pictures: [] };
  const other: Frame[] = [];
  let start = 0;
  let version = 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33 && buf.length > 10) {
    version = buf[3];
    const flags = buf[5];
    const size = syncsafe(buf, 6);
    start = 10 + size + (version === 4 && flags & 0x10 ? 10 : 0);
    let body = buf.subarray(10, Math.min(buf.length, 10 + size));
    if (flags & 0x80 && version < 4) body = deunsync(body);
    if (flags & 0x40 && version >= 3) {
      const ext = version === 3 ? be32(body, 0) + 4 : syncsafe(body, 0);
      body = body.subarray(ext);
    }
    if (version >= 2 && version <= 4) {
      let year = "";
      for (const f of readFrames(body, version)) {
        const key = TEXT_KEYS[f.id];
        if (key) (tags[key] as string) ||= textFrame(f.data);
        else if (f.id === "TDRC" || f.id === "TYER") year ||= textFrame(f.data);
        else if (f.id === "COMM") {
          const c = langFrame(f.data);
          // iTunes keeps technical blobs (iTunNORM, iTunSMPB) in described comments: carry those over untouched.
          if (!tags.comment && !/^iTun/.test(c.desc)) tags.comment = c.text;
          else other.push(f);
        } else if (f.id === "USLT") tags.lyrics ||= langFrame(f.data).text;
        else if (f.id === "APIC") tags.pictures.push(apic(f.data, version === 2));
        else if (!OWNED.has(f.id) && version !== 2) other.push(f);
      }
      tags.year = year;
      tags.genre = genreName(tags.genre);
    }
  }
  // Skip any second ID3 tag or junk zeros before the first MPEG frame sync is not attempted: the audio is kept byte for byte.
  const v1 = readV1(buf);
  const end = v1 ? buf.length - 128 : buf.length;
  if (v1) for (const k of Object.keys(v1) as (keyof Tags)[]) if (!tags[k] && v1[k]) (tags[k] as string) = v1[k] as string;
  return { version, tags, other, audio: buf.subarray(Math.min(start, end), end), hadV1: !!v1, hadV2: version > 0 };
}

/* ---------- writing ---------- */

const isLatin1 = (s: string) => /^[\u0000-ÿ]*$/.test(s);

function encText(s: string, ver: 3 | 4): Uint8Array {
  if (isLatin1(s)) return Uint8Array.from([0, ...Array.from(s, (ch) => ch.charCodeAt(0))]);
  if (ver === 4) return Uint8Array.from([3, ...new TextEncoder().encode(s)]);
  const out = new Uint8Array(3 + s.length * 2);
  out[0] = 1;
  out[1] = 0xff;
  out[2] = 0xfe;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[3 + i * 2] = c & 0xff;
    out[4 + i * 2] = c >> 8;
  }
  return out;
}
const term = (enc: number) => (enc === 1 || enc === 2 ? [0, 0] : [0]);

function cat(parts: (Uint8Array | number[])[]) {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** enc + lang + desc + text, for COMM and USLT. */
function langData(text: string, ver: 3 | 4) {
  const t = encText(text, ver);
  const enc = t[0];
  return cat([[enc], [0x65, 0x6e, 0x67], term(enc), t.subarray(1)]);
}

function picData(p: Picture, ver: 3 | 4) {
  const d = encText(p.desc, ver);
  const enc = d[0];
  return cat([[enc], Array.from(p.mime, (c) => c.charCodeAt(0)), [0], [p.type], d.subarray(1), term(enc), p.data]);
}

function frameBytes(id: string, data: Uint8Array, ver: 3 | 4) {
  const h = new Uint8Array(10);
  for (let i = 0; i < 4; i++) h[i] = id.charCodeAt(i);
  const n = data.length;
  if (ver === 4) {
    h[4] = (n >> 21) & 0x7f;
    h[5] = (n >> 14) & 0x7f;
    h[6] = (n >> 7) & 0x7f;
    h[7] = n & 0x7f;
  } else {
    h[4] = (n >>> 24) & 0xff;
    h[5] = (n >> 16) & 0xff;
    h[6] = (n >> 8) & 0xff;
    h[7] = n & 0xff;
  }
  return cat([h, data]);
}

function v1Bytes(t: Tags) {
  const b = new Uint8Array(128);
  b.set([0x54, 0x41, 0x47]);
  const put = (s: string, at: number, n: number) => {
    const asc = s.normalize("NFKD").replace(/[^\u0000-ÿ]/g, "?");
    for (let i = 0; i < Math.min(n, asc.length); i++) b[at + i] = asc.charCodeAt(i);
  };
  put(t.title, 3, 30);
  put(t.artist, 33, 30);
  put(t.album, 63, 30);
  put(t.year.slice(0, 4), 93, 4);
  put(t.comment, 97, 28);
  const tr = parseInt(t.track, 10);
  if (tr > 0 && tr < 256) b[126] = tr;
  const gi = GENRES.findIndex((g) => g.toLowerCase() === t.genre.trim().toLowerCase());
  b[127] = gi >= 0 ? gi : 255;
  return b;
}

/** Frames we keep but do not edit. UTF-8 (encoding 3) only exists in 2.4, so for 2.3 output re-encode text-bearing frames. */
function reencode(f: Frame, ver: 3 | 4): Uint8Array {
  const d = f.data;
  if (ver === 4 || d[0] !== 3) return d;
  if (f.id === "TXXX") {
    const e = termAt(d, 1, 3);
    return cat([[1], encUtf16(decodeText(3, d.subarray(1, e))), [0, 0], encUtf16(decodeText(3, d.subarray(e + 1)))]);
  }
  if (f.id === "COMM" || f.id === "USLT") {
    const c = langFrame(d);
    return cat([[1], d.subarray(1, 4), encUtf16(c.desc), [0, 0], encUtf16(c.text)]);
  }
  if (f.id[0] === "T") return encText(textFrame(d), 3);
  return d;
}

/** UTF-16LE with BOM, as ID3v2.3 encoding 1 expects. */
function encUtf16(s: string) {
  const out = new Uint8Array(2 + s.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < s.length; i++) {
    out[2 + i * 2] = s.charCodeAt(i) & 0xff;
    out[3 + i * 2] = s.charCodeAt(i) >> 8;
  }
  return out;
}

/** A complete MP3: new ID3v2 tag + the original audio bytes (+ optional ID3v1). */
export function write(p: Parsed, tags: Tags, ver: 3 | 4, withV1: boolean): Blob {
  const frames: Uint8Array[] = [];
  const text = (id: string, v: string) => v.trim() && frames.push(frameBytes(id, encText(v.trim(), ver), ver));
  for (const [id, key] of Object.entries(TEXT_KEYS)) text(id, tags[key] as string);
  text(ver === 4 ? "TDRC" : "TYER", ver === 4 ? tags.year : tags.year.slice(0, 4));
  if (tags.comment.trim()) frames.push(frameBytes("COMM", langData(tags.comment, ver), ver));
  if (tags.lyrics.trim()) frames.push(frameBytes("USLT", langData(tags.lyrics, ver), ver));
  for (const pic of tags.pictures) frames.push(frameBytes("APIC", picData(pic, ver), ver));
  for (const f of p.other) if (f.id.length === 4 && f.data.length) frames.push(frameBytes(f.id, reencode(f, ver), ver));
  const body = cat(frames);
  const padding = 1024;
  const size = body.length + padding;
  const head = new Uint8Array(10);
  head.set([0x49, 0x44, 0x33, ver, 0, 0, (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
  const parts: BlobPart[] = [head, body, new Uint8Array(padding), p.audio as Uint8Array<ArrayBuffer>];
  if (withV1) parts.push(v1Bytes(tags));
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}
