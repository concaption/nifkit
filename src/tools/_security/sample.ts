// Sample photo for the "Try a sample file" buttons on exif-viewer and exif-remover:
// a canvas JPEG with a hand-built EXIF block (camera, date, orientation, GPS), so the
// tools have real metadata to show and strip. Everything is generated in the browser.

type Entry = { tag: number; type: 2 | 3 | 4 | 5; count: number; data: number[] };

const ascii = (tag: number, s: string): Entry => {
  const b = [...new TextEncoder().encode(s), 0];
  return { tag, type: 2, count: b.length, data: b };
};
const short = (tag: number, v: number): Entry => ({ tag, type: 3, count: 1, data: [v & 255, v >> 8, 0, 0] });
const long = (tag: number, v: number): Entry => ({ tag, type: 4, count: 1, data: [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] });
const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
const rationals = (tag: number, pairs: [number, number][]): Entry => ({ tag, type: 5, count: pairs.length, data: pairs.flatMap(([n, d]) => [...u32(n), ...u32(d)]) });

/** Degrees to EXIF deg/min/sec rationals. */
function dms(v: number): [number, number][] {
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = Math.round(((a - d) * 60 - m) * 60 * 100);
  return [
    [d, 1],
    [m, 1],
    [s, 100],
  ];
}

/** Write one IFD at `start` (offsets are from the TIFF header). Returns bytes and where it ends. */
function ifd(entries: Entry[], start: number): number[] {
  const out: number[] = [entries.length & 255, entries.length >> 8];
  let data = start + 2 + entries.length * 12 + 4;
  const tail: number[] = [];
  for (const e of entries) {
    out.push(e.tag & 255, e.tag >> 8, e.type, 0, ...u32(e.count));
    if (e.data.length <= 4) out.push(...e.data, ...Array(4 - e.data.length).fill(0));
    else {
      out.push(...u32(data + tail.length));
      tail.push(...e.data);
      if (tail.length % 2) tail.push(0);
    }
  }
  out.push(0, 0, 0, 0);
  return [...out, ...tail];
}

function exifSegment(): Uint8Array {
  const lat = 48.8584, // Eiffel Tower
    lon = 2.2945;
  const gpsEntries = [ascii(1, lat >= 0 ? "N" : "S"), rationals(2, dms(lat)), ascii(3, lon >= 0 ? "E" : "W"), rationals(4, dms(lon))];
  // IFD0 first (fixed size), GPS IFD after it.
  const base = (gpsOffset: number) => [ascii(0x010f, "Nifkit"), ascii(0x0110, "Sample Camera X100"), short(0x0112, 1), ascii(0x0131, "Nifkit sample"), ascii(0x0132, "2026:06:14 18:42:07"), ascii(0x013b, "Ada Lovelace"), long(0x8825, gpsOffset)];
  const ifd0 = ifd(base(0), 8);
  const gpsOffset = 8 + ifd0.length;
  const tiff = [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, ...ifd(base(gpsOffset), 8), ...ifd(gpsEntries, gpsOffset)];
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]; // "Exif\0\0"
  const len = payload.length + 2;
  return new Uint8Array([0xff, 0xe1, len >> 8, len & 255, ...payload]);
}

export async function samplePhoto(): Promise<File> {
  const cv = document.createElement("canvas");
  cv.width = 640;
  cv.height = 420;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 420);
  sky.addColorStop(0, "#7dc3f0");
  sky.addColorStop(1, "#f6d7a7");
  g.fillStyle = sky;
  g.fillRect(0, 0, 640, 420);
  g.fillStyle = "#3d4b5c";
  g.beginPath();
  g.moveTo(320, 60);
  g.lineTo(400, 360);
  g.lineTo(240, 360);
  g.closePath();
  g.fill();
  g.fillStyle = "#6b8f4e";
  g.fillRect(0, 360, 640, 60);
  g.fillStyle = "#ffffff";
  g.font = "600 22px system-ui, sans-serif";
  g.fillText("Nifkit sample photo", 20, 36);
  const jpeg = new Uint8Array(await (await new Promise<Blob>((r) => cv.toBlob((b) => r(b!), "image/jpeg", 0.9))).arrayBuffer());
  // Insert APP1 right after SOI (FFD8). Canvas output has only APP0/JFIF, so this is the only EXIF block.
  const seg = exifSegment();
  const out = new Uint8Array(jpeg.length + seg.length);
  out.set(jpeg.subarray(0, 2));
  out.set(seg, 2);
  out.set(jpeg.subarray(2), 2 + seg.length);
  return new File([out], "sample-photo.jpg", { type: "image/jpeg", lastModified: Date.now() });
}
