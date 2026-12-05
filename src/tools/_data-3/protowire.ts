// Protocol Buffers wire format helpers: read hex / base64 input and decode messages without a schema.

/** Bytes from hex ("0a 03 41..."), base64 / base64url, or a C-style escaped string. Returns null if it is none of these. */
export function textToBytes(s: string): Uint8Array | null {
  const t = s.trim();
  if (!t) return null;
  const hex = t.replace(/0x/gi, "").replace(/[\s,:]+/g, "");
  if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) return Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  const b64 = t.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    try {
      const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="));
      return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    } catch {
      return null;
    }
  }
  if (/\\x[0-9a-fA-F]{2}|\\[0-7]{3}/.test(t)) {
    const out: number[] = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "\\" && t[i + 1] === "x") {
        out.push(parseInt(t.slice(i + 2, i + 4), 16));
        i += 3;
      } else if (t[i] === "\\" && /[0-7]{3}/.test(t.slice(i + 1, i + 4))) {
        out.push(parseInt(t.slice(i + 1, i + 4), 8));
        i += 3;
      } else if (t[i] === "\\" && t[i + 1] === "n") {
        out.push(10);
        i++;
      } else if (t[i] === "\\" && t[i + 1] === "\\") {
        out.push(92);
        i++;
      } else out.push(...new TextEncoder().encode(t[i]));
    }
    return Uint8Array.from(out);
  }
  return null;
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(" ");

class Reader {
  pos = 0;
  constructor(
    public b: Uint8Array,
    public end = b.length,
  ) {}
  varint(): bigint {
    let r = BigInt(0);
    let shift = BigInt(0);
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.end) throw new Error("truncated varint");
      const x = this.b[this.pos++];
      r |= BigInt(x & 0x7f) << shift;
      if (!(x & 0x80)) return r;
      shift += BigInt(7);
    }
    throw new Error("varint too long");
  }
}

const big = (v: bigint): number | string => (v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString());

type Field = Record<string, unknown>;

/** Decode a message with no schema. Each field number maps to its value (or an array when repeated). */
export function decodeRaw(b: Uint8Array, depth = 0): Field {
  const r = new Reader(b);
  const out: Field = {};
  const put = (k: string, v: unknown) => {
    if (k in out) out[k] = Array.isArray(out[k]) && (out[k] as unknown[] & { _rep?: boolean })._rep ? [...(out[k] as unknown[]), v] : mark([out[k], v]);
    else out[k] = v;
  };
  while (r.pos < b.length) {
    const key = r.varint();
    const field = Number(key >> BigInt(3));
    const wire = Number(key & BigInt(7));
    if (!field) throw new Error("field number 0");
    switch (wire) {
      case 0: {
        const v = r.varint();
        const signed = v >= BigInt(2) ** BigInt(63) ? v - BigInt(2) ** BigInt(64) : v;
        // Show the zigzag value too when it differs (sint32 / sint64).
        put(String(field), big(signed < BigInt(0) ? signed : v) as unknown);
        break;
      }
      case 1: {
        if (r.pos + 8 > b.length) throw new Error("truncated fixed64");
        const dv = new DataView(b.buffer, b.byteOffset + r.pos, 8);
        const d = dv.getFloat64(0, true);
        const i = dv.getBigUint64(0, true);
        put(String(field), Number.isFinite(d) && Math.abs(d) > 1e-300 && Math.abs(d) < 1e300 && !Number.isInteger(d) ? d : big(i));
        r.pos += 8;
        break;
      }
      case 2: {
        const len = Number(r.varint());
        if (r.pos + len > b.length) throw new Error("truncated length-delimited field");
        const slice = b.subarray(r.pos, r.pos + len);
        r.pos += len;
        put(String(field), guess(slice, depth));
        break;
      }
      case 5: {
        if (r.pos + 4 > b.length) throw new Error("truncated fixed32");
        const dv = new DataView(b.buffer, b.byteOffset + r.pos, 4);
        const f = dv.getFloat32(0, true);
        put(String(field), Number.isFinite(f) && !Number.isInteger(f) && Math.abs(f) > 1e-30 && Math.abs(f) < 1e30 ? Math.round(f * 1e6) / 1e6 : dv.getUint32(0, true));
        r.pos += 4;
        break;
      }
      default:
        throw new Error(`unsupported wire type ${wire}`);
    }
  }
  return out;
}

function mark(a: unknown[]) {
  Object.defineProperty(a, "_rep", { value: true, enumerable: false });
  return a;
}

/** A length-delimited field may be a string, a nested message or raw bytes. */
function guess(s: Uint8Array, depth: number): unknown {
  if (!s.length) return "";
  try {
    const str = new TextDecoder("utf-8", { fatal: true }).decode(s);
    // eslint-disable-next-line no-control-regex
    if (!/[\u0000-\u0008\u000e-\u001f]/.test(str)) return str;
  } catch {
    /* not text */
  }
  if (depth < 32)
    try {
      return decodeRaw(s, depth + 1);
    } catch {
      /* not a message */
    }
  return `0x${Array.from(s, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Split a stream of length-prefixed messages. */
export function splitDelimited(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  const r = new Reader(b);
  while (r.pos < b.length) {
    const len = Number(r.varint());
    if (r.pos + len > b.length) throw new Error("truncated message in stream");
    out.push(b.subarray(r.pos, r.pos + len));
    r.pos += len;
  }
  return out;
}
