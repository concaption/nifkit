"use client";
import { useEffect, useState } from "react";
import { Archive } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, Controls, ErrorText, FileDrop, FileResult, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { canGzip, gunzip, gzip, isGzip, isTar, isZip, readTar, writeTar, type TarEntry } from "./_docs/tar";

type Fmt = "zip" | "tar" | "tgz";
const EXT: Record<Fmt, string> = { zip: ".zip", tar: ".tar", tgz: ".tar.gz" };

async function readArchive(bytes: Uint8Array): Promise<{ format: Fmt; entries: TarEntry[] }> {
  if (isZip(bytes)) {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(bytes);
    const entries: TarEntry[] = [];
    for (const f of Object.values(zip.files)) {
      const data = f.dir ? new Uint8Array() : await f.async("uint8array");
      entries.push({ path: f.name, data, mtime: f.date ?? new Date(), dir: f.dir, mode: f.unixPermissions ? Number(f.unixPermissions) & 0o7777 : undefined });
    }
    return { format: "zip", entries };
  }
  if (isGzip(bytes)) {
    const raw = await gunzip(bytes);
    return { format: "tgz", entries: readTar(raw) };
  }
  if (isTar(bytes) || bytes.length % 512 === 0) return { format: "tar", entries: readTar(bytes) };
  throw new Error("format");
}

async function sample(): Promise<File[]> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  zip.file("project/readme.txt", "Sample project\n");
  zip.file("project/data/list.csv", "name,qty\nPen,3\nPad,1\n");
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  return [new File([blob], "project.zip", { type: "application/zip" })];
}

function stripName(n: string) {
  return n.replace(/\.(zip|tar\.gz|tgz|tar)$/i, "");
}

export default function ArchiveConverter({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<{ format: Fmt; entries: TarEntry[] } | null>(null);
  const [target, setTarget] = useState<Fmt>("tgz");
  const [compress, setCompress] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    setSrc(null);
    setOut(null);
    setErr("");
    if (!file) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const r = await readArchive(new Uint8Array(await file.arrayBuffer()));
        if (!live) return;
        if (!r.entries.length) throw new Error("empty");
        setSrc(r);
        setTarget(r.format === "zip" ? "tgz" : "zip");
      } catch (e) {
        if (live) setErr(e instanceof Error && /encrypt|password/i.test(e.message) ? t.encrypted : t.badArchive);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [file, t]);

  const convert = async () => {
    if (!src) return;
    setBusy(true);
    setErr("");
    try {
      let blob: Blob;
      if (target === "zip") {
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        for (const e of src.entries) {
          if (e.dir) zip.folder(e.path.replace(/\/$/, ""));
          else zip.file(e.path, e.data, { date: e.mtime, unixPermissions: e.mode });
        }
        blob = await zip.generateAsync({ type: "blob", compression: compress ? "DEFLATE" : "STORE", compressionOptions: { level: 6 }, platform: "UNIX" });
      } else {
        let bytes = writeTar(src.entries);
        if (target === "tgz") bytes = await gzip(bytes);
        blob = new Blob([bytes as BlobPart], { type: target === "tgz" ? "application/gzip" : "application/x-tar" });
      }
      setOut(blob);
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const files = src?.entries.filter((e) => !e.dir) ?? [];
  const total = files.reduce((s, e) => s + e.data.length, 0);
  const options = (["zip", "tar", "tgz"] as Fmt[]).filter((f) => f !== src?.format).map((f) => ({ value: f, label: EXT[f] }));

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop c={c} accept=".zip,.tar,.tgz,.gz,application/zip,application/x-tar,application/gzip" hint={t.hint} sample={sample} onFiles={(f) => setFile(f[0] ?? null)} />
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-primary-light text-brand-primary">
            <Archive size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-text-primary" dir="auto">
              {file.name}
            </div>
            <div className="text-xs text-text-secondary">
              {formatBytes(file.size)}
              {src && ` · ${EXT[src.format]} · ${fmt(t.contents, { n: files.length, size: formatBytes(total) })}`}
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setFile(null)}>
            {c.change}
          </Button>
        </div>
      )}
      {busy && !src && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {src && (
        <>
          <Controls>
            <Segmented label={t.convertTo} showLabel value={target} onChange={(v) => (setTarget(v), setOut(null))} options={options} />
            {target === "zip" && <Check label={t.compress} v={compress} set={(v) => (setCompress(v), setOut(null))} />}
            <Button variant="primary" isLoading={busy} disabled={target === "tgz" && !canGzip()} onClick={convert}>
              {t.convert}
            </Button>
          </Controls>
          <p className="text-xs text-text-tertiary">{t.keepsNote}</p>
          <FileResult c={c} blob={out} filename={`${stripName(file!.name)}${EXT[target]}`} before={file!.size} />
          <div className="panel max-h-80 overflow-auto p-0">
            <ul className="divide-y divide-border">
              {src.entries.slice(0, 1000).map((e, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-1.5">
                  <span className={`min-w-0 flex-1 truncate font-mono text-[13px] ${e.dir ? "text-text-secondary" : "text-text-primary"}`} dir="ltr" title={e.path}>
                    {e.path}
                  </span>
                  {!e.dir && <span className="shrink-0 text-xs tabular-nums text-text-tertiary">{formatBytes(e.data.length)}</span>}
                </li>
              ))}
            </ul>
            {src.entries.length > 1000 && <p className="px-4 py-2 text-xs text-text-tertiary">{fmt(t.more, { n: src.entries.length - 1000 })}</p>}
          </div>
        </>
      )}
    </div>
  );
}
