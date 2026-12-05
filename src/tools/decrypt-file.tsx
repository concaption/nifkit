"use client";
import { useRef, useState } from "react";
import { Download, Unlock, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, FileDrop, Panel, download, fmt, formatBytes, type ToolProps } from "./kit";
import { AuthError, FormatError, decryptFile, encryptFile, readHeader, type Meta } from "./_files/crypt";
import { samplePair } from "./_files/sample";
import { buildZip } from "./_files/archive";
import { PasswordField, Progress, fmtDate } from "./_files/ui";

type Item = { file: File; info?: string; bad?: string; out?: Blob; meta?: Meta; error?: string };

export default function DecryptFile({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef({ aborted: false });

  const add = async (fs: File[]) => {
    const fresh: Item[] = [];
    for (const file of fs) {
      try {
        const h = await readHeader(file);
        fresh.push({ file, info: fmt(t.headerInfo, { v: h.version, n: h.iterations.toLocaleString() }) });
      } catch (e) {
        fresh.push({ file, bad: e instanceof FormatError && e.code === "version" ? t.badVersion : t.notEnc });
      }
    }
    setItems((cur) => [...cur, ...fresh]);
  };

  const nameOf = (i: Item) => i.meta?.name || i.file.name.replace(/\.enc$/i, "") || "decrypted";

  const run = async () => {
    setErr(null);
    if (!pw) return setErr(t.needPassword);
    abort.current = { aborted: false };
    setBusy(true);
    setProgress(0);
    const todo = items.filter((i) => !i.bad);
    const total = todo.reduce((a, i) => a + i.file.size, 0);
    let before = 0;
    const next = [...items];
    let wrong = 0;
    for (let k = 0; k < next.length; k++) {
      const it = next[k];
      if (it.bad || abort.current.aborted) continue;
      setStatus(fmt(t.working, { name: it.file.name }));
      try {
        const r = await decryptFile(it.file, pw, { signal: abort.current, onProgress: (d) => setProgress(total ? ((before + d) / total) * 100 : 100) });
        next[k] = { ...it, out: r.blob, meta: r.meta, error: undefined };
      } catch (e) {
        if (abort.current.aborted) break;
        if (e instanceof AuthError) wrong++;
        next[k] = { ...it, out: undefined, error: e instanceof AuthError ? t.wrongPassword : e instanceof FormatError ? t.truncated : c.error };
      }
      before += it.file.size;
    }
    setItems(next);
    setBusy(false);
    setProgress(100);
    setStatus(abort.current.aborted ? t.cancelled : wrong ? t.wrongPassword : t.done);
  };

  const ready = items.filter((i) => i.out);
  const downloadAll = async () => {
    if (ready.length === 1) return download(ready[0].out!, nameOf(ready[0]));
    const used = new Set<string>();
    const files = ready.map((i) => {
      let n = nameOf(i);
      for (let k = 2; used.has(n); k++) n = nameOf(i).replace(/(\.[^.]*)?$/, (m) => ` (${k})${m}`);
      used.add(n);
      return { path: n, data: i.out!, date: i.meta?.mtime ? new Date(i.meta.mtime) : undefined };
    });
    download(await buildZip(files, { level: 0 }), "decrypted-files.zip");
  };

  return (
    <div className="space-y-4">
      <FileDrop
        c={c}
        multiple

        onFiles={add}
        hint={t.dropHint}
        compact={items.length > 0}
        sampleLabel={t.trySample}
        sample={
          items.length
            ? undefined
            : async () => {
                // Encrypt a sample on the spot with a known password, so the format always matches Encrypt File.
                const pass = "maple-river-42";
                const enc = await encryptFile(samplePair()[0], pass, { keepName: true });
                setPw(pass);
                return [new File([enc], "report.csv.enc", { type: "application/octet-stream" })];
              }
        }
      />

      {items.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
          {items.map((i, k) => (
            <li key={k} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                  {i.out ? nameOf(i) : i.file.name}
                </div>
                <div className="text-xs text-text-secondary tabular-nums">
                  {formatBytes(i.file.size)}
                  {i.info && !i.out && !i.error && ` · ${i.info}`}
                  {i.out && ` → ${formatBytes(i.out.size)}${i.meta?.mtime ? ` · ${fmtDate(i.meta.mtime)}` : ""}${i.meta && !i.meta.name ? ` · ${t.nameHidden}` : ""}`}
                  {(i.bad || i.error) && <span className="text-semantic-error"> · {i.bad ?? i.error}</span>}
                </div>
              </div>
              <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, nameOf(i))}>
                <Download aria-hidden="true" />
              </IconButton>
              <IconButton label={c.remove} variant="danger" size="sm" disabled={busy} onClick={() => setItems(items.filter((_, j) => j !== k))}>
                <X aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <Panel className="space-y-4">
        <div className="max-w-md">
          <PasswordField label={t.password} value={pw} onChange={setPw} show={t.show} hide={t.hide} autoComplete="current-password" onEnter={run} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!items.some((i) => !i.bad) || !pw || busy} onClick={run}>
            <Unlock size={15} aria-hidden="true" />
            {t.decrypt}
          </Button>
          {busy && (
            <Button variant="secondary" onClick={() => (abort.current.aborted = true)}>
              {t.cancel}
            </Button>
          )}
          {ready.length > 0 && !busy && (
            <Button variant="secondary" className="gap-1.5" onClick={downloadAll}>
              <Download size={15} aria-hidden="true" />
              {ready.length > 1 ? c.downloadAll : c.download}
            </Button>
          )}
        </div>
        {(busy || status) && <Progress value={progress} label={status} />}
        <ErrorText msg={err} />
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </Panel>
    </div>
  );
}
