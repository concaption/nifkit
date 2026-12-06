"use client";
import { useEffect, useMemo, useState } from "react";
import { Package, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, DownloadButton, ErrorText, Field, Panel, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { buildZip } from "./_files/archive";
import { fileNameOf, type Entry } from "./_files/entries";
import { FolderDrop, Progress, TableBox, td } from "./_files/ui";
import { sampleFolder } from "./_files/sample";

const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|ehthumbs\.db|\._[^/]*)$|(^|\/)__MACOSX(\/|$)/i;

export default function ZipCreate({ t, c }: ToolProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [name, setName] = useState("archive");
  const [level, setLevel] = useState("6");
  const [root, setRoot] = useState("");
  const [comment, setComment] = useState("");
  const [skipJunk, setSkipJunk] = useState(true);
  const [keepDates, setKeepDates] = useState(true);
  const [pct, setPct] = useState<number | null>(null);
  const [out, setOut] = useState<Blob | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const add = (list: Entry[]) => {
    setOut(null);
    setEntries((cur) => {
      const seen = new Set(cur.map((e) => e.path));
      const next = [...cur];
      for (const e of list) {
        let p = e.path;
        for (let k = 2; seen.has(p); k++) p = e.path.replace(/(\.[^./]*)?$/, (m) => ` (${k})${m}`);
        seen.add(p);
        next.push({ file: e.file, path: p });
      }
      return next;
    });
    if (!entries.length && list.length) {
      const top = list[0].path.split("/");
      if (top.length > 1 && list.every((e) => e.path.startsWith(top[0] + "/"))) setName(top[0]);
      else if (list.length === 1) setName(fileNameOf(list[0].path).replace(/\.[^.]+$/, ""));
    }
  };

  useEffect(() => setOut(null), [level, root, comment, skipJunk, keepDates]);
  const included = useMemo(() => (skipJunk ? entries.filter((e) => !JUNK.test(e.path)) : entries), [entries, skipJunk]);
  const total = included.reduce((a, e) => a + e.file.size, 0);
  const rootClean = root.trim().replace(/^\/+|\/+$/g, "");
  const zipName = `${(name.trim() || "archive").replace(/\.zip$/i, "")}.zip`;

  const make = async () => {
    setErr(null);
    setOut(null);
    setPct(0);
    try {
      const blob = await buildZip(
        included.map((e) => ({ path: (rootClean ? rootClean + "/" : "") + e.path, data: e.file, date: keepDates ? new Date(e.file.lastModified) : undefined })),
        { level: +level, comment, onProgress: setPct },
      );
      setOut(blob);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPct(null);
    }
  };

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleFolder() }} c={c} onEntries={add} filesLabel={t.addFiles} folderLabel={t.addFolder} hint={t.dropHint} compact={entries.length > 0} />

      {entries.length > 0 && (
        <>
          <Stats>
            <Stat label={t.files} value={included.length.toLocaleString()} hint={entries.length !== included.length ? fmt(t.skipped, { n: entries.length - included.length }) : undefined} />
            <Stat label={t.totalSize} value={formatBytes(total)} />
            {out && <Stat label={t.zipSize} value={formatBytes(out.size)} />}
            {out && total > 0 && <Stat label={t.saved} value={`${Math.max(0, Math.round((1 - out.size / total) * 100))}%`} />}
          </Stats>

          <Panel className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={t.zipName}>
                <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" aria-label={t.zipName} />
              </Field>
              <Select
                label={t.compression}
                value={level}
                onChange={setLevel}
                options={[
                  { value: "0", label: t.store },
                  { value: "1", label: t.fast },
                  { value: "6", label: t.normal },
                  { value: "9", label: t.max },
                ]}
              />
              <Field label={t.rootFolder} hint={t.rootHint}>
                <Input value={root} onChange={(e) => setRoot(e.target.value)} dir="auto" aria-label={t.rootFolder} />
              </Field>
            </div>
            <Field label={t.comment}>
              <Input value={comment} onChange={(e) => setComment(e.target.value)} dir="auto" aria-label={t.comment} />
            </Field>
            <div className="flex flex-wrap gap-x-6">
              <Check label={t.skipJunk} v={skipJunk} set={setSkipJunk} />
              <Check label={t.keepDates} v={keepDates} set={setKeepDates} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" className="gap-1.5" isLoading={pct !== null} disabled={!included.length || pct !== null} onClick={make}>
                <Package size={15} aria-hidden="true" />
                {t.create}
              </Button>
              <DownloadButton data={out} filename={zipName} c={c} size="md" label={fmt(t.downloadZip, { name: zipName })} />
              <Button variant="ghost" onClick={() => (setEntries([]), setOut(null))}>
                {c.clear}
              </Button>
            </div>
            {pct !== null && <Progress value={pct} label={`${Math.round(pct)}%`} />}
            <ErrorText msg={err} />
          </Panel>

          <TableBox className="max-h-[28rem]">
            <table className="w-full">
              <caption className="sr-only">{t.files}</caption>
              <tbody className="divide-y divide-border">
                {entries.slice(0, 2000).map((e, k) => {
                  const junk = skipJunk && JUNK.test(e.path);
                  return (
                    <tr key={e.path} className={junk ? "opacity-50" : undefined}>
                      <td className={`${td} max-w-0`}>
                        <div className="truncate" dir="auto" title={e.path}>
                          {rootClean && <span className="text-text-tertiary">{rootClean}/</span>}
                          {e.path}
                        </div>
                      </td>
                      <td className={`${td} w-24 whitespace-nowrap text-end tabular-nums text-text-secondary`}>{formatBytes(e.file.size)}</td>
                      <td className="w-12 px-2">
                        <IconButton label={c.remove} variant="danger" size="sm" onClick={() => (setEntries(entries.filter((_, j) => j !== k)), setOut(null))}>
                          <X aria-hidden="true" />
                        </IconButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableBox>
          {entries.length > 2000 && <p className="text-xs text-text-tertiary">{fmt(t.listTruncated, { n: 2000 })}</p>}
        </>
      )}
    </div>
  );
}
