"use client";
import { useMemo, useRef, useState } from "react";
import { Search } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, DownloadButton, Output, Panel, Stat, Stats, fmt, formatBytes, type ToolProps, ProgressBar } from "./kit";
import { sha256File } from "./_files/hash";
import { toCsv, type Entry } from "./_files/entries";
import { FolderDrop, Progress, fmtDate } from "./_files/ui";
import { sampleFolder } from "./_files/sample";

type Group = { hash: string; size: number; files: Entry[] };
const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$|(^|\/)__MACOSX\//i;

export default function DuplicateFiles({ t, c }: ToolProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [minKb, setMinKb] = useState<number | null>(1);
  const [skipJunk, setSkipJunk] = useState(true);
  const [keep, setKeep] = useState("oldest");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [work, setWork] = useState<{ pct: number; label: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const stop = useRef({ aborted: false });

  const add = (list: Entry[]) => {
    setGroups(null);
    setEntries((cur) => {
      const seen = new Set(cur.map((e) => e.path + "\0" + e.file.size));
      return [...cur, ...list.filter((e) => !seen.has(e.path + "\0" + e.file.size))];
    });
  };

  const scan = async () => {
    stop.current = { aborted: false };
    const min = Math.max(1, (minKb ?? 0) * 1024);
    const pool = entries.filter((e) => e.file.size >= min && !(skipJunk && JUNK.test(e.path)));
    const bySize = new Map<number, Entry[]>();
    for (const e of pool) bySize.set(e.file.size, [...(bySize.get(e.file.size) ?? []), e]);
    const cands = [...bySize.values()].filter((g) => g.length > 1).flat();
    const totalBytes = cands.reduce((a, e) => a + e.file.size, 0);
    let done = 0;
    const byHash = new Map<string, Group>();
    try {
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const base = done;
        setWork({ pct: totalBytes ? (done / totalBytes) * 100 : 100, label: fmt(t.hashing, { n: i + 1, total: cands.length, name: e.path }) });
        let h: string;
        try {
          h = await sha256File(e.file, (d) => setWork({ pct: totalBytes ? ((base + d) / totalBytes) * 100 : 100, label: fmt(t.hashing, { n: i + 1, total: cands.length, name: e.path }) }), stop.current);
        } catch (err) {
          if (stop.current.aborted) throw err;
          continue;
        }
        done += e.file.size;
        const key = h + ":" + e.file.size;
        const g = byHash.get(key) ?? { hash: h, size: e.file.size, files: [] };
        g.files.push(e);
        byHash.set(key, g);
      }
    } catch {
      setWork(null);
      return;
    }
    setGroups([...byHash.values()].filter((g) => g.files.length > 1).sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1)));
    setWork(null);
  };

  const ordered = useMemo(
    () =>
      (groups ?? []).map((g) => {
        const f = [...g.files];
        if (keep === "oldest") f.sort((a, b) => a.file.lastModified - b.file.lastModified);
        else if (keep === "newest") f.sort((a, b) => b.file.lastModified - a.file.lastModified);
        else if (keep === "shortest") f.sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
        else f.sort((a, b) => a.path.localeCompare(b.path));
        return { ...g, files: f };
      }),
    [groups, keep],
  );

  const dupCount = ordered.reduce((a, g) => a + g.files.length - 1, 0);
  const wasted = ordered.reduce((a, g) => a + g.size * (g.files.length - 1), 0);
  const extras = ordered.flatMap((g) => g.files.slice(1).map((f) => f.path)).join("\n");
  const csv = toCsv([[t.colGroup, "SHA-256", t.colSize, t.colPath, t.colModified, t.colRole], ...ordered.flatMap((g, i) => g.files.map((f, k) => [i + 1, g.hash, g.size, f.path, new Date(f.file.lastModified).toISOString(), k === 0 ? t.keepRole : t.copyRole]))]);

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleFolder() }} c={c} onEntries={add} filesLabel={t.addFiles} folderLabel={t.addFolder} hint={t.dropHint} compact={entries.length > 0} onBusy={setLoading} />
      {loading && <ProgressBar value={null} label={t.reading} />}

      {entries.length > 0 && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <NumberField label={t.minSize} value={minKb} onChange={setMinKb} min={0} suffix="KB" className="w-36" />
            <Select
              label={t.keepRule}
              value={keep}
              onChange={setKeep}
              containerClassName="w-52"
              options={[
                { value: "oldest", label: t.keepOldest },
                { value: "newest", label: t.keepNewest },
                { value: "shortest", label: t.keepShortest },
                { value: "alpha", label: t.keepAlpha },
              ]}
            />
            <Check label={t.skipJunk} v={skipJunk} set={setSkipJunk} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" className="gap-1.5" isLoading={!!work} disabled={!!work} onClick={scan}>
              <Search size={15} aria-hidden="true" />
              {fmt(t.scan, { n: entries.length.toLocaleString() })}
            </Button>
            {work && (
              <Button variant="secondary" onClick={() => (stop.current.aborted = true)}>
                {t.cancel}
              </Button>
            )}
            <Button variant="ghost" disabled={!!work} onClick={() => (setEntries([]), setGroups(null))}>
              {c.clear}
            </Button>
          </div>
          {work && <Progress value={work.pct} label={work.label} />}
        </Panel>
      )}

      {groups && (
        <>
          <Stats>
            <Stat label={t.scanned} value={entries.length.toLocaleString()} />
            <Stat label={t.groups} value={ordered.length.toLocaleString()} />
            <Stat label={t.extraCopies} value={dupCount.toLocaleString()} />
            <Stat label={t.wasted} value={formatBytes(wasted)} />
          </Stats>
          {!ordered.length ? (
            <Panel>
              <p className="text-sm text-text-secondary">{t.none}</p>
            </Panel>
          ) : (
            <>
              <div className="space-y-3">
                {ordered.slice(0, 500).map((g, i) => (
                  <Panel key={g.hash + g.size} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-text-primary">{fmt(t.groupTitle, { n: g.files.length, size: formatBytes(g.size) })}</div>
                      <code className="text-xs text-text-tertiary" dir="ltr" title={g.hash}>
                        {g.hash.slice(0, 16)}…
                      </code>
                    </div>
                    <ul className="divide-y divide-border">
                      {g.files.map((f, k) => (
                        <li key={f.path + k} className="flex flex-wrap items-center gap-2 py-1.5">
                          {k === 0 ? <Badge variant="success">{t.keepRole}</Badge> : <Badge>{t.copyRole}</Badge>}
                          <span className="min-w-0 flex-1 break-all text-sm text-text-primary" dir="auto">
                            {f.path}
                          </span>
                          <span className="text-xs text-text-tertiary">{fmtDate(f.file.lastModified)}</span>
                        </li>
                      ))}
                    </ul>
                    {i === 499 && ordered.length > 500 && <p className="text-xs text-text-tertiary">{fmt(t.moreGroups, { n: ordered.length - 500 })}</p>}
                  </Panel>
                ))}
              </div>
              <Panel className="space-y-3">
                <p className="text-xs text-text-tertiary">{t.cannotDelete}</p>
                <Output value={extras} c={c} label={t.extrasList} rows={6} filename="duplicate-copies.txt" />
                <DownloadButton data={csv} filename="duplicates.csv" type="text/csv" c={c} label={t.exportCsv} />
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}
