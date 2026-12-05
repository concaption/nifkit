"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CopyButton, FileDrop, Panel, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { detect, sniffFile, textEncoding, type Detected } from "./_files/sniff";
import { sha256File, toHex } from "./_files/hash";
import { extOf } from "./_files/entries";
import { openArchive } from "./_files/archive";
import { HexView } from "./_files/HexView";
import { Progress, TableBox, fmtDate, td, th } from "./_files/ui";
import { samplePhoto } from "./_files/sample";
import { decodeImage } from "./_files/image";

const AUTO_HASH = 64 * 1024 * 1024;
const SAMPLE = 16 * 1024 * 1024;

type Row = [string, string];

async function entropyOf(file: Blob) {
  const counts = new Float64Array(256);
  const end = Math.min(file.size, SAMPLE);
  for (let off = 0; off < end; off += 4 * 1024 * 1024) {
    const b = new Uint8Array(await file.slice(off, Math.min(end, off + 4 * 1024 * 1024)).arrayBuffer());
    for (let i = 0; i < b.length; i++) counts[b[i]]++;
  }
  let h = 0;
  for (const n of counts) if (n) h -= (n / end) * Math.log2(n / end);
  return { h, sampled: file.size > SAMPLE };
}

function mediaInfo(file: File, kind: "audio" | "video") {
  return new Promise<{ duration: number; w?: number; h?: number } | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind);
    el.preload = "metadata";
    const done = (v: { duration: number; w?: number; h?: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    el.onloadedmetadata = () => done({ duration: el.duration, w: kind === "video" ? (el as HTMLVideoElement).videoWidth : undefined, h: kind === "video" ? (el as HTMLVideoElement).videoHeight : undefined });
    el.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    el.src = url;
  });
}

const dur = (s: number) => {
  if (!isFinite(s)) return "";
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = (s % 60).toFixed(1);
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec.padStart(4, "0")}` : `${m}:${sec.padStart(4, "0")}`;
};

export default function FileInspector({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [det, setDet] = useState<Detected | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [sha256, setSha256] = useState("");
  const [sha1, setSha1] = useState("");
  const [hashPct, setHashPct] = useState<number | null>(null);

  const hash = async (f: File) => {
    setHashPct(0);
    try {
      setSha256(await sha256File(f, (d) => setHashPct((d / Math.max(1, f.size)) * 100)));
      if (f.size <= 128 * 1024 * 1024) setSha1(toHex(await crypto.subtle.digest("SHA-1", await f.arrayBuffer())));
    } finally {
      setHashPct(null);
    }
  };

  useEffect(() => {
    if (!file) return;
    let live = true;
    setRows([]);
    setSha256("");
    setSha1("");
    (async () => {
      const head = await sniffFile(file);
      const d = detect(head, file.name);
      if (!live) return;
      setDet(d);
      const extra: Row[] = [];
      const { h, sampled } = await entropyOf(file);
      extra.push([t.entropy, `${h.toFixed(3)} / 8 ${sampled ? `(${t.sampled})` : ""} · ${h > 7.5 ? t.entropyHigh : h < 5 ? t.entropyLow : t.entropyMid}`]);
      const enc = textEncoding(head);
      if (enc && file.size <= SAMPLE) {
        const txt = await file.text();
        const lines = txt ? txt.split(/\r\n|\r|\n/).length : 0;
        const eol = /\r\n/.test(txt) ? t.eolCrlf : /\n/.test(txt) ? t.eolLf : /\r/.test(txt) ? t.eolCr : "-";
        extra.push([t.encoding, enc], [t.lines, lines.toLocaleString()], [t.chars, [...txt].length.toLocaleString()], [t.lineEndings, eol]);
      } else if (enc) extra.push([t.encoding, enc]);
      if (d?.category === "image" && d.mime !== "image/svg+xml") {
        try {
          const bmp = await decodeImage(file);
          extra.push([t.dimensions, `${bmp.width} × ${bmp.height} px · ${((bmp.width * bmp.height) / 1e6).toFixed(2)} MP`]);
          bmp.close();
        } catch {
          extra.push([t.dimensions, t.cannotDecode]);
        }
      }
      if (d?.category === "audio" || d?.category === "video") {
        const m = await mediaInfo(file, d.category);
        if (m) {
          extra.push([t.duration, dur(m.duration)]);
          if (m.w) extra.push([t.dimensions, `${m.w} × ${m.h} px`]);
          if (m.duration > 0 && isFinite(m.duration)) extra.push([t.bitrate, `${Math.round((file.size * 8) / m.duration / 1000).toLocaleString()} kbps`]);
        } else extra.push([t.duration, t.cannotDecode]);
      }
      if (d?.mime === "application/pdf") {
        const ver = new TextDecoder().decode(head.subarray(0, 12)).match(/%PDF-(\d\.\d)/)?.[1];
        if (ver) extra.push([t.pdfVersion, ver]);
        if (file.size <= 64 * 1024 * 1024) {
          const s = new TextDecoder("latin1").decode(await file.arrayBuffer());
          const pages = (s.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
          if (pages) extra.push([t.pages, `~${pages}`]);
          extra.push([t.pdfEncrypted, /\/Encrypt\s/.test(s) ? t.yes : t.no]);
        }
      }
      if ((d?.category === "archive" || d?.mime.includes("zip") || d?.mime.includes("openxml") || d?.ext.includes("epub")) && file.size <= 512 * 1024 * 1024) {
        try {
          const a = await openArchive(file);
          const filesIn = a.entries.filter((e) => !e.dir);
          const unpacked = filesIn.reduce((s, e) => s + (e.size ?? 0), 0);
          extra.push([t.archiveEntries, fmt(t.archiveSummary, { n: filesIn.length.toLocaleString(), size: formatBytes(unpacked) })]);
        } catch {
          /* not readable as an archive here */
        }
      }
      if (live) setRows(extra);
      if (file.size <= AUTO_HASH && live) hash(file);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  if (!file)
    return (
      <div className="space-y-4">
        <FileDrop c={c} onFiles={(f) => setFile(f[0])} hint={t.dropHint} sample={async () => [await samplePhoto()]} sampleLabel={t.trySample} />
      </div>
    );

  const ext = extOf(file.name);
  const match = !det ? null : det.ext.includes(ext) ? true : det.text ? null : false;
  const base: Row[] = [
    [t.fileName, file.name],
    [t.size, `${formatBytes(file.size)} (${file.size.toLocaleString()} ${t.bytes})`],
    [t.detected, det ? det.label : t.unknown],
    [t.detectedMime, det?.mime ?? "application/octet-stream"],
    [t.browserMime, file.type || t.none],
    [t.extension, ext ? `.${ext}` : t.none],
    [t.modified, fmtDate(file.lastModified)],
  ];
  const all = [...base, ...rows];
  const report = [...all, ["SHA-256", sha256], ["SHA-1", sha1]].filter((r) => r[1]).map((r) => `${r[0]}: ${r[1]}`).join("\n");

  return (
    <div className="space-y-4">
      <FileDrop c={c} compact onFiles={(f) => setFile(f[0])} hint={t.dropHint} />
      <Stats>
        <Stat label={t.detected} value={<span className="text-base">{det?.label ?? t.unknown}</span>} />
        <Stat label={t.size} value={formatBytes(file.size)} />
        <Stat label={t.category} value={det ? t[`cat_${det.category}`] ?? det.category : t.unknown} />
        <Stat
          label={t.extCheck}
          value={
            match === null ? (
              "-"
            ) : match ? (
              <Badge variant="success">{t.extOk}</Badge>
            ) : (
              <Badge variant="warning">{fmt(t.extBad, { ext: det!.ext.filter(Boolean)[0] ?? "?" })}</Badge>
            )
          }
        />
      </Stats>

      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.details}</h2>
          <CopyButton text={report} c={c} />
        </div>
        <TableBox>
          <table className="w-full">
            <tbody className="divide-y divide-border">
              {all.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" className={`${th} w-44 align-top`}>
                    {k}
                  </th>
                  <td className={`${td} break-all`} dir="auto">
                    {v}
                  </td>
                </tr>
              ))}
              {[
                ["SHA-256", sha256],
                ["SHA-1", sha1],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" className={`${th} w-44 align-top`}>
                    {k}
                  </th>
                  <td className={`${td} break-all font-mono text-xs`} dir="ltr">
                    {v || (k === "SHA-1" && sha256 && file.size > 128 * 1024 * 1024 ? t.tooBigSha1 : "")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
        {hashPct !== null && <Progress value={hashPct} label={t.hashing} />}
        {!sha256 && hashPct === null && file.size > AUTO_HASH && (
          <Button size="sm" variant="secondary" onClick={() => hash(file)}>
            {t.computeHash}
          </Button>
        )}
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.hex}</h2>
        <HexView file={file} labels={{ prev: t.prev, next: t.next, goto: t.goto, range: t.range }} />
      </Panel>
    </div>
  );
}
