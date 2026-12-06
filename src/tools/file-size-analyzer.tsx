"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, File as FileIcon, Folder } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DataTable, DownloadButton, Panel, ProgressBar, Segmented, fmt, formatBytes, type ToolProps, fmtCount } from "./kit";
import { extOf, toCsv, type Entry } from "./_files/entries";
import { buildTree, countDirs, squarify, type TreeNode } from "./_files/tree";
import { Bar, FolderDrop, fmtDate, Stat, Stats } from "./_files/ui";
import { sampleFolder } from "./_files/sample";

type TreeItem = { node: TreeNode; depth: number };

/** The visible rows of the folder tree (open folders expanded, at most 300 children each). */
function visibleRows(node: TreeNode, open: Set<string>, depth = 0, out: TreeItem[] = []): TreeItem[] {
  out.push({ node, depth });
  if (node.dir && open.has(node.path)) for (const k of node.children.slice(0, 300)) visibleRows(k, open, depth + 1, out);
  return out;
}

function TreeTable({ root, open, toggle, t }: { root: TreeNode; open: Set<string>; toggle: (p: string) => void; t: Record<string, string> }) {
  const total = root.size;
  return (
    <DataTable<TreeItem>
      dense
      maxHeight="36rem"
      caption={t.name}
      rows={visibleRows(root, open)}
      rowKey={(r) => r.node.path}
      rowClassName={() => "hover:bg-surface-section"}
      columns={[
        {
          key: "name",
          header: t.name,
          className: "max-w-0 w-full",
          render: ({ node, depth }) => {
            const isOpen = open.has(node.path);
            return (
              <div className="flex min-w-0 items-center gap-1.5" style={{ paddingInlineStart: depth * 16 }}>
                {node.dir ? (
                  <button type="button" className="grid h-5 w-5 shrink-0 place-items-center rounded-sm text-text-tertiary transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" aria-expanded={isOpen} aria-label={node.name} onClick={() => toggle(node.path)}>
                    {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} className="rtl:rotate-180" aria-hidden="true" />}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}
                {node.dir ? <Folder size={15} className="shrink-0 text-brand-primary" aria-hidden="true" /> : <FileIcon size={15} className="shrink-0 text-text-tertiary" aria-hidden="true" />}
                <span className="truncate" dir="auto" title={node.path}>
                  {node.name}
                </span>
                {node.dir && <span className="shrink-0 text-xs text-text-tertiary">{fmtCount(t, "nFiles", node.files)}</span>}
              </div>
            );
          },
        },
        { key: "size", header: t.size, numeric: true, width: "7rem", render: ({ node }) => formatBytes(node.size) },
        {
          key: "share",
          header: t.share,
          width: "10rem",
          className: "hidden sm:table-cell",
          render: ({ node }) => {
            const pct = total ? (node.size / total) * 100 : 0;
            return (
              <div className="flex items-center gap-2">
                <Bar pct={pct} />
                <span className="w-12 text-end text-xs text-text-tertiary tabular-nums">{pct.toFixed(1)}%</span>
              </div>
            );
          },
        },
      ]}
    />
  );
}

export default function FileSizeAnalyzer({ t, c }: ToolProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"tree" | "map">("tree");
  const [open, setOpen] = useState<Set<string>>(new Set([""]));
  const [mapPath, setMapPath] = useState<string | null>(null);

  const root = useMemo(() => (entries.length ? buildTree(entries, t.rootName) : null), [entries, t.rootName]);
  useEffect(() => {
    if (root) setOpen(new Set([root.path]));
  }, [root]);
  const byExt = useMemo(() => {
    const m = new Map<string, { n: number; size: number }>();
    for (const e of entries) {
      const k = extOf(e.file.name) || "-";
      const v = m.get(k) ?? { n: 0, size: 0 };
      v.n++;
      v.size += e.file.size;
      m.set(k, v);
    }
    return [...m.entries()].sort((a, b) => b[1].size - a[1].size);
  }, [entries]);
  const largest = useMemo(() => [...entries].sort((a, b) => b.file.size - a.file.size).slice(0, 50), [entries]);

  const findNode = (n: TreeNode, p: string): TreeNode | null => {
    if (n.path === p) return n;
    for (const k of n.children) if (k.dir && (p === k.path || p.startsWith(k.path + "/"))) return findNode(k, p);
    return null;
  };
  const mapNode = root ? (mapPath !== null && findNode(root, mapPath)) || root : null;
  const rects = useMemo(() => (mapNode ? squarify(mapNode.children.slice(0, 400), 0, 0, 100, 100) : []), [mapNode]);

  const toggle = (p: string) => {
    const s = new Set(open);
    if (s.has(p)) s.delete(p);
    else s.add(p);
    setOpen(s);
  };

  const add = (l: Entry[]) => {
    setEntries((cur) => [...cur, ...l]);
    setMapPath(null);
  };
  const csv = toCsv([[t.colPath, t.colBytes, t.colModified], ...entries.map((e) => [e.path, e.file.size, new Date(e.file.lastModified).toISOString()])]);

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleFolder() }} c={c} onEntries={add} filesLabel={t.addFiles} folderLabel={t.addFolder} hint={t.dropHint} compact={!!root} onBusy={setLoading} title={t.dropTitle} />
      {loading && <ProgressBar value={null} label={t.reading} />}
      {root && (
        <>
          <Stats>
            <Stat label={t.totalSize} value={formatBytes(root.size)} hint={`${root.size.toLocaleString()} ${t.bytes}`} />
            <Stat label={t.files} value={root.files.toLocaleString()} />
            <Stat label={t.folders} value={countDirs(root).toLocaleString()} />
            <Stat label={t.largest} value={largest[0] ? formatBytes(largest[0].file.size) : "-"} hint={largest[0]?.file.name} />
          </Stats>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "tree", label: t.viewTree },
                { value: "map", label: t.viewMap },
              ]}
            />
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEntries([])}>
                {c.clear}
              </Button>
              <DownloadButton data={csv} filename="file-sizes.csv" type="text/csv" c={c} label={t.exportCsv} />
            </div>
          </div>

          {view === "tree" ? (
            <TreeTable root={root} open={open} toggle={toggle} t={t} />
          ) : (
            mapNode && (
              <Panel className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Button size="sm" variant="secondary" disabled={mapNode === root} onClick={() => setMapPath(mapNode.path.includes("/") ? mapNode.path.slice(0, mapNode.path.lastIndexOf("/")) : null)}>
                    {t.up}
                  </Button>
                  <span className="truncate font-medium text-text-primary" dir="auto">
                    {mapNode.path || mapNode.name}
                  </span>
                  <span className="text-text-tertiary tabular-nums">{formatBytes(mapNode.size)}</span>
                </div>
                <div className="relative h-[28rem] w-full overflow-hidden rounded-xl border border-border bg-surface-section">
                  {rects.map((r) => {
                    const big = r.w > 8 && r.h > 6;
                    return (
                      <button
                        type="button"
                        key={r.node.path}
                        title={`${r.node.path} · ${formatBytes(r.node.size)}`}
                        onClick={() => r.node.dir && setMapPath(r.node.path)}
                        className={`absolute overflow-hidden border border-surface-card p-1 text-start text-[11px] leading-tight ${r.node.dir ? "cursor-pointer bg-brand-primary/25 hover:bg-brand-primary/40" : "cursor-default bg-surface-card hover:bg-surface-page"}`}
                        style={{ insetInlineStart: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}
                      >
                        {big && (
                          <>
                            <span className="block truncate font-medium text-text-primary" dir="auto">
                              {r.node.name}
                            </span>
                            <span className="block text-text-secondary tabular-nums">{formatBytes(r.node.size)}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-text-tertiary">{t.mapHint}</p>
              </Panel>
            )
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <DataTable
              title={<h2 className="text-sm font-semibold text-text-primary">{t.biggestFiles}</h2>}
              caption={t.biggestFiles}
              dense
              maxHeight="24rem"
              rows={largest}
              rowKey={(e) => e.path}
              columns={[
                {
                  key: "name",
                  header: t.name,
                  render: (e) => (
                    <div className="grid min-w-0">
                      <span className="truncate" dir="auto" title={e.path}>
                        {e.path.split("/").pop()}
                      </span>
                      <span className="truncate text-xs text-text-tertiary" dir="auto" title={e.path}>
                        {e.path.includes("/") ? `${e.path.slice(0, e.path.lastIndexOf("/"))} · ` : ""}
                        {fmtDate(e.file.lastModified)}
                      </span>
                    </div>
                  ),
                  className: "w-full max-w-0",
                },
                { key: "size", header: t.size, numeric: true, render: (e) => formatBytes(e.file.size) },
              ]}
            />
            <DataTable
              title={<h2 className="text-sm font-semibold text-text-primary">{t.byType}</h2>}
              caption={t.byType}
              dense
              maxHeight="24rem"
              rows={byExt.map(([ext, v]) => ({ ext, ...v }))}
              rowKey={(r) => r.ext}
              columns={[
                { key: "ext", header: t.extension, mono: true, render: (r) => (r.ext === "-" ? t.noExt : `.${r.ext}`) },
                { key: "n", header: t.count, numeric: true, render: (r) => r.n.toLocaleString() },
                { key: "size", header: t.size, numeric: true, render: (r) => formatBytes(r.size) },
                { key: "share", header: t.share, width: "7rem", render: (r) => <Bar pct={root.size ? (r.size / root.size) * 100 : 0} /> },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
