"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Controls, FileDrop, PaneHeader, download, fmt, formatBytes, type ToolProps } from "./kit";
import { ENCODINGS, decode, detect, encLabel, encode, setLineEndings, type Detection } from "./_docs/encoding";

type Item = { file: File; bytes: Uint8Array; det: Detection; enc: string };
type LE = "keep" | "lf" | "crlf" | "cr";

const TARGETS = [
  { value: "utf-8", label: "UTF-8" },
  { value: "utf-8-bom", label: "UTF-8 with BOM" },
  { value: "utf-16le", label: "UTF-16 LE (BOM)" },
  { value: "utf-16be", label: "UTF-16 BE (BOM)" },
  ...ENCODINGS.filter((e) => e.group !== "unicode").map((e) => ({ value: e.id, label: e.label })),
];

async function sample(): Promise<File[]> {
  // A Windows-1252 file and a Windows-1251 file, built byte by byte.
  const western = encode("Café menu\r\nCrème brûlée - 6,50 €\r\nSmörgåsbord - 12,00 €\r\n", "windows-1252").bytes;
  const cyr = encode("Меню кафе\r\nБорщ - 250 руб.\r\nПельмени - 300 руб.\r\n", "windows-1251").bytes;
  return [new File([western as BlobPart], "menu-western.txt", { type: "text/plain" }), new File([cyr as BlobPart], "menu-russian.txt", { type: "text/plain" })];
}

export default function TextEncodingConverter({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const [target, setTarget] = useState("utf-8");
  const [le, setLe] = useState<LE>("keep");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");

  const add = async (files: File[]) => {
    const next: Item[] = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const det = detect(bytes);
      next.push({ file, bytes, det, enc: det.id });
      await new Promise((r) => setTimeout(r, 0));
    }
    setItems((p) => [...p, ...next]);
  };

  const cur = items[Math.min(sel, items.length - 1)];
  useEffect(() => {
    if (!cur) return setPreview("");
    setPreview(decode(cur.bytes.subarray(0, 64 * 1024), cur.enc));
  }, [cur]);

  const convert = (it: Item) => {
    const text = setLineEndings(decode(it.bytes, it.enc).replace(/^\uFEFF/, ""), le);
    return encode(text, target);
  };
  // Unmappable characters only exist for legacy targets; check the selected file live.
  const curResult = useMemo(() => (cur && !target.startsWith("utf") ? convert(cur) : null), [cur, target, le]); // eslint-disable-line react-hooks/exhaustive-deps

  const ext = (n: string) => (/\.[^.]+$/.test(n) ? n.slice(n.lastIndexOf(".")) : ".txt");
  const suffix = target.replace("-bom", "").replace(/[^a-z0-9]+/gi, "").toLowerCase();
  const outName = (it: Item) => `${it.file.name.replace(/\.[^.]+$/, "")}-${suffix}${ext(it.file.name)}`;

  const downloadOne = (it: Item) => download(new Blob([convert(it).bytes as BlobPart], { type: "text/plain" }), outName(it));
  const downloadAll = async () => {
    setBusy(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (const it of items) zip.file(outName(it), convert(it).bytes);
      download(await zip.generateAsync({ type: "blob" }), `converted-${suffix}.zip`);
    } finally {
      setBusy(false);
    }
  };

  const encOptions = ENCODINGS.map((e) => ({ value: e.id, label: e.label }));
  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept=".txt,.csv,.tsv,.srt,.sub,.log,.md,.html,.htm,.xml,.json,.ini,.cfg,.nfo,.properties,.sql,text/*" hint={t.hint} sample={sample} onFiles={add} compact={items.length > 0} />
      {items.length > 0 && (
        <>
          <Controls>
            <div className="w-60">
              <Select label={t.target} value={target} onChange={setTarget} options={TARGETS} searchable />
            </div>
            <div className="w-44">
              <Select
                label={t.lineEndings}
                value={le}
                onChange={(v) => setLe(v as LE)}
                options={[
                  { value: "keep", label: t.leKeep },
                  { value: "lf", label: "LF (Unix, macOS)" },
                  { value: "crlf", label: "CRLF (Windows)" },
                  { value: "cr", label: "CR (classic Mac)" },
                ]}
              />
            </div>
            <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={() => (items.length === 1 ? downloadOne(items[0]) : downloadAll())}>
              <Download size={16} aria-hidden="true" />
              {items.length === 1 ? c.download : c.downloadAll}
            </Button>
          </Controls>
          <div className="panel overflow-x-auto p-0">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-tertiary">
                  <th className="px-4 py-2 text-start font-medium">{t.file}</th>
                  <th className="px-4 py-2 text-start font-medium">{t.detected}</th>
                  <th className="px-4 py-2 text-start font-medium">{t.readAs}</th>
                  <th className="px-4 py-2 text-end font-medium">
                    <span className="sr-only">{c.download}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} className={`border-b border-border last:border-0 ${i === sel ? "bg-brand-primary-light/40" : ""}`}>
                    <td className="max-w-[220px] px-4 py-2">
                      <button type="button" className="block w-full truncate text-start font-medium text-text-primary hover:text-brand-primary" dir="auto" onClick={() => setSel(i)}>
                        {it.file.name}
                      </button>
                      <span className="text-xs text-text-tertiary">{formatBytes(it.file.size)}</span>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-text-secondary">{encLabel(it.det.id)}</span>
                        <Badge variant={it.det.confidence === "guess" ? "warning" : "success"}>{it.det.bom ? "BOM" : it.det.confidence === "guess" ? t.guess : t.likely}</Badge>
                      </div>
                    </td>
                    <td className="w-60 px-4 py-2">
                      <Select size="sm" aria-label={t.readAs} value={it.enc} onChange={(v) => (setItems((p) => p.map((x, j) => (j === i ? { ...x, enc: v } : x))), setSel(i))} options={encOptions} searchable />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        <IconButton label={c.download} size="sm" variant="ghost" onClick={() => downloadOne(it)}>
                          <Download size={16} />
                        </IconButton>
                        <IconButton label={c.remove} size="sm" variant="ghost" onClick={() => (setItems((p) => p.filter((_, j) => j !== i)), setSel(0))}>
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cur && (
            <div>
              <PaneHeader label={fmt(t.previewOf, { name: cur.file.name, enc: encLabel(cur.enc) })} />
              <textarea readOnly className="code-field bg-surface-section" value={preview} dir="auto" aria-label={t.preview} spellCheck={false} />
              <p className="mt-1 text-xs text-text-tertiary">{t.previewHint}</p>
              {curResult && curResult.unmappable > 0 && <p className="mt-2 text-sm text-semantic-warning">{fmt(t.unmappable, { n: curResult.unmappable, enc: encLabel(target) })}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
