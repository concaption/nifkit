// Minimal ICO writer: PNG-compressed entries (supported by every browser and Windows Vista onwards).
// Pure, so it runs in node tests.

export type IcoEntry = { size: number; png: Uint8Array };

/** Pack PNG images into one .ico file. Sizes up to 256 (256 is written as 0, per the format). */
export function buildIco(entries: IcoEntry[]): Uint8Array {
  const head = 6 + 16 * entries.length;
  const total = head + entries.reduce((a, e) => a + e.png.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0, true); // reserved
  v.setUint16(2, 1, true); // type: icon
  v.setUint16(4, entries.length, true);
  let offset = head;
  entries.forEach((e, i) => {
    const p = 6 + i * 16;
    const s = e.size >= 256 ? 0 : e.size;
    v.setUint8(p, s); // width
    v.setUint8(p + 1, s); // height
    v.setUint8(p + 2, 0); // palette
    v.setUint8(p + 3, 0); // reserved
    v.setUint16(p + 4, 1, true); // colour planes
    v.setUint16(p + 6, 32, true); // bits per pixel
    v.setUint32(p + 8, e.png.length, true);
    v.setUint32(p + 12, offset, true);
    out.set(e.png, offset);
    offset += e.png.length;
  });
  return out;
}

/** Read back the directory (used by tests and to sanity-check output). */
export function readIcoDir(buf: Uint8Array): { size: number; bytes: number; offset: number }[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (v.getUint16(0, true) !== 0 || v.getUint16(2, true) !== 1) throw new Error("not an ico");
  const n = v.getUint16(4, true);
  return Array.from({ length: n }, (_, i) => {
    const p = 6 + i * 16;
    return { size: v.getUint8(p) || 256, bytes: v.getUint32(p + 8, true), offset: v.getUint32(p + 12, true) };
  });
}
