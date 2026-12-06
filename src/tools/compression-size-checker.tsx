"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { ErrorText, FileDrop, Panel, PaneHeader, Segmented, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, TableBox, td, th } from "./_files-2/ui";

type Fmt = "gzip" | "deflate" | "deflate-raw" | "brotli" | "zstd";
const FORMATS: { id: Fmt; label: string; ext: string }[] = [
  { id: "gzip", label: "gzip", ext: ".gz" },
  { id: "deflate", label: "deflate (zlib)", ext: ".zz" },
  { id: "deflate-raw", label: "deflate (raw)", ext: ".deflate" },
  { id: "brotli", label: "Brotli", ext: ".br" },
  { id: "zstd", label: "Zstandard", ext: ".zst" },
];
type Row = { id: Fmt; size: number | null; ms: number; blob: Blob | null; err?: string };

function supported(f: Fmt) {
  try {
    new CompressionStream(f as CompressionFormat);
    return true;
  } catch {
    return false;
  }
}

async function compress(src: Blob, f: Fmt, keep: boolean): Promise<Row> {
  const t0 = performance.now();
  const reader = src.stream().pipeThrough(new CompressionStream(f as CompressionFormat)).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (keep) chunks.push(value);
  }
  return { id: f, size, ms: performance.now() - t0, blob: keep ? new Blob(chunks as BlobPart[]) : null };
}

export default function CompressionSizeChecker({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"text" | "file">("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const runId = useRef(0);

  const src: Blob | null = mode === "file" ? file : text ? new Blob([text]) : null;
  const srcSize = src?.size ?? 0;

  async function run(s: Blob) {
    if (typeof CompressionStream === "undefined") return setErr(t.noApi);
    const id = ++runId.current;
    setBusy(true);
    setErr(null);
    const keep = s.size <= 256 * 1024 * 1024;
    const out: Row[] = [];
    for (const f of FORMATS) {
      if (!supported(f.id)) {
        out.push({ id: f.id, size: null, ms: 0, blob: null, err: t.notInBrowser });
        continue;
      }
      try {
        out.push(await compress(s, f.id, keep));
      } catch (e) {
        out.push({ id: f.id, size: null, ms: 0, blob: null, err: e instanceof Error ? e.message : String(e) });
      }
      if (id !== runId.current) return;
    }
    if (id === runId.current) (setRows(out), setBusy(false));
  }

  // Text: live, debounced. Files: on drop.
  useEffect(() => {
    if (mode !== "text") return;
    if (!text) return setRows(null);
    const h = setTimeout(() => run(new Blob([text])), 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mode]);

  const best = rows?.filter((r) => r.size !== null).sort((a, b) => a.size! - b.size!)[0];
  const b64 = Math.ceil(srcSize / 3) * 4;
  const name = mode === "file" && file ? file.name : "text.txt";

  return (
    <div className="space-y-4">
      <Segmented label={t.source} value={mode} onChange={(m) => (setMode(m), setRows(null))} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} />
      {mode === "text" ? (
        <div>
          <PaneHeader label={t.text} htmlFor="csc-text">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="csc-text" className="code-field min-h-48" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} spellCheck={false} dir="auto" />
        </div>
      ) : (
        <>
          <FileDrop c={c} compact={!!file} onFiles={(f) => (setFile(f[0]), run(f[0]))} hint={t.dropHint} />
          {file && <FileLine name={file.name} size={formatBytes(file.size)} />}
        </>
      )}
      <ErrorText msg={err} />
      {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
      {rows && src && (
        <>
          <Stats>
            <Stat label={t.original} value={formatBytes(srcSize)} hint={`${srcSize.toLocaleString()} B`} />
            <Stat label={t.best} value={best ? formatBytes(best.size!) : "-"} hint={best ? FORMATS.find((f) => f.id === best.id)!.label : ""} />
            <Stat label={t.saving} value={best && srcSize ? `${Math.max(0, Math.round((1 - best.size! / srcSize) * 1000) / 10)}%` : "-"} />
            <Stat label={t.base64} value={formatBytes(b64)} hint={t.base64Hint} />
          </Stats>
          <TableBox maxH="">
            <thead>
              <tr>
                <th className={th}>{t.format}</th>
                <th className={`${th} text-end`}>{t.size}</th>
                <th className={`${th} text-end`}>{t.ratio}</th>
                <th className={`${th} min-w-40`}>{t.relative}</th>
                <th className={`${th} text-end`}>{t.time}</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const f = FORMATS.find((x) => x.id === r.id)!;
                const pct = r.size !== null && srcSize ? (r.size / srcSize) * 100 : 0;
                return (
                  <tr key={r.id}>
                    <td className={`${td} font-medium`}>{f.label}</td>
                    <td className={`${td} text-end tabular-nums`} dir="ltr">{r.size !== null ? formatBytes(r.size) : "-"}</td>
                    <td className={`${td} text-end tabular-nums`} dir="ltr">{r.size !== null && r.size ? `${(srcSize / r.size).toFixed(2)}x` : "-"}</td>
                    <td className={td}>
                      {r.size !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                            <div className={`h-full rounded-full ${r.id === best?.id ? "bg-semantic-success" : "bg-brand-primary"}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <span className="w-12 text-end text-xs tabular-nums text-text-secondary" dir="ltr">{pct.toFixed(1)}%</span>
                        </div>
                      ) : (
                        <span className="text-xs text-text-tertiary">{r.err}</span>
                      )}
                    </td>
                    <td className={`${td} text-end tabular-nums text-text-secondary`} dir="ltr">{r.size !== null ? `${Math.round(r.ms)} ms` : ""}</td>
                    <td className={`${td} text-end`}>
                      {r.blob && (
                        <Button size="sm" variant="ghost" className="gap-1" onClick={() => download(r.blob!, `${mode === "file" ? name : baseName(name)}${f.ext}`)}>
                          <Download size={15} aria-hidden="true" />
                          {f.ext}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableBox>
          <Panel className="text-xs text-text-tertiary">{fmt(t.note, {})}</Panel>
        </>
      )}
    </div>
  );
}
