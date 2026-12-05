// Small tar (ustar + PAX long names) writer and reader, and gzip through the browser's CompressionStream.

export type TarEntry = { path: string; data: Uint8Array; mtime: Date; dir?: boolean; mode?: number };

const enc = new TextEncoder();

function octal(n: number, len: number) {
  return n.toString(8).padStart(len - 1, "0").slice(-(len - 1)) + "\0";
}

function header(name: string, size: number, mtime: number, type: string, mode: number, prefix = "") {
  const h = new Uint8Array(512);
  const put = (s: string, off: number, len: number) => h.set(enc.encode(s).subarray(0, len), off);
  put(name, 0, 100);
  put(octal(mode, 8), 100, 8);
  put(octal(0, 8), 108, 8); // uid
  put(octal(0, 8), 116, 8); // gid
  put(octal(size, 12), 124, 12);
  put(octal(Math.max(0, Math.floor(mtime)), 12), 136, 12);
  put("        ", 148, 8); // checksum placeholder
  put(type, 156, 1);
  put("ustar\0", 257, 6);
  put("00", 263, 2);
  put(prefix, 345, 155);
  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}

/** Split a path into ustar name (<=100 bytes) + prefix (<=155 bytes) when possible. */
function splitUstar(path: string): [string, string] | null {
  const b = enc.encode(path);
  if (b.length <= 100) return [path, ""];
  for (let i = path.length - 1; i > 0; i--) {
    if (path[i] !== "/") continue;
    const pre = path.slice(0, i),
      nm = path.slice(i + 1);
    if (enc.encode(nm).length <= 100 && enc.encode(pre).length <= 155) return [nm, pre];
  }
  return null;
}

function paxRecord(key: string, value: string) {
  // "len key=value\n" where len counts itself.
  const body = ` ${key}=${value}\n`;
  let len = enc.encode(body).length + 1;
  while (String(len).length + enc.encode(body).length !== len) len++;
  return `${len}${body}`;
}

const pad = (n: number) => (512 - (n % 512)) % 512;

export function writeTar(entries: TarEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const push = (u: Uint8Array) => (chunks.push(u), (total += u.length));
  for (const e of entries) {
    let path = e.path.replace(/^\/+/, "").replace(/\\/g, "/");
    if (e.dir && !path.endsWith("/")) path += "/";
    const mtime = e.mtime.getTime() / 1000;
    const size = e.dir ? 0 : e.data.length;
    let split = splitUstar(path);
    // Non-ASCII names and long names get a PAX header so every modern tar reads them exactly.
    const needsPax = !split || /[^\x20-\x7e]/.test(path) || size > 0o77777777777;
    if (needsPax) {
      const rec = enc.encode(paxRecord("path", path) + (size > 0o77777777777 ? paxRecord("size", String(size)) : ""));
      push(header("PaxHeader/" + path.replace(/[^\x20-\x7e]/g, "_").slice(-80), rec.length, mtime, "x", 0o644));
      push(rec);
      push(new Uint8Array(pad(rec.length)));
      if (!split) split = [path.replace(/[^\x20-\x7e]/g, "_").slice(-100), ""];
    }
    const [name, prefix] = split!;
    push(header(name.replace(/[^\x20-\x7e]/g, "_"), size > 0o77777777777 ? 0 : size, mtime, e.dir ? "5" : "0", e.mode ?? (e.dir ? 0o755 : 0o644), prefix.replace(/[^\x20-\x7e]/g, "_")));
    if (!e.dir) {
      push(e.data);
      push(new Uint8Array(pad(size)));
    }
  }
  push(new Uint8Array(1024));
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) (out.set(c, off), (off += c.length));
  return out;
}

const dec = new TextDecoder();
const str = (b: Uint8Array) => dec.decode(b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));
const num = (b: Uint8Array) => {
  // GNU base-256 for huge sizes.
  if (b[0] & 0x80) {
    let n = 0;
    for (let i = 1; i < b.length; i++) n = n * 256 + b[i];
    return n;
  }
  return parseInt(str(b).trim() || "0", 8);
};

export function readTar(bytes: Uint8Array): TarEntry[] {
  const out: TarEntry[] = [];
  let off = 0;
  let pax: Record<string, string> = {};
  let gnuLong = "";
  while (off + 512 <= bytes.length) {
    const h = bytes.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (sum !== num(h.subarray(148, 156))) {
      if (!out.length) throw new Error("not a tar archive");
      break;
    }
    const name = str(h.subarray(0, 100));
    const size = num(h.subarray(124, 136));
    const mtime = num(h.subarray(136, 148));
    const type = String.fromCharCode(h[156] || 48);
    const magic = str(h.subarray(257, 263));
    const prefix = magic.startsWith("ustar") ? str(h.subarray(345, 500)) : "";
    const mode = num(h.subarray(100, 108));
    const realSize = pax.size ? +pax.size : size;
    const data = bytes.subarray(off + 512, off + 512 + realSize);
    off += 512 + realSize + pad(realSize);
    if (type === "x") {
      pax = parsePax(data);
      continue;
    }
    if (type === "g") continue;
    if (type === "L") {
      gnuLong = str(data);
      continue;
    }
    let path = pax.path ?? (gnuLong || (prefix ? `${prefix}/${name}` : name));
    pax = {};
    gnuLong = "";
    if (type === "5") out.push({ path: path.replace(/\/?$/, "/"), data: new Uint8Array(0), mtime: new Date(mtime * 1000), dir: true, mode });
    else if (type === "0" || type === "\0" || type === "7") out.push({ path, data: data.slice(), mtime: new Date(mtime * 1000), mode });
    // Links, devices and FIFOs have no file content to carry over.
    path = "";
  }
  return out;
}

function parsePax(b: Uint8Array) {
  const s = dec.decode(b);
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    const sp = s.indexOf(" ", i);
    if (sp < 0) break;
    const len = parseInt(s.slice(i, sp), 10);
    if (!len) break;
    const rec = s.slice(sp + 1, i + len - 1);
    const eq = rec.indexOf("=");
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export const canGzip = () => typeof CompressionStream !== "undefined";
export const gzip = (b: Uint8Array) => pipe(b, new CompressionStream("gzip"));
export const gunzip = (b: Uint8Array) => pipe(b, new DecompressionStream("gzip"));
export const isGzip = (b: Uint8Array) => b[0] === 0x1f && b[1] === 0x8b;
export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);
export const isTar = (b: Uint8Array) => b.length >= 512 && dec.decode(b.subarray(257, 262)) === "ustar";
