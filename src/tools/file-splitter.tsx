"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, FileDrop, Panel, Segmented, Stat, Stats, download, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, Progress, TableBox, td, th } from "./_files-2/ui";
import { sha256Blobs } from "./_files-2/sha256";

const UNITS = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 } as const;
const PRESETS: [string, number][] = [
  ["email", 20 * 1024 ** 2],
  ["discord", 10 * 1024 ** 2],
  ["fat32", 4 * 1024 ** 3 - 1],
  ["cd", 700 * 1024 ** 2],
  ["dvd", 4482 * 1024 ** 2],
];

function partName(name: string, i: number, total: number, style: string) {
  const w = Math.max(3, String(total).length);
  if (style === "part") return `${name}.part${String(i + 1).padStart(String(total).length, "0")}`;
  return `${name}.${String(i + 1).padStart(w, "0")}`;
}

export default function FileSplitter({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"size" | "count">("size");
  const [amount, setAmount] = useState<number | null>(10);
  const [unit, setUnit] = useState<keyof typeof UNITS>("MB");
  const [count, setCount] = useState<number | null>(4);
  const [style, setStyle] = useState("num");
  const [withHash, setWithHash] = useState(true);
  const [hash, setHash] = useState<string | null>(null);
  const [hashPct, setHashPct] = useState<number | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const hashRun = useRef(0);

  const partSize = useMemo(() => {
    if (!file) return 0;
    if (mode === "count") return Math.max(1, Math.ceil(file.size / Math.max(1, count ?? 1)));
    return Math.max(1, Math.floor((amount ?? 1) * UNITS[unit]));
  }, [file, mode, amount, unit, count]);
  const parts = file ? Math.max(1, Math.ceil(file.size / partSize)) : 0;
  const tooMany = parts > 10000;

  useEffect(() => {
    setHash(null);
    if (!file || !withHash) return;
    const id = ++hashRun.current;
    setHashPct(0);
    sha256Blobs([file], (d) => id === hashRun.current && setHashPct((d / Math.max(1, file.size)) * 100), () => id !== hashRun.current)
      .then((h) => id === hashRun.current && h && (setHash(h), setHashPct(null)))
      .catch((e) => setErr(String(e)));
  }, [file, withHash]);

  const slice = (i: number) => file!.slice(i * partSize, Math.min(file!.size, (i + 1) * partSize));
  const manifest = file
    ? [
        `# ${t.manifestTitle}`,
        `file: ${file.name}`,
        `size: ${file.size}`,
        `parts: ${parts}`,
        `partSize: ${partSize}`,
        hash ? `sha256: ${hash}` : "",
        ...Array.from({ length: Math.min(parts, 10000) }, (_, i) => partName(file.name, i, parts, style)),
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  function save(i: number) {
    download(slice(i), partName(file!.name, i, parts, style), "application/octet-stream");
    setDone((d) => new Set(d).add(i));
  }
  async function saveAll() {
    // Browsers allow many downloads from one click only with a short gap between them.
    for (let i = 0; i < parts; i++) {
      save(i);
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  return (
    <div className="space-y-4">
      <FileDrop c={c} compact={!!file} onFiles={(f) => (setFile(f[0]), setDone(new Set()), setErr(null))} hint={t.dropHint} />
      {file && (
        <>
          <FileLine name={file.name} size={formatBytes(file.size)} />
          <Controls>
            <Segmented label={t.splitBy} showLabel value={mode} onChange={setMode} options={[{ value: "size", label: t.bySize }, { value: "count", label: t.byCount }]} />
            {mode === "size" ? (
              <div className="flex items-end gap-2">
                <NumberField label={t.partSize} value={amount} min={1} step={1} onChange={setAmount} className="w-32" />
                <Select value={unit} onChange={(v) => setUnit(v as keyof typeof UNITS)} options={Object.keys(UNITS).map((u) => ({ value: u, label: u }))} containerClassName="w-24" />
              </div>
            ) : (
              <NumberField label={t.partCount} value={count} min={1} max={10000} step={1} onChange={setCount} className="w-32" />
            )}
            <Select label={t.naming} value={style} onChange={setStyle} options={[{ value: "num", label: `${file.name}.001` }, { value: "part", label: `${file.name}.part1` }]} containerClassName="w-64" />
            <Check label={t.checksum} v={withHash} set={setWithHash} />
          </Controls>
          {mode === "size" && (
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(([k, b]) => (
                <button key={k} type="button" onClick={() => (setUnit("MB"), setAmount(Math.floor(b / UNITS.MB)))} className="rounded-lg border border-border px-2.5 py-1 text-[13px] text-text-secondary hover:border-border-hover hover:text-text-primary">
                  {t[k]}
                </button>
              ))}
            </div>
          )}
          <ErrorText msg={tooMany ? t.tooMany : err} />
          <Stats>
            <Stat label={t.parts} value={parts.toLocaleString()} />
            <Stat label={t.eachPart} value={formatBytes(partSize)} />
            <Stat label={t.lastPart} value={formatBytes(file.size - (parts - 1) * partSize)} />
            <Stat label={t.saved} value={`${done.size} / ${parts}`} />
          </Stats>
          {withHash && (hashPct !== null ? <Progress value={hashPct} label={t.hashing} /> : hash && (
            <Panel className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-text-secondary">SHA-256</span>
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-text-primary" dir="ltr">{hash}</code>
              <CopyButton text={hash} c={c} />
            </Panel>
          ))}
          {!tooMany && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" className="gap-1.5" onClick={saveAll}>
                  <Download size={16} aria-hidden="true" />
                  {fmt(t.saveAll, { n: parts })}
                </Button>
                <Button variant="secondary" onClick={() => download(manifest, `${file.name}.split.txt`)}>
                  {t.saveManifest}
                </Button>
              </div>
              <p className="text-xs text-text-tertiary">{t.allHint}</p>
              <TableBox>
                <thead>
                  <tr>
                    <th className={th}>#</th>
                    <th className={th}>{t.name}</th>
                    <th className={`${th} text-end`}>{t.range}</th>
                    <th className={`${th} text-end`}>{t.size}</th>
                    <th className={th} />
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: Math.min(parts, 1000) }, (_, i) => {
                    const s = i * partSize;
                    const e = Math.min(file.size, s + partSize);
                    return (
                      <tr key={i} className={done.has(i) ? "text-text-tertiary" : ""}>
                        <td className={`${td} tabular-nums`}>{i + 1}</td>
                        <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{partName(file.name, i, parts, style)}</td>
                        <td className={`${td} whitespace-nowrap text-end font-mono text-xs text-text-tertiary`} dir="ltr">{s.toLocaleString()} - {(e - 1).toLocaleString()}</td>
                        <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(e - s)}</td>
                        <td className={`${td} text-end`}>
                          <IconButton label={c.download} size="sm" onClick={() => save(i)}>
                            <Download size={15} />
                          </IconButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableBox>
              <p className="text-xs text-text-tertiary">{t.joinHint}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
