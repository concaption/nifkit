"use client";
import { useMemo, useRef, useState } from "react";
import { Archive, FolderPlus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Check, Controls, ErrorText, FileDrop, FileResult, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { canGzip, gzip, writeTar, type TarEntry } from "./_docs/tar";

type Item = { file: File; path: string };

const pathOf = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;

export default function CreateTar({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [gz, setGz] = useState(true);
  const [name, setName] = useState("archive");
  const [wrap, setWrap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [out, setOut] = useState<Blob | null>(null);
  const [err, setErr] = useState("");
  const folder = useRef<HTMLInputElement>(null);

  const add = (files: File[]) => {
    setOut(null);
    setItems((p) => {
      const seen = new Set(p.map((i) => i.path));
      const next = [...p];
      for (const f of files) {
        let path = pathOf(f);
        // Two files with the same name: keep both as "name (2).ext".
        for (let n = 2; seen.has(path); n++) path = pathOf(f).replace(/(\.[^./]+)?$/, ` (${n})$1`);
        seen.add(path);
        next.push({ file: f, path });
      }
      return next;
    });
    const top = pathOf(files[0] ?? new File([], "")).split("/")[0];
    if (files.length && pathOf(files[0]).includes("/") && name === "archive") setName(top);
  };

  const total = useMemo(() => items.reduce((s, i) => s + i.file.size, 0), [items]);
  const dirs = useMemo(() => new Set(items.flatMap((i) => i.path.split("/").slice(0, -1).map((_, k, a) => a.slice(0, k + 1).join("/")))).size, [items]);
  const ext = gz ? ".tar.gz" : ".tar";
  const fileName = `${(name.trim() || "archive").replace(/\.(tar(\.gz)?|tgz)$/i, "")}${ext}`;

  const build = async () => {
    setBusy(true);
    setErr("");
    setOut(null);
    try {
      const root = wrap ? `${name.trim() || "archive"}/` : "";
      const entries: TarEntry[] = [];
      const madeDirs = new Set<string>();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        setProgress(fmt(t.reading, { n: i + 1, total: items.length }));
        const full = root + it.path;
        // Folder entries first, so extractors recreate empty-permission folders correctly.
        const parts = full.split("/").slice(0, -1);
        for (let k = 1; k <= parts.length; k++) {
          const d = parts.slice(0, k).join("/");
          if (!madeDirs.has(d)) (madeDirs.add(d), entries.push({ path: d, data: new Uint8Array(), mtime: new Date(), dir: true }));
        }
        entries.push({ path: full, data: new Uint8Array(await it.file.arrayBuffer()), mtime: new Date(it.file.lastModified || Date.now()) });
        if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0));
      }
      setProgress(t.packing);
      await new Promise((r) => setTimeout(r, 0));
      let bytes = writeTar(entries);
      if (gz) {
        setProgress(t.compressing);
        bytes = await gzip(bytes);
      }
      setOut(new Blob([bytes as BlobPart], { type: gz ? "application/gzip" : "application/x-tar" }));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple hint={t.hint} compact={items.length > 0} onFiles={add} sample={() => [new File(["Hello from Nifkit\n"], "hello.txt", { type: "text/plain" }), new File(["name,qty\nPen,3\n"], "list.csv", { type: "text/csv" })]} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={folder}
          type="file"
          className="hidden"
          multiple
          aria-label={t.addFolder}
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
          onChange={(e) => {
            if (e.target.files?.length) add(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => folder.current?.click()}>
          <FolderPlus size={15} aria-hidden="true" />
          {t.addFolder}
        </Button>
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => (setItems([]), setOut(null))}>
            {c.clear}
          </Button>
        )}
      </div>
      {items.length > 0 && (
        <>
          <Controls>
            <Segmented
              label={t.format}
              showLabel
              value={gz ? "gz" : "tar"}
              onChange={(v) => (setGz(v === "gz"), setOut(null))}
              options={[
                { value: "gz", label: ".tar.gz" },
                { value: "tar", label: ".tar" },
              ]}
            />
            <div className="w-56">
              <Input label={t.name} value={name} onChange={(e) => (setName(e.target.value), setOut(null))} dir="auto" />
            </div>
            <Check label={t.wrap} v={wrap} set={(v) => (setWrap(v), setOut(null))} />
            <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={gz && !canGzip()} onClick={build}>
              <Archive size={16} aria-hidden="true" />
              {t.create}
            </Button>
          </Controls>
          {gz && !canGzip() && <ErrorText msg={t.noGzip} />}
          <p className="text-sm text-text-secondary">{fmt(t.summary, { files: items.length, folders: dirs, size: formatBytes(total) })}</p>
          {progress && <p className="text-sm text-text-secondary" aria-live="polite">{progress}</p>}
          <ErrorText msg={err} />
          <FileResult c={c} blob={out} filename={fileName} before={total} />
          <div className="panel max-h-80 overflow-auto p-0">
            <ul className="divide-y divide-border">
              {items.map((it, i) => (
                <li key={it.path} className="flex items-center gap-3 px-4 py-1.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-primary" dir="ltr" title={it.path}>
                    {wrap ? `${name || "archive"}/` : ""}
                    {it.path}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-text-tertiary">{formatBytes(it.file.size)}</span>
                  <IconButton label={c.remove} size="sm" onClick={() => (setItems((p) => p.filter((_, j) => j !== i)), setOut(null))}>
                    <Trash2 size={15} />
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
