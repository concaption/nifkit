"use client";
import { useRef, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CheckCircle, Trash2, XCircle } from "@/components/icons";
import { Check, Controls, DownloadButton, FileDrop, Field, fmt, formatBytes, type ToolProps } from "./kit";
import { CopyIconButton } from "./_developer-3/ui";
import { Crc32, Md5 } from "./_developer-3/hash";
import { toHex } from "./_developer-3/bytes";

const ALGOS = ["MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512", "CRC32"] as const;
type Algo = (typeof ALGOS)[number];
const MAX = 2 * 1024 ** 3; // ArrayBuffer limit in most browsers
const CHUNK = 4 * 1024 * 1024;

type Item = { id: number; file: File; progress: number; hashes: Partial<Record<Algo, string>>; error?: string };

const SUM_EXT: Record<Algo, string> = { MD5: "md5", "SHA-1": "sha1", "SHA-256": "sha256", "SHA-384": "sha384", "SHA-512": "sha512", CRC32: "crc32" };

export default function FileHash({ t, c }: ToolProps) {
  const [algos, setAlgos] = useState<Record<Algo, boolean>>({ MD5: true, "SHA-1": true, "SHA-256": true, "SHA-384": false, "SHA-512": true, CRC32: false });
  const [upper, setUpper] = useState(false);
  const [expected, setExpected] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [sumAlgo, setSumAlgo] = useState<Algo>("SHA-256");
  const nextId = useRef(1);

  const patch = (id: number, p: Partial<Item>) => setItems((list) => list.map((x) => (x.id === id ? { ...x, ...p, hashes: { ...x.hashes, ...p.hashes } } : x)));

  async function run(item: Item, chosen: Algo[]) {
    const f = item.file;
    if (f.size > MAX) return patch(item.id, { error: fmt(t.tooBig, { max: formatBytes(MAX) }), progress: 1 });
    try {
      const md5 = chosen.includes("MD5") ? new Md5() : null;
      const crc = chosen.includes("CRC32") ? new Crc32() : null;
      const sha = chosen.filter((a) => a.startsWith("SHA"));
      let whole: ArrayBuffer | null = null;
      if (sha.length) whole = await f.arrayBuffer();
      for (let o = 0; o < f.size || o === 0; o += CHUNK) {
        if (!md5 && !crc) break;
        const part = whole ? new Uint8Array(whole, o, Math.min(CHUNK, f.size - o)) : new Uint8Array(await f.slice(o, o + CHUNK).arrayBuffer());
        md5?.update(part);
        crc?.update(part);
        patch(item.id, { progress: Math.min(0.95, (o + part.length) / Math.max(1, f.size)) });
        await new Promise((r) => setTimeout(r, 0));
        if (f.size === 0) break;
      }
      const hashes: Partial<Record<Algo, string>> = {};
      if (md5) hashes.MD5 = toHex(md5.digest());
      if (crc) hashes.CRC32 = toHex(crc.digest());
      for (const a of sha) hashes[a] = toHex(new Uint8Array(await crypto.subtle.digest(a, whole as ArrayBuffer)));
      patch(item.id, { hashes, progress: 1 });
    } catch {
      patch(item.id, { error: c.error, progress: 1 });
    }
  }

  const chosen = ALGOS.filter((a) => algos[a]);

  const add = (files: File[]) => {
    const fresh = files.map((file) => ({ id: nextId.current++, file, progress: 0, hashes: {} }));
    setItems((l) => [...l, ...fresh]);
    (async () => {
      for (const it of fresh) await run(it, chosen);
    })();
  };

  const rehash = () => {
    const reset = items.map((x) => ({ ...x, progress: 0, hashes: {}, error: undefined }));
    setItems(reset);
    (async () => {
      for (const it of reset) await run(it, chosen);
    })();
  };

  const want = expected.trim().toLowerCase().replace(/^(sha\d*|md5|crc32)[:=]/, "").replace(/\s+/g, "");
  const show = (h: string) => (upper ? h.toUpperCase() : h);
  const sumFile = items
    .filter((x) => x.hashes[sumAlgo])
    .map((x) => `${show(x.hashes[sumAlgo]!)}  ${x.file.name}`)
    .join("\n");
  const anyMatch = want && items.some((x) => Object.values(x.hashes).includes(want));

  return (
    <div className="space-y-4">
      <FileDrop multiple onFiles={add} c={c} hint={t.dropHint} />
      <Controls>
        {ALGOS.map((a) => (
          <Check key={a} label={a} v={algos[a]} set={(v) => setAlgos((s) => ({ ...s, [a]: v }))} />
        ))}
        <Check label={t.upper} v={upper} set={setUpper} />
        {items.length > 0 && (
          <Button size="sm" variant="secondary" onClick={rehash} disabled={!chosen.length}>
            {t.rehash}
          </Button>
        )}
      </Controls>
      <Field label={t.expected} hint={t.expectedHint}>
        <Input value={expected} onChange={(e) => setExpected(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} placeholder="e3b0c44298fc1c149afbf4c8996fb924..." />
      </Field>
      {want && items.some((x) => x.progress === 1) && (
        <p role="status" className={anyMatch ? "flex items-center gap-2 text-sm font-medium text-semantic-success" : "flex items-center gap-2 text-sm font-medium text-semantic-error"}>
          {anyMatch ? <CheckCircle size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
          {anyMatch ? t.match : t.noMatch}
        </p>
      )}

      {items.map((it) => (
        <div key={it.id} className="panel space-y-2">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-text-primary">{it.file.name}</div>
              <div className="text-xs text-text-tertiary">{formatBytes(it.file.size)}</div>
            </div>
            <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>
              <Trash2 size={15} aria-hidden="true" />
            </IconButton>
          </div>
          {it.progress < 1 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(it.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={c.processing}>
              <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${Math.max(3, it.progress * 100)}%` }} />
            </div>
          )}
          {it.error && <p className="text-sm text-semantic-error">{it.error}</p>}
          <div className="divide-y divide-border">
            {ALGOS.filter((a) => it.hashes[a]).map((a) => {
              const h = it.hashes[a]!;
              const hit = want && h === want;
              return (
                <div key={a} className={hit ? "flex items-center gap-3 bg-semantic-success/10 py-1.5" : "flex items-center gap-3 py-1.5"}>
                  <span className="w-20 shrink-0 text-xs font-medium text-text-secondary">{a}</span>
                  <span dir="ltr" className="min-w-0 flex-1 break-all font-mono text-[13px] text-text-primary">
                    {show(h)}
                  </span>
                  {hit && <CheckCircle size={16} className="shrink-0 text-semantic-success" aria-hidden="true" />}
                  <CopyIconButton text={show(h)} c={c} />
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {items.length > 0 && (
        <Controls>
          <Select label={t.sumFile} value={sumAlgo} onChange={(v) => setSumAlgo(v as Algo)} options={chosen.map((a) => ({ value: a, label: a }))} containerClassName="w-40" />
          <DownloadButton data={sumFile} filename={`checksums.${SUM_EXT[sumAlgo]}`} c={c} size="md" />
          <Button variant="ghost" onClick={() => setItems([])}>
            {c.clear}
          </Button>
        </Controls>
      )}
      <p className="text-xs text-text-tertiary">{fmt(t.note, { max: formatBytes(MAX) })}</p>
    </div>
  );
}
