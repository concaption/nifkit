// Android binary XML (AXML) decoder, as found in AndroidManifest.xml inside an APK.
// Format: frameworks/base/libs/androidfw/include/androidfw/ResourceTypes.h.

export type XNode = { name: string; attrs: { name: string; ns: string | null; value: string; raw: number; type: number }[]; children: XNode[]; text?: string };

const ANDROID_NS = "http://schemas.android.com/apk/res/android";

function readPool(dv: DataView, b: Uint8Array, off: number) {
  const count = dv.getUint32(off + 8, true);
  const flags = dv.getUint32(off + 16, true);
  const stringsStart = dv.getUint32(off + 20, true);
  const headerSize = dv.getUint16(off + 2, true);
  const utf8 = !!(flags & 0x100);
  const out: string[] = [];
  const dec8 = new TextDecoder("utf-8");
  for (let i = 0; i < count; i++) {
    let p = off + stringsStart + dv.getUint32(off + headerSize + i * 4, true);
    try {
      if (utf8) {
        // utf-16 length, then utf-8 byte length, each 1 or 2 bytes.
        p += b[p] & 0x80 ? 2 : 1;
        let len = b[p];
        if (len & 0x80) (len = ((len & 0x7f) << 8) | b[p + 1]), (p += 2);
        else p += 1;
        out.push(dec8.decode(b.subarray(p, p + len)));
      } else {
        let len = dv.getUint16(p, true);
        if (len & 0x8000) (len = ((len & 0x7fff) << 16) | dv.getUint16(p + 2, true)), (p += 4);
        else p += 2;
        let s = "";
        for (let k = 0; k < len; k++) s += String.fromCharCode(dv.getUint16(p + k * 2, true));
        out.push(s);
      }
    } catch {
      out.push("");
    }
  }
  return out;
}

const UNITS = ["px", "dp", "sp", "pt", "in", "mm"];
const RADIX = [1 / (1 << 8), 1 / (1 << 15), 1 / (1 << 23), 1 / (1 << 31)];
function complex(data: number, fraction: boolean) {
  const mant = (data >> 8) * RADIX[(data >> 4) & 3];
  const v = Math.round(mant * 1000) / 1000;
  return fraction ? `${v * 100}${data & 0xf ? "%p" : "%"}` : `${v}${UNITS[data & 0xf] ?? ""}`;
}

function value(type: number, data: number, strings: string[], raw: number) {
  if (raw !== 0xffffffff && strings[raw] !== undefined) return strings[raw];
  switch (type) {
    case 0x01:
      return `@0x${(data >>> 0).toString(16).padStart(8, "0")}`;
    case 0x02:
      return `?0x${(data >>> 0).toString(16).padStart(8, "0")}`;
    case 0x03:
      return strings[data] ?? "";
    case 0x04:
      return String(new Float32Array(new Uint32Array([data]).buffer)[0]);
    case 0x05:
      return complex(data, false);
    case 0x06:
      return complex(data, true);
    case 0x10:
      return String(data | 0);
    case 0x11:
      return `0x${(data >>> 0).toString(16)}`;
    case 0x12:
      return data ? "true" : "false";
    case 0x1c:
    case 0x1d:
    case 0x1e:
    case 0x1f:
      return `#${(data >>> 0).toString(16).padStart(8, "0")}`;
    case 0x00:
      return "";
  }
  return `0x${(data >>> 0).toString(16)}`;
}

export function decodeAxml(buf: Uint8Array): XNode {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint16(0, true) !== 0x0003) throw new Error("not-axml");
  let strings: string[] = [];
  let resIds: number[] = [];
  const nsPrefix = new Map<string, string>();
  const root: XNode = { name: "#root", attrs: [], children: [] };
  const stack: XNode[] = [root];
  let p = dv.getUint16(2, true);
  const end = Math.min(buf.length, dv.getUint32(4, true));
  while (p + 8 <= end) {
    const type = dv.getUint16(p, true);
    const size = dv.getUint32(p + 4, true);
    if (size < 8) break;
    if (type === 0x0001) strings = readPool(dv, buf, p);
    else if (type === 0x0180) {
      resIds = [];
      for (let i = p + 8; i < p + size; i += 4) resIds.push(dv.getUint32(i, true));
    } else if (type === 0x0100) {
      const prefix = strings[dv.getUint32(p + 16, true)];
      const uri = strings[dv.getUint32(p + 20, true)];
      if (uri) nsPrefix.set(uri, prefix ?? "ns");
    } else if (type === 0x0102) {
      const ext = p + 16;
      const name = strings[dv.getUint32(ext + 4, true)] ?? "?";
      const attrStart = dv.getUint16(ext + 8, true);
      const attrSize = dv.getUint16(ext + 10, true) || 20;
      const count = dv.getUint16(ext + 12, true);
      const node: XNode = { name, attrs: [], children: [] };
      for (let i = 0; i < count; i++) {
        const a = ext + attrStart + i * attrSize;
        const nsI = dv.getUint32(a, true);
        const nameI = dv.getUint32(a + 4, true);
        const raw = dv.getUint32(a + 8, true);
        const vType = buf[a + 15];
        const data = dv.getUint32(a + 16, true);
        let aName = strings[nameI] ?? "";
        if (!aName && resIds[nameI]) aName = `attr_0x${resIds[nameI].toString(16)}`;
        node.attrs.push({ name: aName, ns: nsI === 0xffffffff ? null : strings[nsI] ?? null, value: value(vType, data, strings, raw), raw: data, type: vType });
      }
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else if (type === 0x0103) {
      if (stack.length > 1) stack.pop();
    } else if (type === 0x0104) {
      const txt = strings[dv.getUint32(p + 16, true)];
      if (txt?.trim()) stack[stack.length - 1].children.push({ name: "#text", attrs: [], children: [], text: txt });
    }
    p += size;
  }
  const top = root.children.find((n) => n.name !== "#text");
  if (!top) throw new Error("empty");
  (top as XNode & { ns?: Map<string, string> }).ns = nsPrefix;
  return top;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function toXml(root: XNode) {
  const ns = (root as XNode & { ns?: Map<string, string> }).ns ?? new Map([[ANDROID_NS, "android"]]);
  const prefix = (uri: string | null) => (uri ? `${ns.get(uri) ?? "ns"}:` : "");
  const lines = ['<?xml version="1.0" encoding="utf-8"?>'];
  const walk = (n: XNode, depth: number, isRoot: boolean) => {
    const ind = "    ".repeat(depth);
    if (n.name === "#text") return lines.push(ind + esc(n.text ?? ""));
    const attrs = [...(isRoot ? [...ns].map(([u, p]) => `xmlns:${p}="${esc(u)}"`) : []), ...n.attrs.map((a) => `${prefix(a.ns)}${a.name}="${esc(a.value)}"`)];
    const open = attrs.length > 1 ? `${ind}<${n.name}\n${attrs.map((a) => `${ind}    ${a}`).join("\n")}` : `${ind}<${n.name}${attrs.length ? " " + attrs[0] : ""}`;
    if (!n.children.length) return lines.push(`${open} />`);
    lines.push(`${open}>`);
    n.children.forEach((ch) => walk(ch, depth + 1, false));
    lines.push(`${ind}</${n.name}>`);
  };
  walk(root, 0, true);
  return lines.join("\n");
}

/** android:xxx attribute (or plain xxx) of a node. */
export function attr(n: XNode, name: string) {
  return n.attrs.find((a) => a.name === name && (a.ns === ANDROID_NS || a.ns === null))?.value ?? n.attrs.find((a) => a.name === name)?.value;
}
export function all(n: XNode, name: string): XNode[] {
  const out: XNode[] = [];
  const walk = (x: XNode) => {
    if (x.name === name) out.push(x);
    x.children.forEach(walk);
  };
  walk(n);
  return out;
}
