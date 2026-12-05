"use client";
// Shared UI for the gzip and deflate tools, built on the browser's CompressionStream / DecompressionStream.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, DownloadButton, ErrorText, FileDrop, FileResult, PaneHeader, Segmented, Stat, Stats, fmt, formatBytes, type Common } from "../kit";
import { fromBase64, parseHex, toBase64, toHex, utf8, utf8Loose } from "./bytes";

export type Fmt = "gzip" | "deflate" | "deflate-raw";

const SAMPLE = "The quick brown fox jumps over the lazy dog. ".repeat(6) + '\n{"id":1,"status":"ok","items":["a","b","c"]}';

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const supported = () => typeof CompressionStream !== "undefined";
export const compress = (b: Uint8Array, f: Fmt) => pipe(b, new CompressionStream(f as CompressionFormat));
export const decompress = (b: Uint8Array, f: Fmt) => pipe(b, new DecompressionStream(f as CompressionFormat));

/** What the first bytes look like. */
export function detect(b: Uint8Array): Fmt | null {
  if (b[0] === 0x1f && b[1] === 0x8b) return "gzip";
  if (b.length > 1 && (b[0] & 0x0f) === 8 && ((b[0] << 8) | b[1]) % 31 === 0) return "deflate";
  return null;
}

/** Gzip header fields (RFC 1952). */
export function gzipHeader(b: Uint8Array) {
  if (b[0] !== 0x1f || b[1] !== 0x8b) return null;
  const flg = b[3];
  const mtime = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
  const os = b[9];
  let p = 10;
  if (flg & 4) p += 2 + (b[p] | (b[p + 1] << 8));
  let name = "";
  if (flg & 8) {
    const s = p;
    while (p < b.length && b[p]) p++;
    name = new TextDecoder("latin1").decode(b.subarray(s, p));
    p++;
  }
  const OS: Record<number, string> = { 0: "FAT", 3: "Unix", 7: "Macintosh", 11: "NTFS", 255: "unknown" };
  return { name, mtime: mtime > 0 ? new Date(mtime * 1000) : null, os: OS[os] ?? String(os) };
}

/** Parse compressed data pasted as Base64 or hex. */
function readEncoded(s: string): Uint8Array {
  const clean = s.trim();
  if (/^(0x)?[0-9a-f\s:]+$/i.test(clean) && clean.replace(/[\s:]|0x/gi, "").length % 2 === 0 && /^(1f\s*8b|78)/i.test(clean.replace(/0x/gi, ""))) return parseHex(clean);
  return fromBase64(clean.replace(/^data:[^,]*,/, ""));
}

export function Compressor({ t, c, formats, ext }: { t: Record<string, string>; c: Common; formats: { value: Fmt; label: string }[]; ext: Record<Fmt, string> }) {
  const [mode, setMode] = useState<"compress" | "decompress">("compress");
  const [source, setSource] = useState<"text" | "file">("text");
  const [format, setFormat] = useState<Fmt>(formats[0].value);
  const [enc, setEnc] = useState<"base64" | "hex">("base64");
  const [input, setInput] = useState(SAMPLE);
  const [out, setOut] = useState<{ text: string; bytes: Uint8Array; used: Fmt; isText: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileOut, setFileOut] = useState<{ blob: Blob; name: string; preview: string | null; header: ReturnType<typeof gzipHeader> } | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = useMemo(supported, []);

  const switchMode = (m: "compress" | "decompress") => {
    // In text mode the result becomes the next input, so a round trip is one click.
    if (source === "text" && out && !error && (m === "decompress" || out.isText)) setInput(out.text);
    setMode(m);
  };

  // Text mode: live.
  useEffect(() => {
    if (source !== "text" || !ok) return;
    let live = true;
    setError(null);
    if (!input) return setOut(null);
    (async () => {
      try {
        if (mode === "compress") {
          const raw = utf8(input);
          const z = await compress(raw, format);
          if (!live) return;
          setOut({ text: enc === "hex" ? toHex(z) : toBase64(z), bytes: z, used: format, isText: true });
        } else {
          const z = readEncoded(input);
          const seen = detect(z);
          const used: Fmt = format === "gzip" ? (seen === "deflate" ? "deflate" : "gzip") : seen === "deflate" ? "deflate" : seen === "gzip" ? "gzip" : "deflate-raw";
          if (!formats.some((f) => f.value === used)) throw new Error(used === "gzip" ? "is-gzip" : "is-deflate");
          const raw = await decompress(z, used);
          if (!live) return;
          const r = utf8Loose(raw);
          setOut({ text: r.ok ? r.text : toHex(raw.subarray(0, 4096), " "), bytes: raw, used, isText: r.ok });
        }
      } catch (e) {
        if (!live) return;
        setOut(null);
        const m = e instanceof Error ? e.message : String(e);
        setError(m === "bad-b64" || m === "bad-hex" || m === "odd-hex" ? t.errInput : m === "is-gzip" ? t.errIsGzip : m === "is-deflate" ? t.errIsDeflate : t.errCorrupt);
      }
    })();
    return () => {
      live = false;
    };
  }, [input, mode, format, enc, source, ok, formats, t]);

  async function runFile(f: File) {
    setFile(f);
    setFileOut(null);
    setError(null);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (mode === "compress") {
        const z = await compress(bytes, format);
        setFileOut({ blob: new Blob([z as BlobPart], { type: "application/octet-stream" }), name: f.name + ext[format], preview: null, header: null });
      } else {
        const seen = detect(bytes);
        const used: Fmt = format === "gzip" ? "gzip" : seen === "deflate" ? "deflate" : "deflate-raw";
        const raw = await decompress(bytes, used);
        const header = used === "gzip" ? gzipHeader(bytes) : null;
        const r = utf8Loose(raw.subarray(0, 64 * 1024));
        const base = header?.name || f.name.replace(/\.(gz|gzip|tgz|z|zz|zlib|deflate)$/i, "") || "decompressed";
        setFileOut({ blob: new Blob([raw as BlobPart]), name: /\.tgz$/i.test(f.name) && !header?.name ? base + ".tar" : base === f.name ? base + ".out" : base, preview: r.ok ? r.text.slice(0, 4000) : null, header });
      }
    } catch {
      setError(t.errCorrupt);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (file && source === "file") runFile(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, format]);

  const inBytes = source === "text" ? (mode === "compress" ? utf8(input).length : (() => { try { return readEncoded(input).length; } catch { return 0; } })()) : 0;
  const header = mode === "decompress" && source === "text" && out?.used === "gzip" ? (() => { try { return gzipHeader(readEncoded(input)); } catch { return null; } })() : null;

  if (!ok) return <ErrorText msg={t.unsupported} />;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} showLabel value={mode} onChange={switchMode} options={[{ value: "compress", label: t.compress }, { value: "decompress", label: t.decompress }]} />
        <Segmented label={t.source} showLabel value={source} onChange={setSource} options={[{ value: "text", label: t.sourceText }, { value: "file", label: t.sourceFile }]} />
        {formats.length > 1 && <Select label={t.format} containerClassName="w-56" value={format} onChange={(v) => setFormat(v as Fmt)} options={formats} />}
        {mode === "compress" && source === "text" && <Select label={t.outputAs} containerClassName="w-32" value={enc} onChange={(v) => setEnc(v as "base64" | "hex")} options={[{ value: "base64", label: "Base64" }, { value: "hex", label: "Hex" }]} />}
      </Controls>
      {source === "text" ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <PaneHeader label={mode === "compress" ? t.plainText : t.compressedData} htmlFor="cz-in">
                <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
                  {c.clear}
                </Button>
              </PaneHeader>
              <textarea id="cz-in" className="code-field min-h-64 max-lg:min-h-44 break-all" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir={mode === "compress" ? "auto" : "ltr"} placeholder={mode === "compress" ? t.placeholderText : t.placeholderData} />
            </div>
            <div className="min-w-0">
              <PaneHeader label={mode === "compress" ? t.compressedData : out && !out.isText ? t.binaryHex : t.plainText} htmlFor="cz-out">
                {out && <DownloadButton data={mode === "compress" || !out.isText ? new Blob([out.bytes as BlobPart]) : out.text} filename={mode === "compress" ? `data${ext[out.used]}` : out.isText ? "decompressed.txt" : "decompressed.bin"} c={c} />}
                <CopyButton text={out?.text ?? ""} c={c} />
              </PaneHeader>
              <textarea id="cz-out" readOnly className="code-field min-h-64 max-lg:min-h-44 break-all bg-surface-section" value={out?.text ?? ""} spellCheck={false} dir="auto" />
              <ErrorText msg={error} />
              {out && mode === "decompress" && out.used !== format && <p className="mt-2 text-sm text-text-tertiary">{fmt(t.detected, { f: formats.find((f) => f.value === out.used)?.label ?? out.used })}</p>}
            </div>
          </div>
          {out && !error && (
            <Stats>
              <Stat label={mode === "compress" ? t.original : t.compressed} value={formatBytes(inBytes)} />
              <Stat label={mode === "compress" ? t.compressed : t.original} value={formatBytes(out.bytes.length)} />
              <Stat label={t.ratio} value={inBytes && out.bytes.length ? `${Math.round(((mode === "compress" ? out.bytes.length / inBytes : inBytes / out.bytes.length) * 1000)) / 10}%` : "-"} />
              {mode === "compress" ? <Stat label={t.encodedLength} value={out.text.length} /> : <Stat label={t.content} value={out.isText ? t.textContent : t.binaryContent} />}
            </Stats>
          )}
          {header && <HeaderInfo h={header} t={t} />}
        </>
      ) : (
        <div className="space-y-4">
          <FileDrop c={c} onFiles={(f) => f[0] && runFile(f[0])} hint={mode === "compress" ? t.dropCompress : t.dropDecompress} />
          {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
          <ErrorText msg={error} />
          {fileOut && file && <FileResult c={c} blob={fileOut.blob} filename={fileOut.name} before={file.size} />}
          {fileOut?.header && <HeaderInfo h={fileOut.header} t={t} />}
          {fileOut?.preview && (
            <div>
              <PaneHeader label={t.preview} />
              <pre className="max-h-72 overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] whitespace-pre-wrap break-all" dir="auto">
                {fileOut.preview}
              </pre>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.levelNote}</p>
    </div>
  );
}

function HeaderInfo({ h, t }: { h: NonNullable<ReturnType<typeof gzipHeader>>; t: Record<string, string> }) {
  return (
    <p className="text-sm text-text-secondary">
      {fmt(t.gzipHeader, { name: h.name || "-", date: h.mtime ? h.mtime.toISOString().replace("T", " ").slice(0, 19) + " UTC" : "-", os: h.os })}
    </p>
  );
}
