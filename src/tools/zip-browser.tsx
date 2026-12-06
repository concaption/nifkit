"use client";
import { useMemo, useState } from "react";
import { ChevronRight, File as FileIcon, Folder, FolderOpen } from "@/components/icons";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { DataTable, ErrorText, FileDrop, Panel, formatBytes, fmt, type ToolProps, ProgressBar, EmptyState } from "./kit";
import { withImpliedDirs, type ArcEntry } from "./_files/archive";
import { ArchivePreview } from "./_files/ArchivePreview";
import { ARCHIVE_ACCEPT, useArchive } from "./_files/useArchive";
import { fmtDate, Stat, Stats } from "./_files/ui";
import { dirOf } from "./_files/entries";
import { sampleZip } from "./_files/sample";

type Node = ArcEntry & { total: number; ctotal: number; count: number };
type Item = { kind: "up" } | { kind: "empty" } | { kind: "node"; n: Node };

export default function ZipBrowser({ t, c }: ToolProps) {
  const { file, arc, busy, err, open } = useArchive(t);
  const [cwd, setCwd] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("name");
  const [sel, setSel] = useState<ArcEntry | null>(null);

  const nodes = useMemo(() => {
    if (!arc) return [] as Node[];
    const all = withImpliedDirs(arc.entries);
    const agg = new Map<string, { total: number; ctotal: number; count: number }>();
    for (const e of all) {
      if (e.dir) continue;
      let d = dirOf(e.path);
      for (;;) {
        const a = agg.get(d) ?? { total: 0, ctotal: 0, count: 0 };
        a.total += e.size ?? 0;
        a.ctotal += e.csize ?? 0;
        a.count++;
        agg.set(d, a);
        if (!d) break;
        d = dirOf(d);
      }
    }
    return all.map((e) => ({ ...e, ...(e.dir ? agg.get(e.path) ?? { total: 0, ctotal: 0, count: 0 } : { total: e.size ?? 0, ctotal: e.csize ?? 0, count: 1 }) }));
  }, [arc]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const items = needle ? nodes.filter((n) => !n.dir && n.path.toLowerCase().includes(needle)) : nodes.filter((n) => dirOf(n.path) === cwd);
    const cmp: Record<string, (a: Node, b: Node) => number> = {
      name: (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }),
      size: (a, b) => b.total - a.total,
      date: (a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0),
    };
    return items.sort((a, b) => (a.dir === b.dir ? cmp[sort](a, b) : a.dir ? -1 : 1));
  }, [nodes, cwd, q, sort]);

  const filesOnly = nodes.filter((n) => !n.dir);
  const total = filesOnly.reduce((a, n) => a + n.total, 0);
  const packed = filesOnly.reduce((a, n) => a + n.ctotal, 0);
  const crumbs = cwd ? cwd.split("/") : [];
  const ratio = (n: Node) => (arc?.kind === "zip" && n.total > 0 && n.ctotal ? `${Math.round((1 - n.ctotal / n.total) * 100)}%` : "");

  return (
    <div className="space-y-4">
      <FileDrop
        c={c}
        compact={!!arc}
        accept={ARCHIVE_ACCEPT}
        onFiles={(f) => {
          setCwd("");
          setSel(null);
          setQ("");
          open(f[0]);
        }}
        hint={t.dropHint}
        sample={arc || busy ? undefined : async () => [await sampleZip()]}
        sampleLabel={t.trySample}
      />
      {busy && <ProgressBar value={null} label={c.processing} />}
      <ErrorText msg={err} />
      {arc && file && (
        <>
          <Stats>
            <Stat label={t.files} value={filesOnly.length.toLocaleString()} hint={fmt(t.folders, { n: nodes.length - filesOnly.length })} />
            <Stat label={t.unpacked} value={formatBytes(total)} />
            <Stat label={t.archiveSize} value={formatBytes(file.size)} hint={arc.kind.toUpperCase()} />
            <Stat label={t.saved} value={total ? `${Math.max(0, Math.round((1 - (packed || file.size) / total) * 100))}%` : "-"} />
          </Stats>
          {arc.comment && (
            <Panel>
              <div className="text-xs font-medium text-text-tertiary">{t.comment}</div>
              <p className="whitespace-pre-wrap text-sm text-text-primary" dir="auto">
                {arc.comment}
              </p>
            </Panel>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} debounceMs={150} />
            </div>
            <Select
              label={t.sortBy}
              size="sm"
              value={sort}
              onChange={setSort}
              containerClassName="w-40"
              options={[
                { value: "name", label: t.sortName },
                { value: "size", label: t.sortSize },
                { value: "date", label: t.sortDate },
              ]}
            />
          </div>
          {!q && (
            <nav aria-label={t.path} className="flex flex-wrap items-center gap-1 text-sm">
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setCwd("")}>
                <FolderOpen size={15} aria-hidden="true" />
                {file.name}
              </Button>
              {crumbs.map((p, i) => (
                <span key={i} className="flex items-center gap-1">
                  <ChevronRight size={14} className="text-text-tertiary rtl:rotate-180" aria-hidden="true" />
                  <Button size="sm" variant="ghost" onClick={() => setCwd(crumbs.slice(0, i + 1).join("/"))}>
                    {p}
                  </Button>
                </span>
              ))}
            </nav>
          )}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <DataTable<Item>
              dense
              maxHeight="36rem"
              caption={t.name}
              rows={[...(cwd && !q ? [{ kind: "up" } as Item] : []), ...list.slice(0, 3000).map((n) => ({ kind: "node", n }) as Item), ...(!list.length ? [{ kind: "empty" } as Item] : [])]}
              rowKey={(r) => (r.kind === "node" ? r.n.path : r.kind)}
              onRowClick={(r) => {
                if (r.kind === "up") setCwd(dirOf(cwd));
                else if (r.kind === "node") {
                  const n = r.n;
                  if (n.dir) {
                    setCwd(n.path);
                    setQ("");
                  } else setSel(n);
                }
              }}
              rowProps={(r) => (r.kind === "node" ? { "aria-selected": sel?.path === r.n.path } : r.kind === "empty" ? { tabIndex: -1, className: "cursor-default hover:bg-transparent" } : {})}
              rowClassName={(r) => (r.kind === "node" && sel?.path === r.n.path ? "bg-brand-primary-light/50" : undefined)}
              columns={[
                {
                  key: "name",
                  header: t.name,
                  className: "max-w-0 w-full",
                  render: (r) =>
                    r.kind === "up" ? (
                      <span className="flex items-center gap-2 text-text-secondary">
                        <Folder size={16} aria-hidden="true" />
                        ..
                      </span>
                    ) : r.kind === "empty" ? (
                      <span className="text-text-tertiary">{t.empty}</span>
                    ) : (
                      <span className="flex w-full min-w-0 items-center gap-2">
                        {r.n.dir ? <Folder size={16} className="shrink-0 text-brand-primary" aria-hidden="true" /> : <FileIcon size={16} className="shrink-0 text-text-tertiary" aria-hidden="true" />}
                        <span className="truncate" dir="auto" title={r.n.path}>
                          {q ? r.n.path : r.n.path.split("/").pop()}
                        </span>
                        {r.n.dir && <span className="shrink-0 text-xs text-text-tertiary">{r.n.count.toLocaleString()}</span>}
                      </span>
                    ),
                },
                { key: "size", header: t.size, numeric: true, render: (r) => (r.kind !== "node" ? "" : r.n.size === null && !r.n.dir ? "?" : formatBytes(r.n.total)) },
                {
                  key: "packed",
                  header: t.packed,
                  numeric: true,
                  className: "hidden text-text-secondary sm:table-cell",
                  render: (r) =>
                    r.kind !== "node" ? "" : (
                      <>
                        {arc.kind === "zip" ? formatBytes(r.n.ctotal) : "-"}
                        {ratio(r.n) && <span className="ms-1 text-xs text-text-tertiary">({ratio(r.n)})</span>}
                      </>
                    ),
                },
                { key: "date", header: t.modified, className: "hidden text-text-secondary xl:table-cell", render: (r) => (r.kind !== "node" || r.n.dir ? "" : fmtDate(r.n.date)) },
              ]}
            />
            <Panel className="min-w-0">
              {sel ? (
                <ArchivePreview entry={sel} c={c} labels={{ prev: t.prev, next: t.next, goto: t.goto, range: t.range, truncated: t.previewTruncated, failed: t.previewFailed }} />
              ) : (
                <EmptyState bare compact title={t.pickFile} />
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
