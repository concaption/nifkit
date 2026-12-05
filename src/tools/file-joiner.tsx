"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ArrowDown, ArrowUp, Download, Trash2 } from "@/components/icons";
import { Controls, CopyButton, ErrorText, FileDrop, Field, Panel, Stat, Stats, download, fmt, formatBytes, type ToolProps } from "./kit";
import { Progress, TableBox, td, th } from "./_files-2/ui";
import { sha256Blobs } from "./_files-2/sha256";

type Manifest = { file?: string; size?: number; sha256?: string; parts?: number };

/** Number at the end of a part name: "a.zip.003" -> 3, "a.part12" -> 12, "a.zip.003.part" -> 3. */
function partNo(name: string) {
  const m = /(?:\.part|\.|_|-)(\d{1,6})(?:\.part)?$/i.exec(name) ?? /(\d+)(?!.*\d)/.exec(name);
  return m ? Number(m[1]) : null;
}
function joinedName(name: string) {
  return name.replace(/(\.part\d+|\.\d{2,6}|\.part)$/i, "") || "joined.bin";
}
function parseManifest(text: string): Manifest {
  const m: Manifest = {};
  for (const line of text.split(/\r?\n/)) {
    const [k, ...rest] = line.split(":");
    const v = rest.join(":").trim();
    if (k === "file") m.file = v;
    if (k === "size") m.size = Number(v);
    if (k === "parts") m.parts = Number(v);
    if (k === "sha256") m.sha256 = v.toLowerCase();
  }
  return m;
}

export default function FileJoiner({ t, c }: ToolProps) {
  const [parts, setParts] = useState<File[]>([]);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [name, setName] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [hashPct, setHashPct] = useState<number | null>(null);
  const [expected, setExpected] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);

  async function add(files: File[]) {
    const data: File[] = [];
    let nm = name;
    for (const f of files) {
      if (/\.split\.txt$/i.test(f.name) || (f.size < 2_000_000 && /\.(sha256|txt)$/i.test(f.name) && /sha256:|parts:/.test(await f.slice(0, 4096).text()))) {
        const m = parseManifest(await f.text());
        setManifest(m);
        if (m.sha256) setExpected(m.sha256);
        if (m.file) (nm = m.file), setName(m.file);
      } else data.push(f);
    }
    const all = [...parts, ...data].filter((f, i, a) => a.findIndex((x) => x.name === f.name && x.size === f.size) === i);
    all.sort((a, b) => (partNo(a.name) ?? 0) - (partNo(b.name) ?? 0) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    setParts(all);
    if (all[0] && !nm) setName(joinedName(all[0].name));
  }

  const total = parts.reduce((a, f) => a + f.size, 0);
  const gaps = useMemo(() => {
    const nums = parts.map((f) => partNo(f.name)).filter((n): n is number => n !== null);
    if (nums.length !== parts.length || !nums.length) return [];
    const out: number[] = [];
    const first = Math.min(...nums);
    for (let n = first; n < first + parts.length; n++) if (!nums.includes(n)) out.push(n);
    return out;
  }, [parts]);
  const sizeMismatch = manifest?.size !== undefined && parts.length > 0 && manifest.size !== total;
  const countMismatch = manifest?.parts !== undefined && parts.length > 0 && manifest.parts !== parts.length;

  useEffect(() => {
    setHash(null);
    if (!parts.length) return setHashPct(null);
    const id = ++run.current;
    setHashPct(0);
    sha256Blobs(parts, (d) => id === run.current && setHashPct((d / Math.max(1, total)) * 100), () => id !== run.current)
      .then((h) => id === run.current && h && (setHash(h), setHashPct(null)))
      .catch((e) => setErr(String(e)));
  }, [parts, total]);

  const move = (i: number, d: number) => {
    const a = [...parts];
    [a[i], a[i + d]] = [a[i + d], a[i]];
    setParts(a);
  };
  const exp = expected.trim().toLowerCase();
  const verdict = hash && exp ? (hash === exp ? "ok" : "bad") : null;

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple compact={parts.length > 0} onFiles={add} hint={t.dropHint} />
      {parts.length > 0 && (
        <>
          <Stats>
            <Stat label={t.parts} value={parts.length.toLocaleString()} />
            <Stat label={t.total} value={formatBytes(total)} hint={`${total.toLocaleString()} B`} />
            <Stat label={t.order} value={gaps.length ? t.gaps : t.sequential} />
            <Stat label={t.manifest} value={manifest ? t.loaded : "-"} />
          </Stats>
          {gaps.length > 0 && <ErrorText msg={fmt(t.missing, { list: gaps.slice(0, 20).join(", ") })} />}
          {sizeMismatch && <ErrorText msg={fmt(t.sizeMismatch, { want: manifest!.size!.toLocaleString(), got: total.toLocaleString() })} />}
          {countMismatch && <ErrorText msg={fmt(t.countMismatch, { want: manifest!.parts!, got: parts.length })} />}
          <TableBox>
            <thead>
              <tr>
                <th className={th}>#</th>
                <th className={th}>{t.name}</th>
                <th className={`${th} text-end`}>{t.size}</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {parts.map((f, i) => (
                <tr key={f.name + f.size}>
                  <td className={`${td} tabular-nums`}>{i + 1}</td>
                  <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{f.name}</td>
                  <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(f.size)}</td>
                  <td className={`${td} whitespace-nowrap text-end`}>
                    <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton label={c.moveDown} size="sm" disabled={i === parts.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setParts(parts.filter((_, j) => j !== i))}>
                      <Trash2 size={14} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableBox>
          <Controls>
            <Field label={t.outName} className="min-w-0 flex-1 basis-64">
              <input className="field font-mono" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} aria-label={t.outName} />
            </Field>
            <Button variant="primary" className="gap-1.5" onClick={() => download(new Blob(parts), name || "joined.bin", "application/octet-stream")}>
              <Download size={16} aria-hidden="true" />
              {t.join}
            </Button>
            <Button variant="ghost" onClick={() => (setParts([]), setManifest(null), setName(""), setExpected(""))}>
              {c.clear}
            </Button>
          </Controls>
          <Panel className="space-y-3">
            {hashPct !== null ? (
              <Progress value={hashPct} label={t.hashing} />
            ) : (
              hash && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-text-secondary">SHA-256</span>
                  <code className="min-w-0 flex-1 break-all font-mono text-xs text-text-primary" dir="ltr">{hash}</code>
                  <CopyButton text={hash} c={c} />
                </div>
              )
            )}
            <Field label={t.expected} hint={t.expectedHint}>
              <input className="field font-mono" dir="ltr" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="e3b0c442..." aria-label={t.expected} spellCheck={false} />
            </Field>
            {verdict && <p className={`text-sm font-medium ${verdict === "ok" ? "text-semantic-success" : "text-semantic-error"}`} role="status">{verdict === "ok" ? t.match : t.noMatch}</p>}
          </Panel>
        </>
      )}
    </div>
  );
}
