"use client";
import { useMemo, useRef, useState } from "react";
import { Download, FolderOpen } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SearchInput } from "@/components/ui/SearchInput";
import { ErrorText, FileDrop, Panel, download, fmt, formatBytes, type ToolProps, ProgressBar, EmptyState } from "./kit";
import { mimeOf, type ArcEntry } from "./_files/archive";
import { ArchivePreview, safeSegments } from "./_files/ArchivePreview";
import { ARCHIVE_ACCEPT, useArchive } from "./_files/useArchive";
import { Progress, TableBox, fmtDate, td, th, Stat, Stats } from "./_files/ui";
import { sampleZip } from "./_files/sample";

type DirHandle = {
  getDirectoryHandle: (name: string, o?: { create?: boolean }) => Promise<DirHandle>;
  getFileHandle: (name: string, o?: { create?: boolean }) => Promise<{ createWritable: () => Promise<{ write: (d: BlobPart) => Promise<void>; close: () => Promise<void> }> }>;
};
type PickerWindow = Window & { showDirectoryPicker?: (o?: { mode?: "readwrite" }) => Promise<DirHandle> };

export default function ZipTool({ t, c }: ToolProps) {
  const { file, arc, busy, err, open } = useArchive(t);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<ArcEntry | null>(null);
  const [work, setWork] = useState<{ pct: number; label: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [werr, setWerr] = useState<string | null>(null);
  const stop = useRef(false);
  const canPick = typeof window !== "undefined" && "showDirectoryPicker" in window;

  const files = useMemo(() => (arc ? arc.entries.filter((e) => !e.dir).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })) : []), [arc]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? files.filter((f) => f.path.toLowerCase().includes(n)) : files;
  }, [files, q]);
  const chosen = files.filter((f) => picked.has(f.path));
  const target = chosen.length ? chosen : files;
  const targetSize = target.reduce((a, f) => a + (f.size ?? 0), 0);

  const onOpen = async (f: File) => {
    setPicked(new Set());
    setPreview(null);
    setMsg(null);
    setWerr(null);
    await open(f);
  };

  const toggle = (p: string) => {
    const s = new Set(picked);
    if (s.has(p)) s.delete(p);
    else s.add(p);
    setPicked(s);
  };
  const allShown = shown.length > 0 && shown.every((f) => picked.has(f.path));
  const toggleAll = () => {
    const s = new Set(picked);
    shown.forEach((f) => (allShown ? s.delete(f.path) : s.add(f.path)));
    setPicked(s);
  };

  const toFolder = async () => {
    setMsg(null);
    setWerr(null);
    let root: DirHandle;
    try {
      root = await (window as PickerWindow).showDirectoryPicker!({ mode: "readwrite" });
    } catch {
      return;
    }
    stop.current = false;
    let done = 0;
    let failed = 0;
    for (const e of target) {
      if (stop.current) break;
      setWork({ pct: (done / target.length) * 100, label: fmt(t.extracting, { n: done + 1, total: target.length, name: e.path }) });
      try {
        const segs = safeSegments(e.path);
        if (!segs.length) continue;
        let dir = root;
        for (const s of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(s, { create: true });
        const fh = await dir.getFileHandle(segs[segs.length - 1], { create: true });
        const w = await fh.createWritable();
        await w.write(await e.read());
        await w.close();
      } catch {
        failed++;
      }
      done++;
    }
    setWork(null);
    setMsg(fmt(t.extracted, { n: done - failed }) + (failed ? " " + fmt(t.failedN, { n: failed }) : ""));
  };

  const each = async () => {
    setMsg(null);
    stop.current = false;
    for (let i = 0; i < target.length; i++) {
      if (stop.current) break;
      const e = target[i];
      setWork({ pct: (i / target.length) * 100, label: fmt(t.extracting, { n: i + 1, total: target.length, name: e.path }) });
      try {
        download(new Blob([await e.read()], { type: mimeOf(e.path) }), e.path.split("/").pop() || "file");
      } catch {
        setWerr(fmt(t.readFailed, { name: e.path }));
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    setWork(null);
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} compact={!!arc} accept={ARCHIVE_ACCEPT} onFiles={(f) => onOpen(f[0])} hint={t.dropHint} sample={arc || busy ? undefined : async () => [await sampleZip()]} sampleLabel={t.trySample} />
      {busy && <ProgressBar value={null} label={c.processing} />}
      <ErrorText msg={err} />
      {arc && file && (
        <>
          <Stats>
            <Stat label={t.files} value={files.length.toLocaleString()} />
            <Stat label={t.unpacked} value={formatBytes(files.reduce((a, f) => a + (f.size ?? 0), 0))} />
            <Stat label={t.archiveSize} value={formatBytes(file.size)} hint={arc.kind.toUpperCase()} />
            <Stat label={t.selected} value={chosen.length.toLocaleString()} />
          </Stats>

          <Panel className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {canPick && (
                <Button variant="primary" className="gap-1.5" disabled={!!work || !target.length} onClick={toFolder}>
                  <FolderOpen size={15} aria-hidden="true" />
                  {chosen.length ? fmt(t.extractSelected, { n: chosen.length }) : t.extractAll}
                </Button>
              )}
              <Button variant={canPick ? "secondary" : "primary"} className="gap-1.5" disabled={!!work || !target.length} onClick={each}>
                <Download size={15} aria-hidden="true" />
                {fmt(t.downloadFiles, { n: target.length, size: formatBytes(targetSize) })}
              </Button>
              {work && (
                <Button variant="secondary" onClick={() => (stop.current = true)}>
                  {t.cancel}
                </Button>
              )}
            </div>
            <p className="text-xs text-text-tertiary">{canPick ? t.folderNote : t.noFolderNote}</p>
            {work && <Progress value={work.pct} label={work.label} />}
            {msg && <p className="text-sm text-semantic-success">{msg}</p>}
            <ErrorText msg={werr} />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0 space-y-3">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} debounceMs={150} />
              <TableBox className="max-h-[36rem]">
                <table className="w-full">
                  <thead className="sticky top-0 border-b border-border bg-surface-section">
                    <tr>
                      <th className={`${th} w-10`}>
                        <Checkbox checked={allShown} indeterminate={!allShown && shown.some((f) => picked.has(f.path))} onChange={toggleAll} aria-label={t.selectAll} />
                      </th>
                      <th className={th}>{t.name}</th>
                      <th className={`${th} text-end`}>{t.size}</th>
                      <th className={`${th} hidden 2xl:table-cell`}>{t.modified}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {shown.slice(0, 3000).map((f) => (
                      <tr key={f.path} className={preview?.path === f.path ? "bg-brand-primary-light/50" : "hover:bg-surface-section"}>
                        <td className={td}>
                          <Checkbox checked={picked.has(f.path)} onChange={() => toggle(f.path)} aria-label={f.path} />
                        </td>
                        <td className={`${td} max-w-0`}>
                          {/* File name first, folder below: long shared prefixes no longer hide the names. */}
                          <button type="button" className="block w-full rounded-sm text-start transition-colors hover:text-brand-primary focus-visible:shadow-focus focus-visible:outline-none" dir="auto" title={f.path} onClick={() => setPreview(f)}>
                            <span className="block truncate">{f.path.split("/").pop()}</span>
                            {f.path.includes("/") && <span className="block truncate text-xs text-text-tertiary">{f.path.slice(0, f.path.lastIndexOf("/"))}</span>}
                          </button>
                        </td>
                        <td className={`${td} whitespace-nowrap text-end tabular-nums`}>{f.size === null ? "?" : formatBytes(f.size)}</td>
                        <td className={`${td} hidden whitespace-nowrap text-text-secondary 2xl:table-cell`}>{fmtDate(f.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableBox>
              {shown.length > 3000 && <p className="text-xs text-text-tertiary">{fmt(t.listTruncated, { n: 3000 })}</p>}
            </div>
            <Panel className="min-w-0">
              {preview ? (
                <ArchivePreview entry={preview} c={c} labels={{ prev: t.prev, next: t.next, goto: t.goto, range: t.range, truncated: t.previewTruncated, failed: t.previewFailed }} />
              ) : (
                <EmptyState bare compact title={t.pickFile} />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
