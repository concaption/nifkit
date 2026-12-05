// In-house Apache Avro Object Container File reader (spec 1.11).
// Header: "Obj\x01", metadata map (avro.schema, avro.codec), 16-byte sync marker,
// then blocks of { long count, long byteSize, data, sync }.
// Codecs: null, deflate (raw DEFLATE via DecompressionStream), snappy (in-house, with CRC32 check).
// zstandard, bzip2 and xz are reported as unsupported.

export type Schema = string | SchemaObj | Schema[];
export type SchemaObj = {
  type: string | SchemaObj | Schema[];
  name?: string;
  namespace?: string;
  fields?: { name: string; type: Schema; default?: unknown; doc?: string }[];
  symbols?: string[];
  items?: Schema;
  values?: Schema;
  size?: number;
  logicalType?: string;
  scale?: number;
  precision?: number;
  doc?: string;
};

export class AvroError extends Error {
  constructor(public code: string, msg?: string) {
    super(msg ?? code);
  }
}

class Reader {
  pos = 0;
  constructor(public b: Uint8Array) {}
  get done() {
    return this.pos >= this.b.length;
  }
  byte() {
    if (this.pos >= this.b.length) throw new AvroError("truncated", "Unexpected end of data");
    return this.b[this.pos++];
  }
  /** zigzag varint long; returns number when safe, otherwise bigint */
  long(): number | bigint {
    let shift = 0;
    let n = 0;
    let b: number;
    // fast path up to 28 bits
    do {
      b = this.byte();
      n |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80 && shift < 28);
    if (!(b & 0x80)) return (n >>> 1) ^ -(n & 1);
    let big = BigInt(n >>> 0);
    let sh = BigInt(shift);
    do {
      b = this.byte();
      big |= BigInt(b & 0x7f) << sh;
      sh += 7n;
    } while (b & 0x80);
    const v = (big >> 1n) ^ -(big & 1n);
    return Number.isSafeInteger(Number(v)) ? Number(v) : v;
  }
  int(): number {
    return Number(this.long());
  }
  bytes(n?: number) {
    const len = n ?? this.int();
    if (len < 0 || this.pos + len > this.b.length) throw new AvroError("truncated", "Unexpected end of data");
    const out = this.b.subarray(this.pos, this.pos + len);
    this.pos += len;
    return out;
  }
  string() {
    return dec.decode(this.bytes());
  }
  float() {
    const v = new DataView(this.b.buffer, this.b.byteOffset + this.pos, 4).getFloat32(0, true);
    this.pos += 4;
    return v;
  }
  double() {
    const v = new DataView(this.b.buffer, this.b.byteOffset + this.pos, 8).getFloat64(0, true);
    this.pos += 8;
    return v;
  }
}
const dec = new TextDecoder();

// ---------- schema resolution ----------

type Named = Map<string, SchemaObj>;
const PRIMS = new Set(["null", "boolean", "int", "long", "float", "double", "bytes", "string"]);

function fullName(name: string, ns?: string) {
  return name.includes(".") || !ns ? name : `${ns}.${name}`;
}

/** Register all named types so later references resolve. */
function collect(s: Schema, ns: string | undefined, named: Named) {
  if (typeof s === "string") return;
  if (Array.isArray(s)) return s.forEach((x) => collect(x, ns, named));
  if (typeof s.type === "object") return collect(s.type as Schema, ns, named);
  if (s.name && (s.type === "record" || s.type === "error" || s.type === "enum" || s.type === "fixed")) {
    const fn = fullName(s.name, s.namespace ?? ns);
    named.set(fn, s);
    if (!named.has(s.name)) named.set(s.name, s);
    const inner = fn.includes(".") ? fn.slice(0, fn.lastIndexOf(".")) : undefined;
    s.fields?.forEach((f) => collect(f.type, inner, named));
  }
  if (s.type === "array" && s.items) collect(s.items, ns, named);
  if (s.type === "map" && s.values) collect(s.values, ns, named);
}

function resolve(s: Schema, named: Named): Schema {
  if (typeof s === "string" && !PRIMS.has(s)) {
    const r = named.get(s) ?? [...named].find(([k]) => k.endsWith("." + s))?.[1];
    if (!r) throw new AvroError("schema", `Unknown type "${s}"`);
    return r;
  }
  return s;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function timeOfDay(ms: number, extra = "") {
  const h = Math.floor(ms / 3600000),
    m = Math.floor(ms / 60000) % 60,
    s = Math.floor(ms / 1000) % 60,
    f = Math.floor(ms % 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(f, 3)}${extra}`;
}
function decimal(b: Uint8Array, scale = 0) {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  if (b.length && b[0] & 0x80) v -= 1n << BigInt(b.length * 8);
  const neg = v < 0n;
  let s = (neg ? -v : v).toString();
  if (scale > 0) {
    s = s.padStart(scale + 1, "0");
    s = `${s.slice(0, -scale)}.${s.slice(-scale)}`;
  }
  return (neg ? "-" : "") + s;
}
const toNum = (v: number | bigint) => (typeof v === "bigint" ? Number(v) : v);

function logical(s: SchemaObj, v: unknown): unknown {
  switch (s.logicalType) {
    case "date":
      return new Date(Number(v) * 86400000).toISOString().slice(0, 10);
    case "timestamp-millis":
      return safeIso(toNum(v as number));
    case "timestamp-micros":
      return safeIso(toNum(v as number) / 1000);
    case "timestamp-nanos":
      return safeIso(toNum(v as number) / 1e6);
    case "local-timestamp-millis":
      return safeIso(toNum(v as number)).replace("Z", "");
    case "local-timestamp-micros":
      return safeIso(toNum(v as number) / 1000).replace("Z", "");
    case "time-millis":
      return timeOfDay(Number(v));
    case "time-micros":
      return timeOfDay(Math.floor(toNum(v as number) / 1000), pad(toNum(v as number) % 1000, 3));
    case "decimal":
      return v instanceof Uint8Array ? decimal(v, s.scale) : v;
    default:
      return v;
  }
}
function safeIso(ms: number) {
  const d = new Date(ms);
  return isNaN(d.getTime()) ? String(ms) : d.toISOString();
}

function readValue(r: Reader, schema: Schema, named: Named): unknown {
  const s = resolve(schema, named);
  if (Array.isArray(s)) {
    const i = r.int();
    if (i < 0 || i >= s.length) throw new AvroError("data", `Union branch ${i} out of range`);
    return readValue(r, s[i], named);
  }
  if (typeof s === "string") return readPrim(r, s);
  const t = s.type;
  if (typeof t !== "string") {
    // { "type": { ... } } or { "type": [..] } wrapper
    const v = readValue(r, t as Schema, named);
    return s.logicalType ? logical(s, v) : v;
  }
  if (PRIMS.has(t)) return s.logicalType ? logical(s, readPrim(r, t)) : readPrim(r, t);
  if (!PRIMS.has(t) && t !== "record" && t !== "error" && t !== "enum" && t !== "array" && t !== "map" && t !== "fixed") return readValue(r, t, named);
  switch (t) {
    case "record":
    case "error": {
      const o: Record<string, unknown> = {};
      for (const f of s.fields ?? []) o[f.name] = readValue(r, f.type, named);
      return o;
    }
    case "enum": {
      const i = r.int();
      return s.symbols?.[i] ?? i;
    }
    case "array": {
      const out: unknown[] = [];
      for (;;) {
        let n = r.int();
        if (n === 0) break;
        if (n < 0) {
          n = -n;
          r.long();
        }
        for (let i = 0; i < n; i++) out.push(readValue(r, s.items!, named));
      }
      return out;
    }
    case "map": {
      const out: Record<string, unknown> = {};
      for (;;) {
        let n = r.int();
        if (n === 0) break;
        if (n < 0) {
          n = -n;
          r.long();
        }
        for (let i = 0; i < n; i++) {
          const k = r.string();
          out[k] = readValue(r, s.values!, named);
        }
      }
      return out;
    }
    case "fixed": {
      const b = r.bytes(s.size ?? 0).slice();
      if (s.logicalType === "decimal") return decimal(b, s.scale);
      if (s.logicalType === "duration" && b.length === 12) {
        const dv = new DataView(b.buffer);
        return { months: dv.getUint32(0, true), days: dv.getUint32(4, true), millis: dv.getUint32(8, true) };
      }
      return b;
    }
  }
  throw new AvroError("schema", `Unsupported type "${t}"`);
}

function readPrim(r: Reader, t: string): unknown {
  switch (t) {
    case "null":
      return null;
    case "boolean":
      return r.byte() !== 0;
    case "int":
      return r.int();
    case "long":
      return r.long();
    case "float":
      return r.float();
    case "double":
      return r.double();
    case "bytes":
      return r.bytes().slice();
    case "string":
      return r.string();
  }
  throw new AvroError("schema", `Unknown type "${t}"`);
}

// ---------- codecs ----------

let crcTable: Uint32Array | null = null;
function crc32(b: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Raw (unframed) Snappy decompression. */
export function snappyDecompress(src: Uint8Array): Uint8Array {
  let p = 0;
  let len = 0,
    shift = 0,
    b: number;
  do {
    b = src[p++];
    len += (b & 0x7f) * 2 ** shift;
    shift += 7;
  } while (b & 0x80);
  const out = new Uint8Array(len);
  let o = 0;
  while (p < src.length) {
    const tag = src[p++];
    const kind = tag & 3;
    if (kind === 0) {
      let n = tag >>> 2;
      if (n >= 60) {
        const bytes = n - 59;
        n = 0;
        for (let i = 0; i < bytes; i++) n |= src[p++] << (8 * i);
        n >>>= 0;
      }
      n += 1;
      if (o + n > len || p + n > src.length) throw new AvroError("data", "Corrupt snappy block");
      out.set(src.subarray(p, p + n), o);
      p += n;
      o += n;
      continue;
    }
    let n: number, off: number;
    if (kind === 1) {
      n = ((tag >>> 2) & 7) + 4;
      off = ((tag >>> 5) << 8) | src[p++];
    } else if (kind === 2) {
      n = (tag >>> 2) + 1;
      off = src[p] | (src[p + 1] << 8);
      p += 2;
    } else {
      n = (tag >>> 2) + 1;
      off = (src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24)) >>> 0;
      p += 4;
    }
    if (off === 0 || off > o || o + n > len) throw new AvroError("data", "Corrupt snappy block");
    for (let i = 0; i < n; i++, o++) out[o] = out[o - off];
  }
  if (o !== len) throw new AvroError("data", "Corrupt snappy block");
  return out;
}

async function inflateRaw(b: Uint8Array) {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([b as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const SUPPORTED_CODECS = ["null", "deflate", "snappy"];

async function decodeBlock(data: Uint8Array, codec: string) {
  if (codec === "null") return data;
  if (codec === "deflate") return inflateRaw(data);
  if (codec === "snappy") {
    const body = data.subarray(0, data.length - 4);
    const out = snappyDecompress(body);
    const want = new DataView(data.buffer, data.byteOffset + data.length - 4, 4).getUint32(0, false);
    if (crc32(out) !== want) throw new AvroError("crc", "Snappy block checksum mismatch");
    return out;
  }
  throw new AvroError("codec", codec);
}

// ---------- container ----------

export type Block = { offset: number; count: number; size: number };
export type AvroFile = {
  schema: Schema;
  schemaText: string;
  codec: string;
  meta: Record<string, string>;
  blocks: Block[];
  total: number;
  /** bytes after the last whole block (truncated file) */
  trailing: number;
  named: Named;
  bytes: Uint8Array;
};

export function openAvro(bytes: Uint8Array): AvroFile {
  if (bytes.length < 4 || bytes[0] !== 0x4f || bytes[1] !== 0x62 || bytes[2] !== 0x6a || bytes[3] !== 1) throw new AvroError("magic");
  const r = new Reader(bytes);
  r.pos = 4;
  const meta: Record<string, string> = {};
  for (;;) {
    let n = r.int();
    if (n === 0) break;
    if (n < 0) {
      n = -n;
      r.long();
    }
    for (let i = 0; i < n; i++) {
      const k = r.string();
      meta[k] = dec.decode(r.bytes());
    }
  }
  const sync = r.bytes(16).slice();
  const schemaText = meta["avro.schema"];
  if (!schemaText) throw new AvroError("noschema");
  const schema = JSON.parse(schemaText) as Schema;
  const codec = meta["avro.codec"] || "null";
  const named: Named = new Map();
  collect(schema, undefined, named);
  const blocks: Block[] = [];
  let total = 0;
  let trailing = 0;
  while (!r.done) {
    const start = r.pos;
    try {
      const count = r.int();
      const size = r.int();
      const offset = r.pos;
      r.bytes(size);
      const s = r.bytes(16);
      for (let i = 0; i < 16; i++) if (s[i] !== sync[i]) throw new AvroError("sync");
      blocks.push({ offset, count, size });
      total += count;
    } catch {
      trailing = bytes.length - start;
      break;
    }
  }
  return { schema, schemaText, codec, meta, blocks, total, trailing, named, bytes };
}

/** Decode records [from, to) by locating and decoding only the blocks that hold them. */
export async function readRecords(f: AvroFile, from: number, to: number): Promise<unknown[]> {
  const out: unknown[] = [];
  let first = 0;
  for (const b of f.blocks) {
    const last = first + b.count;
    if (last > from && first < to) {
      const data = await decodeBlock(f.bytes.subarray(b.offset, b.offset + b.size), f.codec);
      const r = new Reader(data);
      for (let i = first; i < last; i++) {
        const v = readValue(r, f.schema, f.named);
        if (i >= from && i < to) out.push(v);
      }
    }
    first = last;
    if (first >= to) break;
  }
  return out;
}

/** Top-level column names (record fields) or a single "value" column. */
export function columnsOf(f: AvroFile): string[] {
  const s = resolve(f.schema, f.named);
  if (typeof s === "object" && !Array.isArray(s) && (s.type === "record" || s.type === "error")) return (s.fields ?? []).map((x) => x.name);
  return ["value"];
}

/** Human-readable type label for a schema node. */
export function typeLabel(s: Schema): string {
  if (typeof s === "string") return s;
  if (Array.isArray(s)) return s.map(typeLabel).join(" | ");
  if (typeof s.type !== "string") return typeLabel(s.type as Schema);
  const base = s.type === "array" ? `array<${typeLabel(s.items!)}>` : s.type === "map" ? `map<${typeLabel(s.values!)}>` : s.type === "fixed" ? `fixed(${s.size})` : s.name && (s.type === "record" || s.type === "enum") ? `${s.type} ${s.name}` : s.type;
  return s.logicalType ? `${base} (${s.logicalType})` : base;
}
