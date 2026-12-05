// Identify a file by its first bytes (magic numbers), with a text fallback.
// Read at least SNIFF_BYTES from the start of the file before calling detect().

export const SNIFF_BYTES = 40_000;

export type Category = "image" | "video" | "audio" | "document" | "archive" | "font" | "executable" | "code" | "text" | "data" | "other";
export type Detected = { label: string; mime: string; ext: string[]; category: Category; text?: boolean; encoding?: string };

const at = (b: Uint8Array, off: number, sig: (number | null)[]) => {
  if (b.length < off + sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (sig[i] !== null && b[off + i] !== sig[i]) return false;
  return true;
};
const str = (b: Uint8Array, off: number, s: string) => at(b, off, Array.from(s, (ch) => ch.charCodeAt(0)));
const ascii = (b: Uint8Array, off: number, len: number) => String.fromCharCode(...b.subarray(off, off + len));
const has = (b: Uint8Array, s: string, limit = b.length) => {
  const hay = ascii(b, 0, Math.min(limit, b.length));
  return hay.includes(s);
};
const u32 = (b: Uint8Array, off: number) => ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
const d = (label: string, mime: string, ext: string[], category: Category): Detected => ({ label, mime, ext, category });

function zipKind(b: Uint8Array): Detected {
  // The first local file name starts at offset 30.
  const n = b[26] | (b[27] << 8);
  const first = ascii(b, 30, Math.min(n, 100));
  if (first === "mimetype") {
    const mt = ascii(b, 38, 80);
    if (mt.startsWith("application/epub+zip")) return d("EPUB e-book", "application/epub+zip", ["epub"], "document");
    if (mt.startsWith("application/vnd.oasis.opendocument.text")) return d("OpenDocument text", "application/vnd.oasis.opendocument.text", ["odt"], "document");
    if (mt.startsWith("application/vnd.oasis.opendocument.spreadsheet")) return d("OpenDocument spreadsheet", "application/vnd.oasis.opendocument.spreadsheet", ["ods"], "document");
    if (mt.startsWith("application/vnd.oasis.opendocument.presentation")) return d("OpenDocument presentation", "application/vnd.oasis.opendocument.presentation", ["odp"], "document");
  }
  if (has(b, "[Content_Types].xml") || first.startsWith("word/") || first.startsWith("xl/") || first.startsWith("ppt/") || first.startsWith("_rels/")) {
    if (has(b, "word/")) return d("Word document (DOCX)", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ["docx"], "document");
    if (has(b, "xl/")) return d("Excel workbook (XLSX)", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ["xlsx"], "document");
    if (has(b, "ppt/")) return d("PowerPoint presentation (PPTX)", "application/vnd.openxmlformats-officedocument.presentationml.presentation", ["pptx"], "document");
    if (has(b, "visio/")) return d("Visio drawing (VSDX)", "application/vnd.ms-visio.drawing", ["vsdx"], "document");
    return d("Office Open XML document", "application/zip", ["docx", "xlsx", "pptx"], "document");
  }
  if (has(b, "AndroidManifest.xml")) return d("Android package (APK)", "application/vnd.android.package-archive", ["apk"], "executable");
  if (has(b, "META-INF/MANIFEST.MF") || first.startsWith("META-INF/")) return d("Java archive (JAR)", "application/java-archive", ["jar"], "executable");
  if (has(b, "doc.kml")) return d("Google Earth (KMZ)", "application/vnd.google-earth.kmz", ["kmz"], "data");
  if (has(b, "manifest.json") && has(b, "background")) return d("ZIP archive (possibly a browser extension)", "application/zip", ["zip", "crx"], "archive");
  return d("ZIP archive", "application/zip", ["zip"], "archive");
}

function ftyp(b: Uint8Array): Detected | null {
  if (!str(b, 4, "ftyp")) return null;
  const brand = ascii(b, 8, 4);
  const brands = ascii(b, 8, Math.min(64, Math.max(0, u32(b, 0) - 8)));
  if (/avif|avis/.test(brand)) return d("AVIF image", "image/avif", ["avif"], "image");
  if (/heic|heix|hevc|hevx|heim|heis/.test(brand)) return d("HEIC image", "image/heic", ["heic"], "image");
  if (/mif1|msf1/.test(brand)) return brands.includes("avif") ? d("AVIF image", "image/avif", ["avif"], "image") : d("HEIF image", "image/heif", ["heif", "heic"], "image");
  if (brand === "crx ") return d("Canon RAW 3 (CR3)", "image/x-canon-cr3", ["cr3"], "image");
  if (brand === "qt  ") return d("QuickTime movie", "video/quicktime", ["mov"], "video");
  if (brand.startsWith("3g2")) return d("3GPP2 video", "video/3gpp2", ["3g2"], "video");
  if (brand.startsWith("3gp")) return d("3GPP video", "video/3gpp", ["3gp"], "video");
  if (brand === "M4A " || brand === "M4B ") return d("MPEG-4 audio (M4A)", "audio/mp4", ["m4a", "m4b"], "audio");
  if (brand === "M4V " || brand === "M4VH" || brand === "M4VP") return d("MPEG-4 video (M4V)", "video/x-m4v", ["m4v"], "video");
  if (brand === "f4v ") return d("Flash MP4 video", "video/mp4", ["f4v"], "video");
  return d("MPEG-4 video", "video/mp4", ["mp4"], "video");
}

function binary(b: Uint8Array): Detected | null {
  if (at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return has(b, "acTL", 200) ? d("Animated PNG (APNG)", "image/apng", ["png", "apng"], "image") : d("PNG image", "image/png", ["png"], "image");
  if (at(b, 0, [0xff, 0xd8, 0xff])) return d("JPEG image", "image/jpeg", ["jpg", "jpeg"], "image");
  if (str(b, 0, "GIF87a") || str(b, 0, "GIF89a")) return d("GIF image", "image/gif", ["gif"], "image");
  if (str(b, 0, "RIFF")) {
    const k = ascii(b, 8, 4);
    if (k === "WEBP") return d("WebP image", "image/webp", ["webp"], "image");
    if (k === "WAVE") return d("WAV audio", "audio/wav", ["wav"], "audio");
    if (k === "AVI ") return d("AVI video", "video/x-msvideo", ["avi"], "video");
    if (k === "RMID") return d("RIFF MIDI", "audio/midi", ["rmi"], "audio");
    return d("RIFF container", "application/octet-stream", ["riff"], "data");
  }
  const f = ftyp(b);
  if (f) return f;
  if (str(b, 0, "%PDF-")) return d("PDF document", "application/pdf", ["pdf"], "document");
  if (at(b, 0, [0x50, 0x4b, 0x03, 0x04])) return zipKind(b);
  if (at(b, 0, [0x50, 0x4b, 0x05, 0x06]) || at(b, 0, [0x50, 0x4b, 0x07, 0x08])) return d("ZIP archive", "application/zip", ["zip"], "archive");
  if (str(b, 0, "Cr24")) return d("Chrome extension (CRX)", "application/x-chrome-extension", ["crx"], "archive");
  if (str(b, 0, "Rar!\x1a\x07")) return d("RAR archive", "application/vnd.rar", ["rar"], "archive");
  if (at(b, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return d("7-Zip archive", "application/x-7z-compressed", ["7z"], "archive");
  if (at(b, 0, [0x1f, 0x8b])) return d("Gzip compressed", "application/gzip", ["gz", "tgz"], "archive");
  if (str(b, 0, "BZh") && b[3] >= 0x31 && b[3] <= 0x39) return d("Bzip2 compressed", "application/x-bzip2", ["bz2"], "archive");
  if (at(b, 0, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return d("XZ compressed", "application/x-xz", ["xz"], "archive");
  if (at(b, 0, [0x28, 0xb5, 0x2f, 0xfd])) return d("Zstandard compressed", "application/zstd", ["zst"], "archive");
  if (at(b, 0, [0x04, 0x22, 0x4d, 0x18])) return d("LZ4 compressed", "application/x-lz4", ["lz4"], "archive");
  if (str(b, 257, "ustar")) return d("TAR archive", "application/x-tar", ["tar"], "archive");
  if (str(b, 0, "MSCF")) return d("Windows cabinet (CAB)", "application/vnd.ms-cab-compressed", ["cab"], "archive");
  if (str(b, 0, "!<arch>\ndebian")) return d("Debian package", "application/vnd.debian.binary-package", ["deb"], "archive");
  if (str(b, 0, "!<arch>")) return d("Unix ar archive", "application/x-archive", ["a", "ar"], "archive");
  if (at(b, 0, [0xed, 0xab, 0xee, 0xdb])) return d("RPM package", "application/x-rpm", ["rpm"], "archive");
  if (str(b, 0, "TKENC")) return d("Encrypted file (Nifkit)", "application/octet-stream", ["enc"], "data");
  if (str(b, 0, "ID3")) return d("MP3 audio", "audio/mpeg", ["mp3"], "audio");
  if (str(b, 0, "fLaC")) return d("FLAC audio", "audio/flac", ["flac"], "audio");
  if (str(b, 0, "OggS")) {
    if (has(b, "OpusHead", 200)) return d("Opus audio (Ogg)", "audio/ogg", ["opus", "ogg"], "audio");
    if (has(b, "theora", 200)) return d("Ogg video (Theora)", "video/ogg", ["ogv"], "video");
    return d("Ogg audio", "audio/ogg", ["ogg", "oga"], "audio");
  }
  if (str(b, 0, "MThd")) return d("MIDI", "audio/midi", ["mid", "midi"], "audio");
  if (str(b, 0, "FORM") && (str(b, 8, "AIFF") || str(b, 8, "AIFC"))) return d("AIFF audio", "audio/aiff", ["aiff", "aif"], "audio");
  if (str(b, 0, "AT&TFORM")) return d("DjVu document", "image/vnd.djvu", ["djvu"], "document");
  if (str(b, 0, "#!AMR")) return d("AMR audio", "audio/amr", ["amr"], "audio");
  if (at(b, 0, [0x1a, 0x45, 0xdf, 0xa3])) return has(b, "webm", 64) ? d("WebM video", "video/webm", ["webm"], "video") : d("Matroska video (MKV)", "video/x-matroska", ["mkv", "mka"], "video");
  if (str(b, 0, "FLV\x01")) return d("Flash video (FLV)", "video/x-flv", ["flv"], "video");
  if (b[0] === 0x47 && b[188] === 0x47 && b.length > 376 && b[376] === 0x47) return d("MPEG transport stream", "video/mp2t", ["ts", "m2ts"], "video");
  if (at(b, 0, [0x00, 0x00, 0x01, 0xba])) return d("MPEG program stream", "video/mpeg", ["mpg", "mpeg"], "video");
  if (at(b, 0, [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11])) return d("Windows Media (ASF/WMV/WMA)", "video/x-ms-asf", ["wmv", "wma", "asf"], "video");
  if (str(b, 0, "wOFF")) return d("WOFF font", "font/woff", ["woff"], "font");
  if (str(b, 0, "wOF2")) return d("WOFF2 font", "font/woff2", ["woff2"], "font");
  if (str(b, 0, "OTTO")) return d("OpenType font", "font/otf", ["otf"], "font");
  if (str(b, 0, "ttcf")) return d("TrueType collection", "font/collection", ["ttc"], "font");
  if (at(b, 0, [0x00, 0x01, 0x00, 0x00, 0x00])) return d("TrueType font", "font/ttf", ["ttf"], "font");
  if (at(b, 0, [0x7f, 0x45, 0x4c, 0x46])) return d("ELF executable (Linux/Unix)", "application/x-elf", ["", "so", "o"], "executable");
  if (str(b, 0, "MZ")) {
    const pe = b.length > 0x40 ? b[0x3c] | (b[0x3d] << 8) : 0;
    const isPe = pe > 0 && str(b, pe, "PE\0\0");
    const dll = isPe && b.length > pe + 23 && (b[pe + 23] & 0x20) !== 0;
    return d(dll ? "Windows DLL" : "Windows executable (EXE)", "application/vnd.microsoft.portable-executable", dll ? ["dll"] : ["exe", "dll", "sys"], "executable");
  }
  if (at(b, 0, [0xca, 0xfe, 0xba, 0xbe])) return u32(b, 4) < 40 ? d("Mach-O universal binary (macOS)", "application/x-mach-binary", [""], "executable") : d("Java class file", "application/java-vm", ["class"], "executable");
  if (at(b, 0, [0xfe, 0xed, 0xfa, 0xce]) || at(b, 0, [0xfe, 0xed, 0xfa, 0xcf]) || at(b, 0, [0xce, 0xfa, 0xed, 0xfe]) || at(b, 0, [0xcf, 0xfa, 0xed, 0xfe])) return d("Mach-O binary (macOS)", "application/x-mach-binary", ["", "dylib"], "executable");
  if (at(b, 0, [0x00, 0x61, 0x73, 0x6d])) return d("WebAssembly module", "application/wasm", ["wasm"], "executable");
  if (str(b, 0, "dex\n")) return d("Android Dalvik bytecode", "application/vnd.android.dex", ["dex"], "executable");
  if (at(b, 0, [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00])) return d("Windows shortcut (LNK)", "application/x-ms-shortcut", ["lnk"], "other");
  if (str(b, 0, "SQLite format 3\0")) return d("SQLite database", "application/vnd.sqlite3", ["sqlite", "db"], "data");
  if (str(b, 0, "PAR1")) return d("Apache Parquet", "application/vnd.apache.parquet", ["parquet"], "data");
  if (str(b, 0, "ARROW1")) return d("Apache Arrow", "application/vnd.apache.arrow.file", ["arrow"], "data");
  if (str(b, 0, "Obj\x01")) return d("Apache Avro", "application/avro", ["avro"], "data");
  if (at(b, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return d("Microsoft Office legacy (DOC/XLS/PPT/MSI)", "application/x-ole-storage", ["doc", "xls", "ppt", "msi", "msg"], "document");
  if (str(b, 0, "8BPS")) return d("Photoshop document (PSD)", "image/vnd.adobe.photoshop", ["psd"], "image");
  if (str(b, 0, "II*\0") || str(b, 0, "MM\0*")) return d("TIFF image", "image/tiff", ["tif", "tiff", "dng", "nef", "cr2", "arw"], "image");
  if (str(b, 0, "BM") && b.length > 14 && u32le(b, 2) > 0 && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return d("BMP image", "image/bmp", ["bmp"], "image");
  if (at(b, 0, [0x00, 0x00, 0x01, 0x00]) && b[4] > 0) return d("Windows icon (ICO)", "image/x-icon", ["ico"], "image");
  if (at(b, 0, [0x00, 0x00, 0x02, 0x00]) && b[4] > 0) return d("Windows cursor (CUR)", "image/x-icon", ["cur"], "image");
  if (at(b, 0, [0xff, 0x0a]) || at(b, 0, [0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20])) return d("JPEG XL image", "image/jxl", ["jxl"], "image");
  if (at(b, 0, [0x00, 0x00, 0x00, 0x0c, 0x6a, 0x50, 0x20, 0x20])) return d("JPEG 2000 image", "image/jp2", ["jp2"], "image");
  if (str(b, 0, "qoif")) return d("QOI image", "image/qoi", ["qoi"], "image");
  if (at(b, 0, [0x76, 0x2f, 0x31, 0x01])) return d("OpenEXR image", "image/x-exr", ["exr"], "image");
  if (str(b, 0, "gimp xcf")) return d("GIMP image (XCF)", "image/x-xcf", ["xcf"], "image");
  if (str(b, 128, "DICM")) return d("DICOM medical image", "application/dicom", ["dcm"], "image");
  if (str(b, 0, "glTF")) return d("glTF binary 3D model (GLB)", "model/gltf-binary", ["glb"], "data");
  if (str(b, 0, "BLENDER")) return d("Blender file", "application/x-blender", ["blend"], "data");
  if (str(b, 60, "BOOKMOBI")) return d("Mobipocket e-book", "application/x-mobipocket-ebook", ["mobi", "azw"], "document");
  if (str(b, 0, "%!PS")) return d("PostScript", "application/postscript", ["ps", "eps"], "document");
  if (at(b, 0, [0xc5, 0xd0, 0xd3, 0xc6])) return d("Encapsulated PostScript (EPS)", "application/postscript", ["eps"], "document");
  if (at(b, 0, [0xd4, 0xc3, 0xb2, 0xa1]) || at(b, 0, [0xa1, 0xb2, 0xc3, 0xd4])) return d("Packet capture (PCAP)", "application/vnd.tcpdump.pcap", ["pcap"], "data");
  if (at(b, 0, [0x0a, 0x0d, 0x0d, 0x0a])) return d("Packet capture (PCAPNG)", "application/x-pcapng", ["pcapng"], "data");
  if (str(b, 0, "d8:announce") || str(b, 0, "d13:announce")) return d("BitTorrent file", "application/x-bittorrent", ["torrent"], "data");
  if (str(b, 32769, "CD001")) return d("ISO disc image", "application/x-iso9660-image", ["iso"], "archive");
  if (str(b, 0, "koly")) return d("macOS disk image (DMG)", "application/x-apple-diskimage", ["dmg"], "archive");
  // MP3 without an ID3 tag: MPEG audio frame sync.
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) {
    if ((b[1] & 0xf6) === 0xf0) return d("AAC audio (ADTS)", "audio/aac", ["aac"], "audio");
    return d("MP3 audio", "audio/mpeg", ["mp3"], "audio");
  }
  return null;
}

function u32le(b: Uint8Array, off: number) {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

/** Text encoding from a BOM, or by checking whether the sample is valid UTF-8 without binary control bytes. */
export function textEncoding(b: Uint8Array): string | null {
  if (at(b, 0, [0xef, 0xbb, 0xbf])) return "UTF-8 (BOM)";
  if (at(b, 0, [0xff, 0xfe, 0x00, 0x00])) return "UTF-32 LE";
  if (at(b, 0, [0x00, 0x00, 0xfe, 0xff])) return "UTF-32 BE";
  if (at(b, 0, [0xff, 0xfe])) return "UTF-16 LE";
  if (at(b, 0, [0xfe, 0xff])) return "UTF-16 BE";
  if (!b.length) return null;
  let ctrl = 0;
  let high = false;
  for (let i = 0; i < b.length; i++) {
    const x = b[i];
    if (x === 0) return null;
    if (x < 9 || (x > 13 && x < 32 && x !== 27)) ctrl++;
    if (x > 127) high = true;
  }
  if (ctrl / b.length > 0.01) return null;
  if (!high) return "ASCII";
  // Drop up to 3 trailing bytes so a multi-byte character cut by the sample does not fail.
  let end = b.length;
  if (b.length >= SNIFF_BYTES) while (end > b.length - 4 && end > 0 && (b[end - 1] & 0xc0) === 0x80) end--;
  if (b.length >= SNIFF_BYTES && end > 0 && b[end - 1] >= 0xc0) end--;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, end));
    return "UTF-8";
  } catch {
    return "8-bit text (likely Windows-1252 or Latin-1)";
  }
}

function textKind(b: Uint8Array, enc: string, name: string): Detected {
  let s = "";
  try {
    const label = enc.startsWith("UTF-16 LE") ? "utf-16le" : enc.startsWith("UTF-16 BE") ? "utf-16be" : enc.startsWith("8-bit") ? "windows-1252" : "utf-8";
    s = new TextDecoder(label).decode(b.subarray(0, 8000));
  } catch {
    s = ascii(b, 0, 8000);
  }
  const t = s.replace(/^\uFEFF/, "").trimStart();
  const low = t.slice(0, 500).toLowerCase();
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const mk = (label: string, mime: string, e: string[], cat: Category = "text"): Detected => ({ label, mime, ext: e, category: cat, text: true, encoding: enc });
  if (low.startsWith("<?xml")) {
    if (low.includes("<svg")) return mk("SVG image", "image/svg+xml", ["svg"], "image");
    if (low.includes("<rss")) return mk("RSS feed", "application/rss+xml", ["rss", "xml"]);
    if (low.includes("<feed")) return mk("Atom feed", "application/atom+xml", ["atom", "xml"]);
    if (low.includes("<gpx")) return mk("GPX track", "application/gpx+xml", ["gpx"], "data");
    if (low.includes("<kml")) return mk("KML map data", "application/vnd.google-earth.kml+xml", ["kml"], "data");
    return mk("XML document", "application/xml", ["xml"]);
  }
  if (low.startsWith("<svg")) return mk("SVG image", "image/svg+xml", ["svg"], "image");
  if (low.startsWith("<!doctype html") || low.startsWith("<html") || /^<(head|body|meta|div|p|script)[\s>]/.test(low)) return mk("HTML document", "text/html", ["html", "htm"], "code");
  if (t.startsWith("{\\rtf")) return mk("Rich Text Format (RTF)", "application/rtf", ["rtf"], "document");
  if (t.startsWith("-----BEGIN ")) {
    const kind = /-----BEGIN ([A-Z0-9 ]+)-----/.exec(t)?.[1] ?? "";
    return mk(`PEM ${kind.toLowerCase() || "block"}`, "application/x-pem-file", ["pem", "crt", "key"], "data");
  }
  if (t.startsWith("BEGIN:VCARD")) return mk("vCard contact", "text/vcard", ["vcf"], "data");
  if (t.startsWith("BEGIN:VCALENDAR")) return mk("iCalendar", "text/calendar", ["ics"], "data");
  if (t.startsWith("#!")) {
    const line = t.split("\n")[0];
    if (/python/.test(line)) return mk("Python script", "text/x-python", ["py"], "code");
    if (/node|deno|bun/.test(line)) return mk("JavaScript script", "text/javascript", ["js", "mjs"], "code");
    if (/ruby/.test(line)) return mk("Ruby script", "text/x-ruby", ["rb"], "code");
    if (/perl/.test(line)) return mk("Perl script", "text/x-perl", ["pl"], "code");
    return mk("Shell script", "text/x-shellscript", ["sh"], "code");
  }
  if (t.startsWith("WEBVTT")) return mk("WebVTT subtitles", "text/vtt", ["vtt"]);
  if (/^1\r?\n\d\d:\d\d:\d\d,\d{3} --> /.test(t)) return mk("SRT subtitles", "application/x-subrip", ["srt"]);
  if (t.startsWith("%PDF")) return mk("PDF document", "application/pdf", ["pdf"], "document");
  if (/^[{[]/.test(t)) {
    try {
      if (b.length < SNIFF_BYTES) JSON.parse(t);
      else if (!/^[{[]\s*["{[\]\d-]/.test(t)) throw 0;
      return mk("JSON data", "application/json", ["json"], "data");
    } catch {
      /* not JSON */
    }
  }
  const lines = t.split(/\r?\n/).filter(Boolean).slice(0, 20);
  if (lines.length >= 2) {
    for (const sep of [",", "\t", ";"]) {
      const counts = lines.map((l) => l.split(sep).length - 1);
      if (counts[0] > 0 && counts.every((n) => n === counts[0])) return sep === "\t" ? mk("Tab-separated values (TSV)", "text/tab-separated-values", ["tsv"], "data") : mk("CSV data", "text/csv", ["csv"], "data");
    }
  }
  if (/^---\r?\n/.test(t) && ext !== "md") return mk("YAML document", "application/yaml", ["yaml", "yml"], "data");
  if (/^(#{1,6} |\* |- \[)/m.test(t) && /\[[^\]]+\]\([^)]+\)|^#{1,6} /m.test(t)) return mk("Markdown text", "text/markdown", ["md"]);
  if (/^\s*(import |from \S+ import |def |class \w+[:(])/m.test(t) && ext === "py") return mk("Python source", "text/x-python", ["py"], "code");
  if (/^\s*(import |export |const |let |function )/m.test(t) && /[;{}]/.test(t)) return mk("JavaScript / TypeScript source", "text/javascript", ["js", "ts", "mjs"], "code");
  if (/^\s*[.#]?[\w-]+\s*\{[^}]*:[^}]*\}/m.test(t) && /;\s*\}/.test(t)) return mk("CSS stylesheet", "text/css", ["css"], "code");
  if (/^\s*\[[^\]]+\]\s*$/m.test(t) && /^\s*[\w.-]+\s*=/m.test(t)) return mk("INI / TOML config", "text/plain", ["ini", "toml", "cfg"], "data");
  return mk("Plain text", "text/plain", ["txt"]);
}

/** `b` is the first bytes of the file (SNIFF_BYTES recommended). `name` only helps pick between text formats. */
export function detect(b: Uint8Array, name = ""): Detected | null {
  if (!b.length) return null;
  const bin = binary(b);
  if (bin) return bin;
  const enc = textEncoding(b);
  if (enc) return textKind(b, enc, name);
  return null;
}

export async function sniffFile(file: Blob) {
  return new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
}

const EXT_CAT: Record<Category, string[]> = {
  image: "jpg jpeg png gif webp avif heic heif bmp tif tiff ico svg psd raw cr2 cr3 nef arw dng jxl jp2 xcf ai eps qoi exr".split(" "),
  video: "mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp 3g2 ts m2ts ogv vob".split(" "),
  audio: "mp3 wav flac aac m4a ogg oga opus wma aiff aif mid midi amr".split(" "),
  document: "pdf doc docx xls xlsx ppt pptx odt ods odp rtf epub mobi azw pages numbers key djvu".split(" "),
  archive: "zip rar 7z gz tgz bz2 xz zst tar lz4 cab iso dmg deb rpm".split(" "),
  font: "ttf otf woff woff2 ttc eot".split(" "),
  executable: "exe dll msi apk jar app dmg bin so dylib wasm class dex com bat cmd".split(" "),
  code: "js mjs cjs ts tsx jsx py rb php java kt swift go rs c h cpp hpp cs sh ps1 html htm css scss less vue svelte sql lua pl r dart scala ex exs".split(" "),
  text: "txt md markdown log rst tex srt vtt".split(" "),
  data: "json csv tsv xml yaml yml toml ini cfg env sqlite db parquet ics vcf gpx kml geojson pem crt key".split(" "),
  other: [],
};
const BY_EXT = new Map<string, Category>();
for (const [cat, list] of Object.entries(EXT_CAT)) for (const e of list) if (!BY_EXT.has(e)) BY_EXT.set(e, cat as Category);

export function categoryOfExt(ext: string): Category {
  return BY_EXT.get(ext.toLowerCase()) ?? "other";
}

export const CATEGORIES: Category[] = ["image", "video", "audio", "document", "archive", "font", "executable", "code", "text", "data", "other"];
