// Apple property lists: XML plist and binary plist (bplist00) to plain JS values.

export type DataMode = "base64" | "hex";
type Opts = { data: DataMode };

const toB64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const dataOut = (b: Uint8Array, o: Opts) => (o.data === "hex" ? toHex(b) : toB64(b));

export function isBinaryPlist(b: Uint8Array) {
  return b.length > 40 && String.fromCharCode(...b.subarray(0, 6)) === "bplist";
}

export function parseXmlPlist(src: string, o: Opts): unknown {
  const doc = new DOMParser().parseFromString(src.replace(/^\uFEFF/, "").replace(/<!DOCTYPE[^>]*>/i, ""), "application/xml");
  const pe = doc.getElementsByTagName("parsererror")[0];
  if (pe) throw new Error((pe.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
  const root = doc.documentElement;
  const first = root.nodeName === "plist" ? Array.from(root.children)[0] : root;
  if (!first) return null;
  const conv = (el: Element): unknown => {
    const text = el.textContent ?? "";
    switch (el.nodeName) {
      case "dict": {
        const out: Record<string, unknown> = {};
        const kids = Array.from(el.children);
        for (let i = 0; i < kids.length; i++) {
          if (kids[i].nodeName !== "key") throw new Error(`Expected <key> in <dict>, found <${kids[i].nodeName}>`);
          const v = kids[i + 1];
          out[kids[i].textContent ?? ""] = v ? conv(v) : null;
          i++;
        }
        return out;
      }
      case "array":
        return Array.from(el.children).map(conv);
      case "string":
        return text;
      case "integer": {
        const n = Number(text.trim());
        return Number.isSafeInteger(n) ? n : text.trim();
      }
      case "real":
        return Number(text.trim());
      case "true":
        return true;
      case "false":
        return false;
      case "date":
        return text.trim();
      case "data": {
        const clean = text.replace(/\s+/g, "");
        if (o.data === "base64") return clean;
        try {
          return toHex(Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0)));
        } catch {
          return clean;
        }
      }
      default:
        throw new Error(`Unknown plist element <${el.nodeName}>`);
    }
  };
  return conv(first);
}

export function parseBinaryPlist(b: Uint8Array, o: Opts): unknown {
  if (!isBinaryPlist(b)) throw new Error("Not a binary plist");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const t = b.length - 32;
  const offSize = b[t + 6];
  const refSize = b[t + 7];
  const num = Number(dv.getBigUint64(t + 8));
  const top = Number(dv.getBigUint64(t + 16));
  const tableAt = Number(dv.getBigUint64(t + 24));
  if (!offSize || !refSize || tableAt + num * offSize > t) throw new Error("Corrupt binary plist trailer");
  const uint = (at: number, size: number) => {
    let v = 0;
    for (let i = 0; i < size; i++) v = v * 256 + b[at + i];
    return v;
  };
  const offsets = Array.from({ length: num }, (_, i) => uint(tableAt + i * offSize, offSize));
  const depth = new Set<number>();
  const read = (ref: number): unknown => {
    if (ref >= num) throw new Error(`Bad object reference ${ref}`);
    if (depth.has(ref)) throw new Error("Circular reference in plist");
    depth.add(ref);
    try {
      return readAt(offsets[ref]);
    } finally {
      depth.delete(ref);
    }
  };
  const intAt = (at: number, size: number): number | string => {
    if (size === 8) {
      const v = dv.getBigInt64(at);
      return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString();
    }
    if (size === 16) {
      const v = dv.getBigInt64(at + 8);
      return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString();
    }
    return uint(at, size);
  };
  const lenAt = (at: number, info: number): [number, number] => {
    if (info !== 0xf) return [info, at + 1];
    const m = b[at + 1];
    if (m >> 4 !== 1) throw new Error("Bad length marker");
    const size = 1 << (m & 0xf);
    return [Number(intAt(at + 2, size)), at + 2 + size];
  };
  const readAt = (at: number): unknown => {
    const m = b[at];
    const type = m >> 4;
    const info = m & 0xf;
    switch (type) {
      case 0x0:
        return info === 0x8 ? false : info === 0x9 ? true : null;
      case 0x1:
        return intAt(at + 1, 1 << info);
      case 0x2:
        return info === 2 ? dv.getFloat32(at + 1) : dv.getFloat64(at + 1);
      case 0x3: {
        const secs = dv.getFloat64(at + 1);
        return new Date(Date.UTC(2001, 0, 1) + secs * 1000).toISOString();
      }
      case 0x4: {
        const [len, start] = lenAt(at, info);
        return dataOut(b.subarray(start, start + len), o);
      }
      case 0x5: {
        const [len, start] = lenAt(at, info);
        return new TextDecoder("latin1").decode(b.subarray(start, start + len));
      }
      case 0x6: {
        const [len, start] = lenAt(at, info);
        let s = "";
        for (let i = 0; i < len; i++) s += String.fromCharCode(dv.getUint16(start + i * 2));
        return s;
      }
      case 0x8:
        return { UID: uint(at + 1, info + 1) };
      case 0xa:
      case 0xc: {
        const [len, start] = lenAt(at, info);
        return Array.from({ length: len }, (_, i) => read(uint(start + i * refSize, refSize)));
      }
      case 0xd: {
        const [len, start] = lenAt(at, info);
        const out: Record<string, unknown> = {};
        for (let i = 0; i < len; i++) {
          const k = read(uint(start + i * refSize, refSize));
          out[String(k)] = read(uint(start + (len + i) * refSize, refSize));
        }
        return out;
      }
      default:
        throw new Error(`Unknown object type 0x${m.toString(16)}`);
    }
  };
  return read(top);
}

/** Write a small binary plist (used for the sample button). Supports dict, array, string, int, real, bool. */
export function writeBinaryPlist(value: unknown): Uint8Array {
  const objs: Uint8Array[] = [];
  const enc = (n: number, marker: number): number[] => (n < 15 ? [marker | n] : [marker | 0xf, 0x11, n >> 8, n & 0xff]);
  const add = (v: unknown): number => {
    const idx = objs.length;
    objs.push(new Uint8Array());
    let bytes: number[];
    if (v === true || v === false) bytes = [v ? 0x09 : 0x08];
    else if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 2 ** 31) bytes = [0x12, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    else if (typeof v === "number") {
      const f = new DataView(new ArrayBuffer(8));
      f.setFloat64(0, v);
      bytes = [0x23, ...new Uint8Array(f.buffer)];
    } else if (typeof v === "string") {
      if (/^[\x00-\x7f]*$/.test(v)) bytes = [...enc(v.length, 0x50), ...Array.from(v, (ch) => ch.charCodeAt(0))];
      else {
        bytes = enc(v.length, 0x60);
        for (let i = 0; i < v.length; i++) bytes.push(v.charCodeAt(i) >> 8, v.charCodeAt(i) & 255);
      }
    } else if (Array.isArray(v)) {
      const refs = v.map(add);
      bytes = [...enc(refs.length, 0xa0), ...refs];
    } else if (v && typeof v === "object") {
      const e = Object.entries(v);
      const ks = e.map(([k]) => add(k));
      const vs = e.map(([, x]) => add(x));
      bytes = [...enc(e.length, 0xd0), ...ks, ...vs];
    } else bytes = [0x00];
    objs[idx] = Uint8Array.from(bytes);
    return idx;
  };
  add(value);
  if (objs.length > 255) throw new Error("Sample too large");
  const head = Array.from("bplist00", (ch) => ch.charCodeAt(0));
  const offsets: number[] = [];
  let pos = head.length;
  for (const o of objs) {
    offsets.push(pos);
    pos += o.length;
  }
  const offSize = pos > 0xffff ? 4 : pos > 0xff ? 2 : 1;
  const table = offsets.flatMap((x) => (offSize === 1 ? [x] : offSize === 2 ? [x >> 8, x & 255] : [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]));
  const trailer = new Uint8Array(32);
  const tv = new DataView(trailer.buffer);
  trailer[6] = offSize;
  trailer[7] = 1;
  tv.setBigUint64(8, BigInt(objs.length));
  tv.setBigUint64(16, BigInt(0));
  tv.setBigUint64(24, BigInt(pos));
  const out = new Uint8Array(pos + table.length + 32);
  out.set(head, 0);
  let p = head.length;
  for (const o of objs) {
    out.set(o, p);
    p += o.length;
  }
  out.set(table, p);
  out.set(trailer, p + table.length);
  return out;
}
