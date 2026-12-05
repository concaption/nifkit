// Minimal OpenType reader (group B): name, head, maxp, OS/2, post, cmap (4, 12), fvar.
// Reads TTF/OTF directly and WOFF 1 via DecompressionStream. WOFF2 (Brotli) is not readable here.

export type FontInfo = {
  format: "TrueType" | "OpenType (CFF)" | "WOFF" | "WOFF2" | "Collection" | "Unknown";
  names: Record<number, string>;
  unitsPerEm?: number;
  numGlyphs?: number;
  weightClass?: number;
  widthClass?: number;
  italicAngle?: number;
  fsType?: number;
  tables: string[];
  codepoints: number[] | null;
  axes: { tag: string; min: number; def: number; max: number }[];
};

const tag = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate");
  const stream = new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readFont(buf: ArrayBuffer): Promise<FontInfo> {
  const v = new DataView(buf);
  const sig = tag(v, 0);
  const info: FontInfo = { format: "Unknown", names: {}, tables: [], codepoints: null, axes: [] };
  const tables = new Map<string, DataView>();
  if (sig === "wOF2") {
    info.format = "WOFF2";
    return info;
  }
  if (sig === "ttcf") {
    info.format = "Collection";
    const first = v.getUint32(12);
    return readSfnt(new DataView(buf), first, info, tables, "Collection");
  }
  if (sig === "wOFF") {
    info.format = "WOFF";
    const n = v.getUint16(12);
    for (let i = 0; i < n; i++) {
      const o = 44 + i * 20;
      const tg = tag(v, o), off = v.getUint32(o + 4), comp = v.getUint32(o + 8), orig = v.getUint32(o + 12);
      let bytes: Uint8Array = new Uint8Array(buf, off, comp);
      if (comp < orig) {
        try {
          bytes = await inflate(bytes);
        } catch {
          continue;
        }
      }
      tables.set(tg, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    }
    return parseTables(info, tables);
  }
  return readSfnt(v, 0, info, tables, tag(v, 0) === "OTTO" ? "OpenType (CFF)" : "TrueType");
}

function readSfnt(v: DataView, base: number, info: FontInfo, tables: Map<string, DataView>, fmt: FontInfo["format"]) {
  info.format = fmt;
  const n = v.getUint16(base + 4);
  for (let i = 0; i < n; i++) {
    const o = base + 12 + i * 16;
    const off = v.getUint32(o + 8), len = v.getUint32(o + 12);
    if (off + len <= v.byteLength) tables.set(tag(v, o), new DataView(v.buffer, v.byteOffset + off, len));
  }
  return parseTables(info, tables);
}

function decodeName(d: DataView, o: number, len: number, platform: number) {
  let s = "";
  if (platform === 0 || platform === 3) for (let i = 0; i + 1 < len; i += 2) s += String.fromCharCode(d.getUint16(o + i));
  else for (let i = 0; i < len; i++) s += String.fromCharCode(d.getUint8(o + i));
  return s;
}

function parseTables(info: FontInfo, t: Map<string, DataView>): FontInfo {
  info.tables = [...t.keys()].sort();
  try {
    const n = t.get("name");
    if (n) {
      const count = n.getUint16(2), so = n.getUint16(4);
      const score = (p: number, l: number) => (p === 3 && l === 0x409 ? 3 : p === 3 ? 2 : p === 0 ? 2 : p === 1 && l === 0 ? 1 : 0);
      const best: Record<number, number> = {};
      for (let i = 0; i < count; i++) {
        const o = 6 + i * 12;
        const p = n.getUint16(o), l = n.getUint16(o + 4), id = n.getUint16(o + 6), len = n.getUint16(o + 8), off = n.getUint16(o + 10);
        const sc = score(p, l);
        if (best[id] !== undefined && best[id] >= sc) continue;
        if (so + off + len > n.byteLength) continue;
        best[id] = sc;
        info.names[id] = decodeName(n, so + off, len, p);
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const h = t.get("head");
    if (h) info.unitsPerEm = h.getUint16(18);
    const m = t.get("maxp");
    if (m) info.numGlyphs = m.getUint16(4);
    const os2 = t.get("OS/2");
    if (os2) {
      info.weightClass = os2.getUint16(4);
      info.widthClass = os2.getUint16(6);
      info.fsType = os2.getUint16(8);
    }
    const post = t.get("post");
    if (post) info.italicAngle = post.getInt32(4) / 65536;
  } catch {
    /* ignore */
  }
  try {
    const f = t.get("fvar");
    if (f) {
      const ao = f.getUint16(4), count = f.getUint16(8), size = f.getUint16(10);
      for (let i = 0; i < count; i++) {
        const o = ao + i * size;
        info.axes.push({ tag: tag(f, o), min: f.getInt32(o + 4) / 65536, def: f.getInt32(o + 8) / 65536, max: f.getInt32(o + 12) / 65536 });
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const c = t.get("cmap");
    if (c) info.codepoints = readCmap(c);
  } catch {
    info.codepoints = null;
  }
  return info;
}

function readCmap(c: DataView): number[] | null {
  const n = c.getUint16(2);
  let pick = -1, pickFmt = 0;
  for (let i = 0; i < n; i++) {
    const p = c.getUint16(4 + i * 8), e = c.getUint16(6 + i * 8), off = c.getUint32(8 + i * 8);
    const fmt = c.getUint16(off);
    const good = (fmt === 12 && (p === 3 && e === 10 || p === 0)) ? 2 : fmt === 4 && (p === 3 && e === 1 || p === 0) ? 1 : 0;
    if (good > pickFmt) (pick = off), (pickFmt = good);
  }
  if (pick < 0) return null;
  const set = new Set<number>();
  const fmt = c.getUint16(pick);
  if (fmt === 4) {
    const segX2 = c.getUint16(pick + 6);
    const ends = pick + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ros = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = c.getUint16(ends + s * 2), start = c.getUint16(starts + s * 2), delta = c.getInt16(deltas + s * 2), ro = c.getUint16(ros + s * 2);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        let g: number;
        if (ro === 0) g = (cp + delta) & 0xffff;
        else {
          const gi = ros + s * 2 + ro + (cp - start) * 2;
          g = gi + 1 < c.byteLength ? c.getUint16(gi) : 0;
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) set.add(cp);
      }
    }
  } else {
    const groups = c.getUint32(pick + 12);
    for (let i = 0; i < groups; i++) {
      const o = pick + 16 + i * 12;
      const s = c.getUint32(o), e = Math.min(c.getUint32(o + 4), s + 70000);
      for (let cp = s; cp <= e; cp++) set.add(cp);
      if (set.size > 200000) break;
    }
  }
  return [...set].filter((cp) => cp >= 32 && !(cp >= 0x7f && cp < 0xa0)).sort((a, b) => a - b);
}

export const WEIGHT_NAMES: Record<number, string> = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
