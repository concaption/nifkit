"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, DownloadButton, Output, Panel, Segmented, formatBytes, type ToolProps } from "./kit";
import { extOf, fileNameOf, toCsv, type Entry } from "./_files/entries";
import { CATEGORIES, categoryOfExt, type Category } from "./_files/sniff";
import { buildTree, countDirs, maxDepth, treeText } from "./_files/tree";
import { Bar, FolderDrop, Progress, TableBox, fmtDate, td, th, Stat, Stats } from "./_files/ui";
import { sampleFolder } from "./_files/sample";

export default function FolderInspector({ t, c }: ToolProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [extSort, setExtSort] = useState<"count" | "size" | "name">("count");
  const [treeFiles, setTreeFiles] = useState(true);
  const [treeSizes, setTreeSizes] = useState(false);
  const [depth, setDepth] = useState<number | null>(4);

  const root = useMemo(() => (entries.length ? buildTree(entries, t.rootName) : null), [entries, t.rootName]);
  const info = useMemo(() => {
    const cats = new Map<Category, { n: number; size: number }>();
    const exts = new Map<string, { n: number; size: number; cat: Category }>();
    let hidden = 0,
      empty = 0,
      newest: Entry | null = null,
      oldest: Entry | null = null,
      longest = "";
    for (const e of entries) {
      const ext = extOf(e.file.name);
      const cat = categoryOfExt(ext);
      const cv = cats.get(cat) ?? { n: 0, size: 0 };
      cv.n++;
      cv.size += e.file.size;
      cats.set(cat, cv);
      const ev = exts.get(ext) ?? { n: 0, size: 0, cat };
      ev.n++;
      ev.size += e.file.size;
      exts.set(ext, ev);
      if (e.path.split("/").some((p) => p.startsWith("."))) hidden++;
      if (!e.file.size) empty++;
      if (!newest || e.file.lastModified > newest.file.lastModified) newest = e;
      if (!oldest || e.file.lastModified < oldest.file.lastModified) oldest = e;
      if (e.path.length > longest.length) longest = e.path;
    }
    return { cats, exts, hidden, empty, newest: newest as Entry | null, oldest: oldest as Entry | null, longest };
  }, [entries]);

  const extRows = useMemo(() => {
    const rows = [...info.exts.entries()];
    if (extSort === "count") rows.sort((a, b) => b[1].n - a[1].n);
    else if (extSort === "size") rows.sort((a, b) => b[1].size - a[1].size);
    else rows.sort((a, b) => a[0].localeCompare(b[0]));
    return rows;
  }, [info, extSort]);

  const tree = useMemo(() => (root ? treeText(root, { files: treeFiles, sizes: treeSizes, depth: depth ?? 99, fmtSize: formatBytes }) : ""), [root, treeFiles, treeSizes, depth]);
  const total = root?.size ?? 0;
  const csv = toCsv([[t.colPath, t.colName, t.colExt, t.colCategory, t.colBytes, t.colModified], ...entries.map((e) => [e.path, fileNameOf(e.path), extOf(e.file.name), t[`cat_${categoryOfExt(extOf(e.file.name))}`], e.file.size, new Date(e.file.lastModified).toISOString()])]);

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleFolder() }} c={c} onEntries={(l) => setEntries((cur) => [...cur, ...l])} filesLabel={t.addFiles} folderLabel={t.addFolder} hint={t.dropHint} title={t.dropTitle} compact={!!root} onBusy={setLoading} />
      {loading && <Progress value={50} label={t.reading} />}
      {root && (
        <>
          <Stats>
            <Stat label={t.files} value={root.files.toLocaleString()} />
            <Stat label={t.folders} value={countDirs(root).toLocaleString()} hint={`${t.depth}: ${maxDepth(root)}`} />
            <Stat label={t.totalSize} value={formatBytes(total)} hint={`${t.average}: ${formatBytes(root.files ? total / root.files : 0)}`} />
            <Stat label={t.types} value={info.exts.size.toLocaleString()} />
            <Stat label={t.hidden} value={info.hidden.toLocaleString()} />
            <Stat label={t.empty} value={info.empty.toLocaleString()} />
            <Stat label={t.newest} value={<span className="text-base">{fmtDate(info.newest?.file.lastModified)}</span>} hint={info.newest?.file.name} />
            <Stat label={t.oldest} value={<span className="text-base">{fmtDate(info.oldest?.file.lastModified)}</span>} hint={info.oldest?.file.name} />
          </Stats>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <h2 className="text-sm font-semibold text-text-primary">{t.byCategory}</h2>
              <ul className="space-y-2.5">
                {CATEGORIES.filter((k) => info.cats.has(k))
                  .sort((a, b) => info.cats.get(b)!.n - info.cats.get(a)!.n)
                  .map((k) => {
                    const v = info.cats.get(k)!;
                    return (
                      <li key={k} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="font-medium text-text-primary">{t[`cat_${k}`]}</span>
                          <span className="text-xs text-text-secondary tabular-nums">
                            {v.n.toLocaleString()} · {formatBytes(v.size)}
                          </span>
                        </div>
                        <Bar pct={root.files ? (v.n / root.files) * 100 : 0} />
                      </li>
                    );
                  })}
              </ul>
            </Panel>
            <Panel className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{t.byExtension}</h2>
                <Segmented
                  label={t.sortBy}
                  value={extSort}
                  onChange={setExtSort}
                  options={[
                    { value: "count", label: t.count },
                    { value: "size", label: t.size },
                    { value: "name", label: t.name },
                  ]}
                />
              </div>
              <TableBox className="max-h-80">
                <table className="w-full">
                  <thead className="sticky top-0 border-b border-border bg-surface-section">
                    <tr>
                      <th className={th}>{t.extension}</th>
                      <th className={`${th} text-end`}>{t.count}</th>
                      <th className={`${th} text-end`}>{t.size}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {extRows.map(([k, v]) => (
                      <tr key={k}>
                        <td className={td}>
                          <span className="font-mono text-xs" dir="ltr">
                            {k ? `.${k}` : t.noExt}
                          </span>
                          <span className="ms-2 text-xs text-text-tertiary">{t[`cat_${v.cat}`]}</span>
                        </td>
                        <td className={`${td} text-end tabular-nums`}>{v.n.toLocaleString()}</td>
                        <td className={`${td} whitespace-nowrap text-end tabular-nums`}>{formatBytes(v.size)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableBox>
            </Panel>
          </div>

          <Panel className="space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.treeTitle}</h2>
            <div className="flex flex-wrap items-end gap-4">
              <Check label={t.treeFiles} v={treeFiles} set={setTreeFiles} />
              <Check label={t.treeSizes} v={treeSizes} set={setTreeSizes} />
              <NumberField label={t.maxDepth} value={depth} onChange={setDepth} min={1} max={50} className="w-28" />
            </div>
            <Output value={tree} c={c} label={t.treeTitle} rows={14} filename="folder-tree.txt" />
          </Panel>

          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEntries([])}>
              {c.clear}
            </Button>
            <DownloadButton data={csv} filename="file-list.csv" type="text/csv" c={c} label={t.exportCsv} />
          </div>
        </>
      )}
    </div>
  );
}
