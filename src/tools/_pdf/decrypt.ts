// Removes the standard password security handler from a PDF (RC4 40/128, AES-128, AES-256 R5/R6).
// pdf-lib cannot decrypt, so we parse with its low-level parser, hold back encrypted object
// streams, derive the file key, decrypt every string and stream, then re-serialise.
import { aesDecrypt, aesEncryptNoPad, concat, md5, rc4, sha } from "./crypto";

const PAD = [0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a];

type Method = "None" | "RC4" | "AESV2" | "AESV3";
type Handler = { key: Uint8Array; stm: Method; str: Method; encryptMetadata: boolean };

export class PasswordError extends Error {}
export class UnsupportedEncryptionError extends Error {}

const eq = (a: Uint8Array, b: Uint8Array, n = a.length) => {
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
};
const latin1 = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 255);
const padPw = (pw: Uint8Array) => concat(pw.slice(0, 32), PAD).slice(0, 32);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lib = any;

function bytesOf(lib: Lib, o: unknown): Uint8Array | null {
  if (o instanceof lib.PDFString || o instanceof lib.PDFHexString) return (o as { asBytes(): Uint8Array }).asBytes();
  return null;
}

async function hash2B(pw: Uint8Array, salt: Uint8Array, udata: Uint8Array, r6: boolean) {
  let k = await sha("SHA-256", concat(pw, salt, udata));
  if (!r6) return k;
  let e = new Uint8Array(0);
  let i = 0;
  while (i < 64 || e[e.length - 1] > i - 32) {
    const unit = concat(pw, k, udata);
    const k1 = new Uint8Array(unit.length * 64);
    for (let j = 0; j < 64; j++) k1.set(unit, j * unit.length);
    e = await aesEncryptNoPad(k.slice(0, 16), k.slice(16, 32), k1);
    let sum = 0;
    for (let j = 0; j < 16; j++) sum += e[j];
    const m = sum % 3;
    k = await sha(m === 0 ? "SHA-256" : m === 1 ? "SHA-384" : "SHA-512", e);
    i++;
  }
  return k.slice(0, 32);
}

async function buildHandler(lib: Lib, enc: Lib, id0: Uint8Array, password: string): Promise<Handler> {
  const N = (k: string) => lib.PDFName.of(k);
  const num = (k: string, d: number) => {
    const v = enc.lookup(N(k));
    return v instanceof lib.PDFNumber ? v.asNumber() : d;
  };
  const filter = enc.lookup(N("Filter"));
  if (filter && filter !== N("Standard")) throw new UnsupportedEncryptionError("filter");
  const V = num("V", 0),
    R = num("R", 2),
    P = num("P", 0);
  const O = bytesOf(lib, enc.lookup(N("O")));
  const U = bytesOf(lib, enc.lookup(N("U")));
  if (!O || !U) throw new UnsupportedEncryptionError("ou");
  const em = enc.lookup(N("EncryptMetadata"));
  const encryptMetadata = !(em instanceof lib.PDFBool && em.asBoolean() === false);

  let stm: Method = "RC4",
    str: Method = "RC4";
  if (V >= 4) {
    const cf = enc.lookup(N("CF"));
    const methodOf = (nameKey: string): Method => {
      const name = enc.lookup(N(nameKey));
      if (!name || name === N("Identity")) return "None";
      const d = cf?.lookup(name);
      const cfm = d?.lookup(N("CFM"));
      if (cfm === N("AESV2")) return "AESV2";
      if (cfm === N("AESV3")) return "AESV3";
      if (cfm === N("None")) return "None";
      return "RC4";
    };
    stm = methodOf("StmF");
    str = methodOf("StrF");
  }

  if (R >= 5) {
    const r6 = R >= 6;
    const pw = new TextEncoder().encode(password).slice(0, 127);
    const OE = bytesOf(lib, enc.lookup(N("OE")));
    const UE = bytesOf(lib, enc.lookup(N("UE")));
    if (!OE || !UE) throw new UnsupportedEncryptionError("oe");
    const zero = new Uint8Array(16);
    let key: Uint8Array | null = null;
    if (eq(await hash2B(pw, U.slice(32, 40), new Uint8Array(0), r6), U, 32)) {
      key = await aesDecrypt(await hash2B(pw, U.slice(40, 48), new Uint8Array(0), r6), zero, UE.slice(0, 32), false);
    } else if (eq(await hash2B(pw, O.slice(32, 40), U.slice(0, 48), r6), O, 32)) {
      key = await aesDecrypt(await hash2B(pw, O.slice(40, 48), U.slice(0, 48), r6), zero, OE.slice(0, 32), false);
    }
    if (!key) throw new PasswordError();
    return { key, stm, str, encryptMetadata };
  }

  const n = R === 2 ? 5 : Math.max(5, Math.min(16, num("Length", 40) / 8));
  const pBytes = new Uint8Array(4);
  new DataView(pBytes.buffer).setUint32(0, P >>> 0, true);
  const fileKey = (padded: Uint8Array) => {
    let h = md5(concat(padded, O.slice(0, 32), pBytes, id0, R >= 4 && !encryptMetadata ? [255, 255, 255, 255] : []));
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h.slice(0, n));
    return h.slice(0, n);
  };
  const isUserKey = (key: Uint8Array) => {
    if (R === 2) return eq(rc4(key, Uint8Array.from(PAD)), U, 32);
    let x = rc4(key, md5(concat(PAD, id0)));
    for (let i = 1; i <= 19; i++)
      x = rc4(
        key.map((b) => b ^ i),
        x,
      );
    return eq(x, U, 16);
  };
  const pw = latin1(password);
  let key = fileKey(padPw(pw));
  if (!isUserKey(key)) {
    // Try it as the owner password: recover the user password from O.
    let h = md5(padPw(pw));
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h);
    const ok = h.slice(0, n);
    let x: Uint8Array = O.slice(0, 32);
    if (R === 2) x = rc4(ok, x);
    else
      for (let i = 19; i >= 0; i--)
        x = rc4(
          ok.map((b) => b ^ i),
          x,
        );
    key = fileKey(x);
    if (!isUserKey(key)) throw new PasswordError();
  }
  return { key, stm, str, encryptMetadata };
}

async function decryptData(h: Handler, method: Method, num: number, gen: number, data: Uint8Array) {
  if (method === "None") return data;
  let key = h.key;
  if (method !== "AESV3") {
    const extra = [num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255];
    key = md5(concat(h.key, extra, method === "AESV2" ? [0x73, 0x41, 0x6c, 0x54] : [])).slice(0, Math.min(h.key.length + 5, 16));
  }
  if (method === "RC4") return rc4(key, data);
  if (data.length < 16) return new Uint8Array(0);
  return aesDecrypt(key, data.subarray(0, 16), data.subarray(16));
}

/** True if the bytes declare an /Encrypt dictionary in a trailer or xref stream. */
export function looksEncrypted(bytes: Uint8Array) {
  const tail = bytes.subarray(Math.max(0, bytes.length - 4096));
  const s = new TextDecoder("latin1").decode(tail);
  if (/\/Encrypt\s/.test(s)) return true;
  // Xref-stream files may keep /Encrypt further up; do a full scan only when cheap.
  if (bytes.length < 40_000_000) return /\/Encrypt\s*\d+\s+\d+\s+R/.test(new TextDecoder("latin1").decode(bytes));
  return false;
}

/**
 * Decrypt a PDF with the given password (empty for owner-password-only files).
 * Throws PasswordError if the password is wrong.
 */
export async function decryptPdf(bytes: Uint8Array, password = ""): Promise<Uint8Array> {
  const lib: Lib = await import("pdf-lib");
  const held: { ref: Lib; stream: Lib }[] = [];
  let lastRef: Lib = null;
  const OSP = lib.PDFObjectStreamParser;
  const origFor = OSP.forStream;
  const proto = lib.PDFParser.prototype;
  const origHeader = proto.parseIndirectObjectHeader;
  proto.parseIndirectObjectHeader = function (this: unknown) {
    lastRef = origHeader.call(this);
    return lastRef;
  };
  OSP.forStream = (stream: Lib) => {
    held.push({ ref: lastRef, stream });
    return { parseIntoContext: async () => undefined };
  };
  let context: Lib;
  try {
    context = await lib.PDFParser.forBytesWithOptions(bytes, 200, false, false).parseDocument();
  } finally {
    OSP.forStream = origFor;
    proto.parseIndirectObjectHeader = origHeader;
  }
  const N = (k: string) => lib.PDFName.of(k);
  const encRef = context.trailerInfo.Encrypt;
  const enc = encRef ? context.lookup(encRef) : null;
  if (!enc) {
    // Not encrypted after all: parse object streams normally and return as is.
    return bytes;
  }
  const idArr = context.trailerInfo.ID ? context.lookup(context.trailerInfo.ID) : null;
  const id0 = (idArr && bytesOf(lib, idArr.lookup ? idArr.lookup(0) : null)) || new Uint8Array(0);
  const h = await buildHandler(lib, enc, id0, password);

  const before = new Set<string>(context.enumerateIndirectObjects().map(([r]: [Lib]) => r.toString()));
  for (const { ref, stream } of held) {
    const data = await decryptData(h, h.stm, ref?.objectNumber ?? 0, ref?.generationNumber ?? 0, stream.contents);
    await origFor.call(OSP, lib.PDFRawStream.of(stream.dict, data), false).parseIntoContext();
  }
  const fromObjStm = new Set<string>(
    context
      .enumerateIndirectObjects()
      .map(([r]: [Lib]) => r.toString())
      .filter((k: string) => !before.has(k)),
  );

  const walk = async (o: Lib, num: number, gen: number): Promise<Lib> => {
    if (o instanceof lib.PDFString || o instanceof lib.PDFHexString) {
      const d = await decryptData(h, h.str, num, gen, o.asBytes());
      return lib.PDFHexString.of(Array.from(d, (b) => b.toString(16).padStart(2, "0")).join(""));
    }
    if (o instanceof lib.PDFDict) {
      for (const [k, v] of o.entries()) {
        const nv = await walk(v, num, gen);
        if (nv !== v) o.set(k, nv);
      }
      return o;
    }
    if (o instanceof lib.PDFArray) {
      for (let i = 0; i < o.size(); i++) {
        const v = o.get(i);
        const nv = await walk(v, num, gen);
        if (nv !== v) o.set(i, nv);
      }
    }
    return o;
  };

  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    const key = ref.toString();
    if (key === encRef?.toString?.() || fromObjStm.has(key)) continue;
    const { objectNumber: num, generationNumber: gen } = ref;
    if (obj instanceof lib.PDFRawStream) {
      await walk(obj.dict, num, gen);
      const type = obj.dict.lookup(N("Type"));
      if (type === N("XRef")) continue;
      if (type === N("Metadata") && !h.encryptMetadata) continue;
      const data = await decryptData(h, h.stm, num, gen, obj.contents);
      context.assign(ref, lib.PDFRawStream.of(obj.dict, data));
    } else {
      await walk(obj, num, gen);
    }
  }

  if (encRef instanceof lib.PDFRef) context.delete(encRef);
  context.trailerInfo.Encrypt = undefined;
  return lib.PDFWriter.forContext(context, 200).serializeToBuffer();
}
