"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Download, Eye, Lock } from "@/components/icons";
import { Checkbox } from "@/components/ui/Checkbox";
import { ErrorText, FileDrop, Panel, Stat, Stats, baseName, download, fmt, formatBytes, type Common } from "../kit";
import { LIBARCHIVE_SIZE, openArchive, type Entry, type LaArchive } from "./libarchive";
import { FileLine, Progress, TableBox, td, th } from "./ui";

const TEXT = /\.(txt|md|json|xml|csv|tsv|log|ini|cfg|conf|yml|yaml|toml|js|ts|jsx|tsx|css|html?|py|java|c|h|cpp|cs|go|rs|rb|php|sh|bat|sql|svg)$/i;
const IMG = /\.(png|jpe?g|gif|webp|bmp|avif|ico)$/i;

/** Shared extractor UI for archive formats read by libarchive (7z, RAR, and friends). */
export function LibArchiveTool({ t, c, accept, ext }: { t: Record<string, string>; c: Common; accept: string; ext: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [encrypted, setEncrypted] = useState(false);
  const [needPass, setNeedPass] = useState(false);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState("");
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("name");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<{ path: string; text?: string; url?: string } | null>(null);
  const arcRef = useRef<LaArchive | null>(null);

  useEffect(() => () => void arcRef.current?.close(), []);
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function open(f: File, password?: string) {
    setFile(f);
    setErr(null);
    setEntries(null);
    setSel(new Set());
    setPreview(null);
    setBusy(t.loading);
    try {
      await arcRef.current?.close();
      const r = await openArchive(f, password);
      arcRef.current = r.arc;
      setEncrypted(r.encrypted);
      if (r.encrypted && !password) {
        setNeedPass(true);
        setEntries(r.entries.length ? r.entries : null);
      } else {
        setNeedPass(false);
        setEntries(r.entries);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/passphrase|encrypt|password/i.test(msg)) (setNeedPass(true), setErr(password ? t.wrongPass : null));
      else if (/fetch|import|network|load/i.test(msg)) setErr(t.loadFailed);
      else setErr(fmt(t.readError, { msg }));
    } finally {
      setBusy("");
    }
  }

  async function extract(e: Entry): Promise<File> {
    try {
      return await e.file.extract();
    } catch (er) {
      const msg = er instanceof Error ? er.message : String(er);
      throw new Error(/passphrase|encrypt|password/i.test(msg) ? t.wrongPass : msg);
    }
  }

  const list = useMemo(() => {
    if (!entries) return [];
    const needle = q.trim().toLowerCase();
    const l = needle ? entries.filter((e) => e.path.toLowerCase().includes(needle)) : [...entries];
    return l.sort(sort === "size" ? (a, b) => b.size - a.size : (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  }, [entries, q, sort]);
  const total = entries?.reduce((a, e) => a + e.size, 0) ?? 0;

  async function zipAll(only?: Set<string>) {
    if (!entries || !file) return;
    const target = entries.filter((e) => !only || only.has(e.path));
    setBusy(t.extracting);
    setPct(0);
    setErr(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 0; i < target.length; i++) {
        setPct((i / target.length) * 90);
        setBusy(fmt(t.extractingN, { n: i + 1, total: target.length, name: target[i].path }));
        zip.file(target[i].path, await extract(target[i]));
      }
      setBusy(t.zipping);
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } }, (m) => setPct(90 + m.percent / 10));
      download(blob, `${baseName(file.name)}.zip`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }
  async function one(e: Entry) {
    try {
      const f = await extract(e);
      download(f, e.path.split("/").pop() || "file");
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }
  async function show(e: Entry) {
    try {
      const f = await extract(e);
      if (IMG.test(e.path)) setPreview({ path: e.path, url: URL.createObjectURL(new Blob([f], { type: e.path.endsWith(".svg") ? "image/svg+xml" : "" })) });
      else setPreview({ path: e.path, text: new TextDecoder().decode(await f.slice(0, 512 * 1024).arrayBuffer()) });
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }
  const toggle = (p: string) => {
    const s = new Set(sel);
    if (s.has(p)) s.delete(p);
    else s.add(p);
    setSel(s);
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept={accept} compact={!!file} onFiles={(f) => (setPass(""), open(f[0]))} hint={fmt(t.dropHint, { size: LIBARCHIVE_SIZE })} />
      {file && <FileLine name={file.name} size={formatBytes(file.size)} extra={encrypted ? <span className="inline-flex items-center gap-1 text-semantic-warning"><Lock size={13} aria-hidden="true" />{t.encrypted}</span> : null} />}
      {busy && <Progress value={pct || 30} label={busy} />}
      <ErrorText msg={err} />
      {needPass && file && (
        <form className="panel flex flex-wrap items-end gap-3" onSubmit={(e) => (e.preventDefault(), open(file, pass))}>
          <label className="min-w-0 flex-1 basis-56">
            <span className="label">{t.password}</span>
            <input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
          </label>
          <Button type="submit" variant="primary" disabled={!pass}>
            {t.unlock}
          </Button>
          <p className="basis-full text-xs text-text-tertiary">{t.passHint}</p>
        </form>
      )}
      {entries && (
        <>
          <Stats>
            <Stat label={t.files} value={entries.length.toLocaleString()} />
            <Stat label={t.unpacked} value={formatBytes(total)} />
            <Stat label={t.packed} value={file ? formatBytes(file.size) : ""} />
            <Stat label={t.ratio} value={total && file ? `${Math.max(0, Math.round((1 - file.size / total) * 100))}%` : "-"} />
          </Stats>
          <Panel className="flex flex-wrap items-center gap-3">
            <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} className="min-w-0 flex-1 basis-56" />
            <Select value={sort} onChange={setSort} size="sm" options={[{ value: "name", label: t.byName }, { value: "size", label: t.bySize }]} containerClassName="w-36" />
            <Button variant="secondary" size="sm" className="gap-1.5" disabled={!sel.size || !!busy} onClick={() => zipAll(sel)}>
              <Download size={14} aria-hidden="true" />
              {fmt(t.downloadSel, { n: sel.size })}
            </Button>
            <Button variant="primary" size="sm" className="gap-1.5" disabled={!entries.length || !!busy} onClick={() => zipAll()}>
              <Download size={14} aria-hidden="true" />
              {t.downloadZip}
            </Button>
          </Panel>
          <TableBox>
            <thead>
              <tr>
                <th className={th}>
                  <Checkbox wrapper="span" checked={sel.size > 0 && sel.size === list.length} onChange={(v) => setSel(v ? new Set(list.map((e) => e.path)) : new Set())} aria-label={t.selectAll} />
                </th>
                <th className={th}>{t.path}</th>
                <th className={`${th} text-end`}>{t.size}</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 2000).map((e) => (
                <tr key={e.path}>
                  <td className={td}>
                    <Checkbox wrapper="span" checked={sel.has(e.path)} onChange={() => toggle(e.path)} aria-label={e.path} />
                  </td>
                  <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">
                    {e.path}
                  </td>
                  <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">
                    {formatBytes(e.size)}
                  </td>
                  <td className={`${td} whitespace-nowrap text-end`}>
                    {(TEXT.test(e.path) || IMG.test(e.path)) && (
                      <IconButton label={t.preview} size="sm" onClick={() => show(e)}>
                        <Eye size={15} />
                      </IconButton>
                    )}
                    <IconButton label={c.download} size="sm" onClick={() => one(e)}>
                      <Download size={15} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableBox>
          {list.length > 2000 && <p className="text-xs text-text-tertiary">{fmt(t.moreRows, { n: list.length - 2000 })}</p>}
          {preview && (
            <Panel className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-sm text-text-primary" dir="ltr">
                  {preview.path}
                </span>
                <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                  {t.closePreview}
                </Button>
              </div>
              {preview.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.url} alt={preview.path} className="max-h-[480px] max-w-full rounded-lg border border-border" />
              ) : (
                <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-section p-3 font-mono text-xs text-text-primary" dir="ltr">
                  {preview.text}
                </pre>
              )}
            </Panel>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{fmt(t.limits, { ext })}</p>
    </div>
  );
}
