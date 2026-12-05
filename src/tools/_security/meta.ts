// Copied from src/tools/_image/meta.ts for the security pack (packs do not import each other).
// Read and strip image metadata (EXIF, GPS, XMP, IPTC, ICC, comments) by walking the file's
// container structure. Stripping never re-encodes JPEG, PNG or WebP: pixels stay bit-identical.

export type Tag = { group: string; id: number; name: string; value: string; raw?: unknown };
export type Found = { exif: boolean; gps: boolean; xmp: boolean; iptc: boolean; icc: boolean; comment: boolean; other: string[] };
export type Meta = { format: string; tags: Tag[]; xmp: string; found: Found; orientation?: number; gps?: { lat: number; lon: number; alt?: number } };

const IFD0: Record<number, string> = {
  0x010e: "ImageDescription",
  0x010f: "Make",
  0x0110: "Model",
  0x0112: "Orientation",
  0x011a: "XResolution",
  0x011b: "YResolution",
  0x0128: "ResolutionUnit",
  0x0131: "Software",
  0x0132: "DateTime",
  0x013b: "Artist",
  0x013e: "WhitePoint",
  0x0213: "YCbCrPositioning",
  0x8298: "Copyright",
  0x8769: "ExifIFD",
  0x8825: "GPSIFD",
  0x0100: "ImageWidth",
  0x0101: "ImageHeight",
  0x9c9b: "XPTitle",
  0x9c9c: "XPComment",
  0x9c9d: "XPAuthor",
  0x9c9e: "XPKeywords",
  0x9c9f: "XPSubject",
};
const EXIF: Record<number, string> = {
  0x829a: "ExposureTime",
  0x829d: "FNumber",
  0x8822: "ExposureProgram",
  0x8827: "ISO",
  0x9000: "ExifVersion",
  0x9003: "DateTimeOriginal",
  0x9004: "DateTimeDigitized",
  0x9010: "OffsetTime",
  0x9011: "OffsetTimeOriginal",
  0x9201: "ShutterSpeedValue",
  0x9202: "ApertureValue",
  0x9203: "BrightnessValue",
  0x9204: "ExposureBiasValue",
  0x9205: "MaxApertureValue",
  0x9206: "SubjectDistance",
  0x9207: "MeteringMode",
  0x9208: "LightSource",
  0x9209: "Flash",
  0x920a: "FocalLength",
  0x9214: "SubjectArea",
  0x927c: "MakerNote",
  0x9286: "UserComment",
  0x9290: "SubSecTime",
  0x9291: "SubSecTimeOriginal",
  0xa000: "FlashpixVersion",
  0xa001: "ColorSpace",
  0xa002: "PixelXDimension",
  0xa003: "PixelYDimension",
  0xa005: "InteropIFD",
  0xa217: "SensingMethod",
  0xa300: "FileSource",
  0xa301: "SceneType",
  0xa401: "CustomRendered",
  0xa402: "ExposureMode",
  0xa403: "WhiteBalance",
  0xa404: "DigitalZoomRatio",
  0xa405: "FocalLengthIn35mmFilm",
  0xa406: "SceneCaptureType",
  0xa408: "Contrast",
  0xa409: "Saturation",
  0xa40a: "Sharpness",
  0xa420: "ImageUniqueID",
  0xa430: "CameraOwnerName",
  0xa431: "BodySerialNumber",
  0xa432: "LensSpecification",
  0xa433: "LensMake",
  0xa434: "LensModel",
  0xa435: "LensSerialNumber",
};
const GPS: Record<number, string> = {
  0x0000: "GPSVersionID",
  0x0001: "GPSLatitudeRef",
  0x0002: "GPSLatitude",
  0x0003: "GPSLongitudeRef",
  0x0004: "GPSLongitude",
  0x0005: "GPSAltitudeRef",
  0x0006: "GPSAltitude",
  0x0007: "GPSTimeStamp",
  0x000c: "GPSSpeedRef",
  0x000d: "GPSSpeed",
  0x0010: "GPSImgDirectionRef",
  0x0011: "GPSImgDirection",
  0x0012: "GPSMapDatum",
  0x001d: "GPSDateStamp",
};

const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const ascii = (b: Uint8Array, a: number, n: number) => {
  let s = "";
  for (let i = a; i < a + n && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};

/** Parse a TIFF/EXIF block (starting at "II" or "MM"). */
export function parseTiff(b: Uint8Array): Tag[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[0] === 0x49;
  const u16 = (o: number) => dv.getUint16(o, le),
    u32 = (o: number) => dv.getUint32(o, le),
    i32 = (o: number) => dv.getInt32(o, le);
  const tags: Tag[] = [];
  const seen = new Set<number>();
  const readIfd = (off: number, group: string, names: Record<number, string>) => {
    if (off <= 0 || off + 2 > b.length || seen.has(off)) return;
    seen.add(off);
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12;
      if (e + 12 > b.length) break;
      const id = u16(e),
        type = u16(e + 2),
        count = u32(e + 4);
      const size = (SIZES[type] ?? 1) * count;
      const vo = size <= 4 ? e + 8 : u32(e + 8);
      if (vo + Math.min(size, 1) > b.length) continue;
      if (id === 0x8769) {
        readIfd(u32(e + 8), "EXIF", EXIF);
        continue;
      }
      if (id === 0x8825) {
        readIfd(u32(e + 8), "GPS", GPS);
        continue;
      }
      if (id === 0xa005) continue;
      let raw: unknown;
      let value: string;
      const nums = (fn: (o: number) => number, step: number) => Array.from({ length: Math.min(count, 64) }, (_, i) => fn(vo + i * step));
      if (type === 2) value = ascii(b, vo, count).replace(/\0+$/, "").trim();
      else if (type === 3 || type === 8) value = (raw = nums(u16, 2)) && (raw as number[]).join(", ");
      else if (type === 4 || type === 9) value = (raw = nums(type === 9 ? i32 : u32, 4)) && (raw as number[]).join(", ");
      else if (type === 5 || type === 10) {
        raw = Array.from({ length: Math.min(count, 16) }, (_, i) => {
          const o = vo + i * 8;
          const num = type === 10 ? i32(o) : u32(o),
            den = type === 10 ? i32(o + 4) : u32(o + 4);
          return den ? num / den : 0;
        });
        value = (raw as number[]).map((x) => +x.toFixed(6)).join(", ");
      } else if (type === 1 && id >= 0x9c9b && id <= 0x9c9f) {
        // Windows XP tags: UTF-16LE in a BYTE array.
        let s = "";
        for (let i = 0; i + 1 < count; i += 2) s += String.fromCharCode(b[vo + i] | (b[vo + i + 1] << 8));
        value = s.replace(/\0+$/, "");
      } else if (id === 0x9286 && count > 8) value = ascii(b, vo + 8, count - 8).replace(/\0+$/, "").trim();
      else if (id === 0x927c) value = `${count} bytes`;
      else if (type === 7 && count <= 8) value = ascii(b, vo, count).replace(/[^\x20-\x7e]/g, (ch) => String(ch.charCodeAt(0)));
      else value = `${count} bytes`;
      tags.push({ group, id, name: names[id] ?? `0x${id.toString(16).padStart(4, "0")}`, value, raw });
    }
    if (group === "IFD0") {
      const next = u32(off + 2 + n * 12);
      if (next) readIfd(next, "IFD1", IFD0);
    }
  };
  if (b.length < 8) return tags;
  readIfd(u32(4), "IFD0", IFD0);
  return tags;
}

type Chunk = { type: string; start: number; end: number; data: Uint8Array };

function jpegSegments(b: Uint8Array): Chunk[] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: Chunk[] = [];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return out;
    const m = b[i + 1];
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) {
      i += 2;
      continue;
    }
    if (m === 0xda) break; // start of scan: the rest is image data
    const len = (b[i + 2] << 8) | b[i + 3];
    out.push({ type: m.toString(16), start: i, end: i + 2 + len, data: b.subarray(i + 4, i + 2 + len) });
    i += 2 + len;
  }
  return out;
}

function pngChunks(b: Uint8Array): Chunk[] | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((x, i) => b[i] === x)) return null;
  const out: Chunk[] = [];
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 8;
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i);
    const type = ascii(b, i + 4, 4);
    out.push({ type, start: i, end: i + 12 + len, data: b.subarray(i + 8, i + 8 + len) });
    i += 12 + len;
    if (type === "IEND") break;
  }
  return out;
}

function webpChunks(b: Uint8Array): Chunk[] | null {
  if (ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const out: Chunk[] = [];
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = dv.getUint32(i + 4, true);
    const end = i + 8 + len + (len & 1);
    out.push({ type, start: i, end: Math.min(end, b.length), data: b.subarray(i + 8, i + 8 + len) });
    i = end;
  }
  return out;
}

const startsWith = (d: Uint8Array, s: string) => ascii(d, 0, s.length) === s;
const dec = (d: Uint8Array) => new TextDecoder().decode(d);

export function detectFormat(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8) return "JPEG";
  if (b[0] === 0x89 && b[1] === 0x50) return "PNG";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "WebP";
  if (ascii(b, 0, 3) === "GIF") return "GIF";
  if (ascii(b, 0, 2) === "BM") return "BMP";
  if (ascii(b, 4, 4) === "ftyp") {
    const brand = ascii(b, 8, 4);
    return /avi[fs]/.test(brand) ? "AVIF" : /hei[cx]|mif1|heim|heis/.test(brand) ? "HEIC" : "ISO-BMFF";
  }
  if ((b[0] === 0x49 && b[1] === 0x49) || (b[0] === 0x4d && b[1] === 0x4d)) return "TIFF";
  return "Unknown";
}

function dms(raw: unknown, ref: string) {
  const a = raw as number[] | undefined;
  if (!a || a.length < 3) return undefined;
  const v = a[0] + a[1] / 60 + a[2] / 3600;
  return ref === "S" || ref === "W" ? -v : v;
}

export function readMeta(buf: ArrayBuffer): Meta {
  const b = new Uint8Array(buf);
  const format = detectFormat(b);
  const found: Found = { exif: false, gps: false, xmp: false, iptc: false, icc: false, comment: false, other: [] };
  let tags: Tag[] = [];
  let xmp = "";
  const comments: string[] = [];
  const takeTiff = (d: Uint8Array) => {
    found.exif = true;
    tags = tags.concat(parseTiff(d));
  };
  if (format === "JPEG") {
    for (const s of jpegSegments(b) ?? []) {
      if (s.type === "e1" && startsWith(s.data, "Exif\0")) takeTiff(s.data.subarray(6));
      else if (s.type === "e1" && startsWith(s.data, "http://ns.adobe.com/xap/1.0/")) {
        found.xmp = true;
        xmp += dec(s.data.subarray(29));
      } else if (s.type === "e1") found.xmp = true;
      else if (s.type === "ed") found.iptc = true;
      else if (s.type === "e2" && startsWith(s.data, "ICC_PROFILE")) found.icc = true;
      else if (s.type === "fe") {
        found.comment = true;
        comments.push(dec(s.data));
      }
    }
  } else if (format === "PNG") {
    for (const c of pngChunks(b) ?? []) {
      if (c.type === "eXIf") takeTiff(c.data);
      else if (c.type === "iTXt" && startsWith(c.data, "XML:com.adobe.xmp")) {
        found.xmp = true;
        xmp += dec(c.data).replace(/^XML:com\.adobe\.xmp[\0\s\S]*?(<)/, "$1");
      } else if (c.type === "iCCP") found.icc = true;
      else if (c.type === "tEXt" || c.type === "iTXt" || c.type === "zTXt") {
        found.comment = true;
        const t = dec(c.data).replace(/\0+/g, ": ");
        comments.push(c.type === "zTXt" ? t.split(":")[0] + ": (compressed)" : t);
        if (/Raw profile type exif/i.test(t)) found.exif = true;
      } else if (c.type === "tIME") found.other.push("tIME");
    }
  } else if (format === "WebP") {
    for (const c of webpChunks(b) ?? []) {
      if (c.type === "EXIF") takeTiff(startsWith(c.data, "Exif\0") ? c.data.subarray(6) : c.data);
      else if (c.type === "XMP ") {
        found.xmp = true;
        xmp += dec(c.data);
      } else if (c.type === "ICCP") found.icc = true;
    }
  } else if (format === "TIFF") takeTiff(b);
  else {
    // HEIC/AVIF/other: look for an embedded Exif header anywhere in the first 256 KB.
    const head = b.subarray(0, 262144);
    for (let i = 0; i < head.length - 10; i++)
      if (head[i] === 0x45 && ascii(head, i, 6) === "Exif\0\0") {
        takeTiff(head.subarray(i + 6));
        break;
      }
    if (dec(head).includes("<x:xmpmeta")) found.xmp = true;
  }
  for (const c of comments) tags.push({ group: "Comment", id: 0, name: "Comment", value: c.slice(0, 2000) });
  const get = (n: string) => tags.find((t) => t.name === n);
  if (tags.some((t) => t.group === "GPS")) found.gps = true;
  const lat = dms(get("GPSLatitude")?.raw, get("GPSLatitudeRef")?.value ?? "N"),
    lon = dms(get("GPSLongitude")?.raw, get("GPSLongitudeRef")?.value ?? "E");
  const altRaw = get("GPSAltitude")?.raw as number[] | undefined;
  const orientation = Number(get("Orientation")?.value) || undefined;
  return { format, tags, xmp: xmp.trim(), found, orientation, gps: lat !== undefined && lon !== undefined && !(lat === 0 && lon === 0) ? { lat, lon, alt: altRaw?.[0] } : undefined };
}

// ---------- stripping ----------

/** Minimal EXIF APP1 segment that only carries the orientation, so photos stay upright. */
function orientationApp1(o: number) {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff, ...body]);
}

export type StripOpts = { keepIcc: boolean; keepOrientation: boolean };
export type StripResult = { bytes: Uint8Array; removed: number; supported: boolean };

export function strip(buf: ArrayBuffer, o: StripOpts): StripResult {
  const b = new Uint8Array(buf);
  const format = detectFormat(b);
  if (format === "JPEG") {
    const segs = jpegSegments(b)!;
    const parts: Uint8Array[] = [b.subarray(0, 2)];
    let removed = 0;
    const meta = readMeta(buf);
    let wroteOrientation = false;
    for (const s of segs) {
      const drop =
        s.type === "e1" ||
        s.type === "ed" ||
        s.type === "fe" ||
        (s.type === "e2" && !(o.keepIcc && startsWith(s.data, "ICC_PROFILE"))) ||
        ["e3", "e4", "e5", "e6", "e7", "e8", "e9", "ea", "eb", "ec", "ef"].includes(s.type);
      if (drop) {
        removed += s.end - s.start;
        if (s.type === "e1" && o.keepOrientation && !wroteOrientation && meta.orientation && meta.orientation !== 1) {
          parts.push(orientationApp1(meta.orientation));
          wroteOrientation = true;
        }
        continue;
      }
      parts.push(b.subarray(s.start, s.end));
    }
    const last = segs[segs.length - 1];
    parts.push(b.subarray(last ? last.end : 2));
    return { bytes: concat(parts), removed, supported: true };
  }
  if (format === "PNG") {
    const chunks = pngChunks(b)!;
    const parts: Uint8Array[] = [b.subarray(0, 8)];
    let removed = 0;
    for (const c of chunks) {
      if (["tEXt", "iTXt", "zTXt", "eXIf", "tIME"].includes(c.type) || (c.type === "iCCP" && !o.keepIcc)) {
        removed += c.end - c.start;
        continue;
      }
      parts.push(b.subarray(c.start, c.end));
    }
    return { bytes: concat(parts), removed, supported: true };
  }
  if (format === "WebP") {
    const chunks = webpChunks(b)!;
    const parts: Uint8Array[] = [];
    let removed = 0;
    for (const c of chunks) {
      if (c.type === "EXIF" || c.type === "XMP " || (c.type === "ICCP" && !o.keepIcc)) {
        removed += c.end - c.start;
        continue;
      }
      let bytes = b.slice(c.start, c.end);
      if (c.type === "VP8X") {
        // Clear the EXIF (0x08) and XMP (0x04) flags, and ICC (0x20) when dropped.
        bytes[8] &= ~(0x08 | 0x04 | (o.keepIcc ? 0 : 0x20));
      }
      parts.push(bytes);
    }
    const body = concat(parts);
    const out = new Uint8Array(12 + body.length);
    out.set(b.subarray(0, 12));
    out.set(body, 12);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    return { bytes: out, removed, supported: true };
  }
  return { bytes: b, removed: 0, supported: false };
}

function concat(parts: Uint8Array[]) {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
