"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Download, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, FileDrop, PaneHeader, Segmented, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";

type Eol = "lf" | "crlf" | "cr";
const EOL: Record<Eol, string> = { lf: "\n", crlf: "\r\n", cr: "\r" };
const NAMES: Record<Eol, string> = { lf: "LF (Unix, macOS)", crlf: "CRLF (Windows)", cr: "CR (classic Mac)" };

function count(s: string) {
  let crlf = 0,
    lf = 0,
    cr = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 13) {
      if (s.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else cr++;
    } else if (ch === 10) lf++;
  }
  return { crlf, lf, cr };
}
function convert(s: string, to: Eol, finalNl: boolean, stripBom: boolean) {
  let out = s.replace(/\r\n|\r|\n/g, EOL[to]);
  if (stripBom && out.charCodeAt(0) === 0xfeff) out = out.slice(1);
  if (finalNl && out && !out.endsWith(EOL[to])) out += EOL[to];
  return out;
}
function label(n: { crlf: number; lf: number; cr: number }, t: Record<string, string>) {
  const kinds = (["crlf", "lf", "cr"] as const).filter((k) => n[k]);
  if (!kinds.length) return t.none;
  if (kinds.length > 1) return t.mixed;
  return kinds[0].toUpperCase();
}

type Item = { file: File; text: string; counts: ReturnType<typeof count>; bom: boolean };

export default function LineEndingConverter({ t, c }: ToolProps) {
  const [to, setTo] = useState<Eol>("lf");
  const [finalNl, setFinalNl] = useState(false);
  const [stripBom, setStripBom] = useState(false);
  const [mode, setMode] = useState<"files" | "text">("files");
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(files: File[]) {
    const read = await Promise.all(
      files.map(async (file) => {
        const text = await file.text();
        return { file, text, counts: count(text), bom: text.charCodeAt(0) === 0xfeff };
      }),
    );
    setItems((x) => [...x, ...read]);
  }
  const outName = (f: File) => f.name;
  async function downloadAll() {
    setBusy(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const it of items) {
        let n = outName(it.file);
        let k = 1;
        while (used.has(n)) n = `${baseName(it.file.name)}-${k++}${/\.[^.]+$/.exec(it.file.name)?.[0] ?? ""}`;
        used.add(n);
        zip.file(n, convert(it.text, to, finalNl, stripBom));
      }
      download(await zip.generateAsync({ type: "blob" }), `line-endings-${to}.zip`);
    } finally {
      setBusy(false);
    }
  }
  const out = convert(text, to, finalNl, stripBom);
  const tc = count(text);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "files", label: t.files }, { value: "text", label: t.text }]} />
        <Segmented label={t.convertTo} showLabel value={to} onChange={setTo} options={(["lf", "crlf", "cr"] as Eol[]).map((v) => ({ value: v, label: v.toUpperCase() }))} />
        <Check label={t.finalNewline} v={finalNl} set={setFinalNl} />
        <Check label={t.stripBom} v={stripBom} set={setStripBom} />
      </Controls>
      <p className="text-xs text-text-tertiary">{fmt(t.target, { name: NAMES[to] })}</p>
      {mode === "files" ? (
        <>
          <FileDrop multiple accept=".txt,.csv,.tsv,.md,.json,.xml,.yml,.yaml,.ini,.cfg,.conf,.env,.sh,.bat,.cmd,.ps1,.py,.js,.ts,.tsx,.jsx,.css,.html,.sql,.java,.c,.h,.cpp,.cs,.go,.rs,.rb,.php,.log,.srt,.vtt,text/*" onFiles={add} c={c} hint={t.dropHint} />
          {items.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setItems([])}>
                  {c.clear}
                </Button>
                {items.length > 1 && (
                  <Button size="sm" variant="primary" className="gap-1.5" isLoading={busy} onClick={downloadAll}>
                    <Download size={15} aria-hidden="true" />
                    {c.downloadAll}
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card">
                {items.map((it, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate font-medium text-text-primary" dir="auto">{it.file.name}</p>
                      <p className="text-xs text-text-tertiary" dir="ltr">
                        {formatBytes(it.file.size)} · {label(it.counts, t)} · CRLF {it.counts.crlf} · LF {it.counts.lf} · CR {it.counts.cr}
                        {it.bom ? " · BOM" : ""}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(convert(it.text, to, finalNl, stripBom), outName(it.file))}>
                      <Download size={15} aria-hidden="true" />
                      {c.download}
                    </Button>
                    <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setItems((x) => x.filter((_, j) => j !== i))}>
                      <Trash2 size={15} aria-hidden="true" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-xs text-text-tertiary">{t.pasteNote}</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <PaneHeader label={c.input} htmlFor="le-in" />
              <textarea id="le-in" className="code-field" value={text} onChange={(e) => setText(e.target.value)} dir="auto" spellCheck={false} placeholder={t.placeholder} />
            </div>
            <div className="min-w-0 space-y-3">
              <Stats className="lg:grid-cols-3">
                <Stat label={t.lines} value={(tc.crlf + tc.lf + tc.cr).toLocaleString()} />
                <Stat label={t.detected} value={label(tc, t)} />
                <Stat label={t.outSize} value={formatBytes(new Blob([out]).size)} />
              </Stats>
              <div className="flex flex-wrap gap-2">
                <DownloadButton data={out} filename={`text-${to}.txt`} c={c} variant="primary" size="md" />
                <CopyButton text={out} c={c} size="md" />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
