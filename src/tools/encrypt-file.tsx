"use client";
import { useRef, useState } from "react";
import { Download, Lock, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, FileDrop, MoreOptions, Panel, download, fmt, formatBytes, type ToolProps } from "./kit";
import { samplePair } from "./_files/sample";
import { DEFAULT_ITERATIONS, encryptFile, passwordBits } from "./_files/crypt";
import { buildZip } from "./_files/archive";
import { PasswordField, Progress } from "./_files/ui";

type Item = { file: File; out?: Blob; error?: boolean };

export default function EncryptFile({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [hideName, setHideName] = useState(false);
  const [strength, setStrength] = useState(String(DEFAULT_ITERATIONS));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef({ aborted: false });

  const bits = passwordBits(pw);
  const level = bits === 0 ? "" : bits < 40 ? t.weak : bits < 64 ? t.fair : bits < 90 ? t.good : t.strong;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const total = items.reduce((a, i) => a + i.file.size, 0);
  const outName = (i: Item, k: number) => (hideName ? `file-${k + 1}.enc` : `${i.file.name}.enc`);

  const run = async () => {
    setErr(null);
    if (!pw) return setErr(t.needPassword);
    if (pw !== pw2) return setErr(t.mismatch);
    abort.current = { aborted: false };
    setBusy(true);
    setProgress(0);
    let doneBefore = 0;
    const next: Item[] = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      setStatus(fmt(t.working, { n: k + 1, total: items.length, name: it.file.name }));
      try {
        const out = await encryptFile(it.file, pw, {
          iterations: +strength,
          keepName: !hideName,
          signal: abort.current,
          onProgress: (d) => setProgress(total ? ((doneBefore + d) / total) * 100 : 100),
        });
        next.push({ file: it.file, out });
      } catch (e) {
        if (abort.current.aborted) break;
        next.push({ file: it.file, error: true });
        console.error(e);
      }
      doneBefore += it.file.size;
    }
    if (!abort.current.aborted) {
      setItems(next);
      setProgress(100);
      setStatus(t.done);
    } else setStatus(t.cancelled);
    setBusy(false);
  };

  const ready = items.filter((i) => i.out);
  const downloadAll = async () => {
    if (ready.length === 1) return download(ready[0].out!, outName(ready[0], items.indexOf(ready[0])));
    const zip = await buildZip(
      ready.map((i) => ({ path: outName(i, items.indexOf(i)), data: i.out! })),
      { level: 0 },
    );
    download(zip, "encrypted-files.zip");
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple onFiles={(fs) => setItems((cur) => [...cur.map((i) => ({ file: i.file })), ...fs.map((file) => ({ file }))])} hint={t.dropHint} compact={items.length > 0} sample={items.length ? undefined : () => [samplePair()[0]]} />

      {items.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
          {items.map((i, k) => (
            <li key={k} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                  {i.file.name}
                </div>
                <div className="text-xs text-text-secondary tabular-nums">
                  {formatBytes(i.file.size)}
                  {i.out && ` → ${outName(i, k)} · ${formatBytes(i.out.size)}`}
                  {i.error && <span className="text-semantic-error"> · {c.error}</span>}
                </div>
              </div>
              <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, outName(i, k))}>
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
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <PasswordField label={t.password} value={pw} onChange={setPw} show={t.show} hide={t.hide} />
            {level && <p className="mt-1 text-xs text-text-tertiary">{fmt(t.strengthHint, { level, bits })}</p>}
          </div>
          <div>
            <PasswordField label={t.confirm} value={pw2} onChange={setPw2} show={t.show} hide={t.hide} onEnter={run} error={mismatch} />
            {mismatch && <p className="mt-1 text-xs text-semantic-error">{t.mismatch}</p>}
          </div>
        </div>
        <MoreOptions c={c}>
          <Select
            label={t.kdf}
            value={strength}
            onChange={setStrength}
            containerClassName="w-full sm:w-96"
            options={[
              { value: String(DEFAULT_ITERATIONS), label: t.kdfStandard },
              { value: "1500000", label: t.kdfStrong },
            ]}
          />
          <Check label={t.hideName} v={hideName} set={setHideName} />
        </MoreOptions>
        <p className="text-xs text-text-tertiary">{t.warning}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant={ready.length && !busy ? "secondary" : "primary"} className="gap-1.5" isLoading={busy} disabled={!items.length || !pw || busy} onClick={run}>
            <Lock size={15} aria-hidden="true" />
            {items.length > 1 ? fmt(t.encryptN, { n: items.length }) : t.encrypt}
          </Button>
          {busy && (
            <Button variant="secondary" onClick={() => (abort.current.aborted = true)}>
              {t.cancel}
            </Button>
          )}
          {ready.length > 0 && !busy && (
            <Button variant="primary" className="gap-1.5" onClick={downloadAll}>
              <Download size={15} aria-hidden="true" />
              {ready.length > 1 ? c.downloadAll : c.download}
            </Button>
          )}
        </div>
        {(busy || status) && <Progress value={progress} label={status} />}
        <ErrorText msg={err} />
      </Panel>
    </div>
  );
}
