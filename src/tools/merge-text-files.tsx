"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, FileDrop, Output, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { readTextFile } from "./_docs/TextInput";

type Sep = "newline" | "blank" | "none" | "header" | "custom";
type Item = { name: string; size: number; text: string };

const SAMPLES: [string, string][] = [
  ["january.csv", "date,product,qty\n2026-01-03,Notebook,4\n2026-01-09,Pen,12\n"],
  ["february.csv", "date,product,qty\n2026-02-01,Stapler,1\n2026-02-14,Notebook,6\n"],
  ["march.csv", "date,product,qty\r\n2026-03-05,Pen,20\r\n"],
];

export default function MergeTextFiles({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [sep, setSep] = useState<Sep>("newline");
  const [custom, setCustom] = useState("----");
  const [header, setHeader] = useState("==> {name} <==");
  const [csvHeader, setCsvHeader] = useState(false);
  const [trimEnd, setTrimEnd] = useState(true);
  const [le, setLe] = useState<"lf" | "crlf">("lf");
  const [outName, setOutName] = useState("merged.txt");

  const add = async (files: File[]) => {
    const next = await Promise.all(files.map(async (f) => ({ name: f.name, size: f.size, text: await readTextFile(f) })));
    // New files are added in natural name order (part2 before part10), after the ones already listed.
    next.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setItems((p) => [...p, ...next]);
  };

  useEffect(() => {
    if (!items.length) return;
    const allCsv = items.every((i) => /\.(csv|tsv)$/i.test(i.name));
    if (allCsv) setCsvHeader(true);
    const ext = /\.[^.]+$/.exec(items[0].name)?.[0] ?? ".txt";
    setOutName((n) => (n.startsWith("merged") ? `merged${ext}` : n));
  }, [items]);

  const move = (i: number, d: number) =>
    setItems((p) => {
      const a = [...p];
      [a[i], a[i + d]] = [a[i + d], a[i]];
      return a;
    });

  const res = useMemo(() => {
    if (!items.length) return null;
    let firstHeader = "";
    let dropped = 0;
    const parts = items.map((it, i) => {
      let s = it.text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      if (csvHeader) {
        const nl = s.indexOf("\n");
        const head = (nl < 0 ? s : s.slice(0, nl)).trim();
        if (i === 0) firstHeader = head;
        else if (head === firstHeader) {
          s = nl < 0 ? "" : s.slice(nl + 1);
          dropped++;
        }
      }
      if (trimEnd) s = s.replace(/\s+$/, "");
      else if (s && !s.endsWith("\n")) s += "\n";
      return s;
    });
    const join = () => {
      if (sep === "header") return "";
      if (sep === "custom") return `\n${custom.replace(/\\n/g, "\n")}\n`;
      return sep === "blank" ? "\n\n" : sep === "newline" ? "\n" : "";
    };
    let out = "";
    parts.forEach((p, i) => {
      if (sep === "header") out += (i ? "\n\n" : "") + fmt(header, { name: items[i].name, n: i + 1 }) + "\n" + p;
      else out += (i ? (trimEnd ? join() : join().replace(/^\n/, "")) : "") + p;
    });
    out = out + "\n";
    if (le === "crlf") out = out.replace(/\n/g, "\r\n");
    return { out, dropped, lines: out.split("\n").length - 1 };
  }, [items, sep, custom, header, csvHeader, trimEnd, le]);

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept=".txt,.csv,.tsv,.log,.md,.json,.jsonl,.ndjson,.xml,.html,.sql,.srt,.ini,.yaml,.yml,text/*" hint={t.hint} compact={items.length > 0} onFiles={add} sample={() => SAMPLES.map(([n, s]) => new File([s], n, { type: "text/csv" }))} />
      {items.length > 0 && (
        <>
          <div className="panel p-0">
            <ul className="divide-y divide-border">
              {items.map((it, i) => (
                <li key={`${it.name}-${i}`} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-6 text-xs tabular-nums text-text-tertiary">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                      {it.name}
                    </div>
                    <div className="text-xs text-text-tertiary">
                      {formatBytes(it.size)} · {fmt(t.lineCount, { n: it.text.split(/\r\n|\r|\n/).length })}
                    </div>
                  </div>
                  <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={16} />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={16} />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" onClick={() => setItems((p) => p.filter((_, j) => j !== i))}>
                    <Trash2 size={16} />
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
          <Controls>
            <div className="w-52">
              <Select
                label={t.separator}
                value={sep}
                onChange={(v) => setSep(v as Sep)}
                options={[
                  { value: "newline", label: t.sepNewline },
                  { value: "blank", label: t.sepBlank },
                  { value: "none", label: t.sepNone },
                  { value: "header", label: t.sepHeader },
                  { value: "custom", label: t.sepCustom },
                ]}
              />
            </div>
            {sep === "custom" && (
              <div className="w-48">
                <Input label={t.customSep} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" />
              </div>
            )}
            {sep === "header" && (
              <div className="w-56">
                <Input label={t.headerTemplate} value={header} onChange={(e) => setHeader(e.target.value)} dir="ltr" />
              </div>
            )}
            <Check label={t.csvHeader} v={csvHeader} set={setCsvHeader} />
            <Check label={t.trimEnd} v={trimEnd} set={setTrimEnd} />
            <div className="w-40">
              <Select
                label={t.lineEndings}
                value={le}
                onChange={(v) => setLe(v as "lf" | "crlf")}
                options={[
                  { value: "lf", label: "LF" },
                  { value: "crlf", label: "CRLF" },
                ]}
              />
            </div>
            <div className="w-48">
              <Input label={t.fileName} value={outName} onChange={(e) => setOutName(e.target.value)} dir="auto" />
            </div>
          </Controls>
          {sep === "header" && <p className="text-xs text-text-tertiary">{t.headerHint}</p>}
          {res && (
            <>
              <Stats>
                <Stat label={t.files} value={items.length} />
                <Stat label={t.lines} value={res.lines.toLocaleString()} />
                <Stat label={t.size} value={formatBytes(new Blob([res.out]).size)} />
                {csvHeader && <Stat label={t.headersRemoved} value={res.dropped} />}
              </Stats>
              {res.out.length > 500_000 ? (
                <>
                  <DownloadButton data={res.out} filename={outName || "merged.txt"} c={c} variant="primary" size="md" />
                  <Output value={res.out.slice(0, 500_000)} c={c} label={t.previewTrimmed} rows={14} />
                </>
              ) : (
                <Output value={res.out} c={c} label={t.result} filename={outName || "merged.txt"} rows={14} />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
