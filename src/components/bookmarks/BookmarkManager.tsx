"use client";
// The bookmark manager (/<locale>/bookmarks/). Data lives in localStorage "nifkit:bookmarks" (src/lib/bookmarks.ts).
// Lists render 200 rows at a time, so a few thousand bookmarks stay smooth.
import { intlLocale } from "@/lib/i18n";
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bookmark as BookmarkIcon,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Folder as FolderIcon,
  FolderPlus,
  Inbox,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from "@/components/icons";
import Modal from "@/components/Modal";
import SiteTile from "@/components/start/SiteTile";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import {
  addBookmark,
  addFolder,
  cleanUrl,
  countExisting,
  deleteBookmarks,
  deleteFolder,
  editBookmark,
  findDuplicates,
  getBookmarks,
  hostOf,
  importParsed,
  mergeDuplicates,
  moveBookmarks,
  movePin,
  parseBookmarksHtml,
  renameFolder,
  togglePin,
  toBookmarksHtml,
  useBookmarks,
  type Bookmark,
  type Folder,
  type ParseResult,
} from "@/lib/bookmarks";
import { useStart } from "@/lib/start";
import { cn } from "@/lib/utils";

type Ui = Record<string, string>;
type View = "all" | "pinned" | "none" | string;
const PAGE = 200;

const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

function download(name: string, type: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function BookmarkManager({ ui, locale }: { ui: Ui; locale: string }) {
  const data = useBookmarks();
  const { icons } = useStart();
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Bookmark | "new" | null>(null);
  const [folderDlg, setFolderDlg] = useState<{ mode: "new" | "rename" | "delete"; folder?: Folder; parent: string | null } | null>(null);
  const [parsed, setParsed] = useState<(ParseResult & { existing: number }) | null>(null);
  const [dupes, setDupes] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [status, setStatus] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const dq = useDeferredValue(q);

  const folderById = useMemo(() => new Map(data.folders.map((f) => [f.id, f])), [data.folders]);
  const folderLabel = (id: string | null) => {
    const f = id ? folderById.get(id) : null;
    if (!f) return ui.bmUnfiled;
    const p = f.parent ? folderById.get(f.parent) : null;
    return p ? `${p.name} / ${f.name}` : f.name;
  };
  const tops = data.folders.filter((f) => !f.parent);
  const kids = (id: string) => data.folders.filter((f) => f.parent === id);
  const counts = useMemo(() => {
    const c = new Map<string | null, number>();
    for (const b of data.items) c.set(b.folder, (c.get(b.folder) ?? 0) + 1);
    return c;
  }, [data.items]);
  const countIn = (id: string) => (counts.get(id) ?? 0) + kids(id).reduce((n, k) => n + (counts.get(k.id) ?? 0), 0);
  const pinned = new Set(data.pins);

  const list = useMemo(() => {
    let items: Bookmark[];
    if (view === "pinned") {
      const by = new Map(data.items.map((b) => [b.id, b]));
      items = data.pins.map((p) => by.get(p)!).filter(Boolean);
    } else if (view === "all") items = data.items;
    else if (view === "none") items = data.items.filter((b) => !b.folder || !folderById.has(b.folder));
    else {
      const ids = new Set([view, ...data.folders.filter((f) => f.parent === view).map((f) => f.id)]);
      items = data.items.filter((b) => b.folder && ids.has(b.folder));
    }
    if (tag) items = items.filter((b) => b.tags.includes(tag));
    const terms = dq.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length) items = items.filter((b) => {
      const hay = `${b.title} ${b.url} ${b.tags.join(" ")}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    return items;
  }, [data, view, tag, dq, folderById]);

  const pick = (v: View) => {
    setView(v);
    setLimit(PAGE);
    setSel(new Set());
  };
  const toggleSel = (id: string, on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const folderOptions = [{ value: "", label: ui.bmUnfiled }, ...tops.flatMap((f) => [{ value: f.id, label: f.name }, ...kids(f.id).map((k) => ({ value: k.id, label: `${f.name} / ${k.name}` }))])];
  const viewOptions = [
    { value: "all", label: `${ui.bmAll} (${data.items.length})` },
    { value: "pinned", label: `${ui.bmPinned} (${data.pins.length})` },
    { value: "none", label: `${ui.bmUnfiled} (${counts.get(null) ?? 0})` },
    ...tops.flatMap((f) => [{ value: f.id, label: `${f.name} (${countIn(f.id)})` }, ...kids(f.id).map((k) => ({ value: k.id, label: `${f.name} / ${k.name} (${counts.get(k.id) ?? 0})` }))]),
  ];

  async function onFile(f: File) {
    const res = parseBookmarksHtml(await f.text());
    setParsed({ ...res, existing: countExisting(res.items) });
  }
  const dupGroups = useMemo(() => (dupes ? findDuplicates(data.items) : []), [dupes, data.items]);
  const today = new Date().toISOString().slice(0, 10);
  const empty = data.items.length === 0;
  const activeFolder = view !== "all" && view !== "pinned" && view !== "none" ? folderById.get(view) : undefined;

  return (
    <div className="pb-10">
      <div className="pt-10 sm:pt-14">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary">{ui.bmTitle}</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-text-secondary">{ui.bmDesc}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => file.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            {ui.bmImport}
          </Button>
          {!empty && (
            <>
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download(`nifkit-bookmarks-${today}.html`, "text/html", toBookmarksHtml(getBookmarks()))}>
                <Download size={14} aria-hidden="true" />
                {ui.bmExportHtml}
              </Button>
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download(`nifkit-bookmarks-${today}.json`, "application/json", JSON.stringify(getBookmarks(), null, 2))}>
                <Download size={14} aria-hidden="true" />
                {ui.bmExportJson}
              </Button>
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => setDupes(true)}>
                <Copy size={14} aria-hidden="true" />
                {ui.bmDuplicates}
              </Button>
            </>
          )}
          <Button variant="primary" size="sm" className="gap-1.5 sm:ms-auto" onClick={() => setEditing("new")}>
            <Plus size={14} aria-hidden="true" />
            {ui.bmAdd}
          </Button>
        </div>
      </div>
      <input
        ref={file}
        type="file"
        accept=".html,.htm,text/html"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
      <p role="status" aria-live="polite" className={cn("text-[13px] text-semantic-success", status ? "mt-4" : "sr-only")}>
        {status}
      </p>

      {empty ? (
        <EmptyState ui={ui} onImport={() => file.current?.click()} onAdd={() => setEditing("new")} />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
          {/* Folders: a sidebar on large screens, a select on small ones. */}
          <nav aria-label={ui.bmFolders} className="hidden lg:block">
            <ul className="space-y-0.5">
              <NavItem active={view === "all"} onClick={() => pick("all")} icon={<BookmarkIcon size={15} />} label={ui.bmAll} count={data.items.length} />
              <NavItem active={view === "pinned"} onClick={() => pick("pinned")} icon={<Pin size={15} />} label={ui.bmPinned} count={data.pins.length} />
              <NavItem active={view === "none"} onClick={() => pick("none")} icon={<Inbox size={15} />} label={ui.bmUnfiled} count={counts.get(null) ?? 0} />
            </ul>
            <div className="mb-1 mt-5 flex items-center justify-between px-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-wider text-text-tertiary">{ui.bmFolders}</h2>
              <IconButton label={ui.bmNewFolder} size="sm" onClick={() => setFolderDlg({ mode: "new", parent: null })}>
                <FolderPlus aria-hidden="true" />
              </IconButton>
            </div>
            <ul className="space-y-0.5">
              {tops.map((f) => (
                <li key={f.id}>
                  <ul className="space-y-0.5">
                    <NavItem active={view === f.id} onClick={() => pick(f.id)} icon={<FolderIcon size={15} />} label={f.name} count={countIn(f.id)} />
                    {kids(f.id).map((k) => (
                      <NavItem key={k.id} indent active={view === k.id} onClick={() => pick(k.id)} icon={<FolderIcon size={14} />} label={k.name} count={counts.get(k.id) ?? 0} />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="lg:hidden sm:w-56">
                <Select size="sm" value={view} onChange={(v) => pick(v)} options={viewOptions} aria-label={ui.bmFolders} />
              </div>
              <SearchInput value={q} onChange={(v) => { setQ(v); setLimit(PAGE); }} debounceMs={120} placeholder={ui.bmSearch} ariaLabel={ui.bmSearch} size="sm" className="min-w-0 flex-1" />
              <Button variant="ghost" size="sm" className="gap-1.5 lg:hidden" onClick={() => setFolderDlg({ mode: "new", parent: null })}>
                <FolderPlus size={14} aria-hidden="true" />
                {ui.bmNewFolder}
              </Button>
            </div>

            {activeFolder && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px] text-text-secondary">
                <FolderIcon size={14} aria-hidden="true" />
                <span className="font-medium text-text-primary">{folderLabel(activeFolder.id)}</span>
                <Button variant="ghost" size="sm" className="gap-1" onClick={() => setFolderDlg({ mode: "rename", folder: activeFolder, parent: activeFolder.parent })}>
                  <Pencil size={13} aria-hidden="true" />
                  {ui.bmRenameFolder}
                </Button>
                {!activeFolder.parent && (
                  <Button variant="ghost" size="sm" className="gap-1" onClick={() => setFolderDlg({ mode: "new", parent: activeFolder.id })}>
                    <FolderPlus size={13} aria-hidden="true" />
                    {ui.bmSubfolder}
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="gap-1 hover:text-semantic-error" onClick={() => setFolderDlg({ mode: "delete", folder: activeFolder, parent: activeFolder.parent })}>
                  <Trash2 size={13} aria-hidden="true" />
                  {ui.bmDeleteFolder}
                </Button>
              </div>
            )}

            <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2 text-[13px] text-text-secondary">
              <Checkbox
                checked={list.length > 0 && list.slice(0, limit).every((b) => sel.has(b.id))}
                indeterminate={sel.size > 0 && !list.slice(0, limit).every((b) => sel.has(b.id))}
                onChange={(on) => setSel(on ? new Set(list.slice(0, limit).map((b) => b.id)) : new Set())}
                aria-label={ui.bmSelectAll}
                className="ms-3"
              />
              {sel.size > 0 ? (
                <>
                  <span className="font-medium text-text-primary">{fmt(ui.bmSelected, { count: sel.size })}</span>
                  <div className="w-48">
                    <Select
                      size="sm"
                      placeholder={ui.bmMoveTo}
                      value=""
                      options={folderOptions}
                      aria-label={ui.bmMoveTo}
                      onChange={(v) => {
                        moveBookmarks([...sel], v || null);
                        setSel(new Set());
                      }}
                    />
                  </div>
                  {confirmDel ? (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => setConfirmDel(false)}>
                        {ui.cancel}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          deleteBookmarks([...sel]);
                          setSel(new Set());
                          setConfirmDel(false);
                        }}
                      >
                        {fmt(ui.bmDeleteConfirm, { count: sel.size })}
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="sm" className="gap-1 hover:text-semantic-error" onClick={() => setConfirmDel(true)}>
                      <Trash2 size={13} aria-hidden="true" />
                      {ui.bmDelete}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setSel(new Set())}>
                    {ui.bmClearSel}
                  </Button>
                </>
              ) : (
                <span>{fmt(ui.bmCount, { count: list.length })}</span>
              )}
              {tag && (
                <button type="button" onClick={() => setTag("")} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-section px-2 py-0.5 text-xs font-medium text-text-primary hover:border-border-hover" aria-label={`${ui.removeFilter}: ${tag}`}>
                  <Tag size={12} aria-hidden="true" />
                  {tag}
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>

            {list.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-text-secondary">{view === "pinned" && !q && !tag ? ui.bmPinnedEmpty : ui.bmNoMatch}</p>
            ) : (
              <ul className="mt-1 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
                {list.slice(0, limit).map((b, i) => (
                  <li key={b.id} className="group flex items-center gap-3 px-3 py-2.5 hover:bg-surface-section/60">
                    <Checkbox checked={sel.has(b.id)} onChange={(on) => toggleSel(b.id, on)} aria-label={b.title} />
                    <SiteTile title={b.title} url={b.url} icons={icons} />
                    <div className="min-w-0 flex-1">
                      <a href={b.url} target="_blank" rel="noopener noreferrer" className="block truncate text-[14px] font-medium text-text-primary hover:underline" dir="auto" title={b.url}>
                        {b.title}
                      </a>
                      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-text-tertiary">
                        <span dir="ltr" className="truncate">{hostOf(b.url)}</span>
                        {view === "all" && b.folder && folderById.has(b.folder) && (
                          <span className="inline-flex min-w-0 items-center gap-1 truncate">
                            <FolderIcon size={11} aria-hidden="true" />
                            {folderLabel(b.folder)}
                          </span>
                        )}
                        {b.tags.map((t) => (
                          <button key={t} type="button" onClick={() => setTag(t)} className="rounded-md bg-surface-section px-1.5 py-px text-xs text-text-secondary hover:text-text-primary">
                            #{t}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {view === "pinned" && (
                        <>
                          <IconButton label={ui.startMoveUp} size="sm" disabled={i === 0} onClick={() => movePin(b.id, -1)}>
                            <ChevronUp aria-hidden="true" />
                          </IconButton>
                          <IconButton label={ui.startMoveDown} size="sm" disabled={i === list.length - 1} onClick={() => movePin(b.id, 1)}>
                            <ChevronDown aria-hidden="true" />
                          </IconButton>
                        </>
                      )}
                      <IconButton label={pinned.has(b.id) ? ui.bmUnpin : ui.bmPin} size="sm" active={pinned.has(b.id)} onClick={() => togglePin(b.id)} className={pinned.has(b.id) ? "text-brand-primary" : ""}>
                        {pinned.has(b.id) ? <Pin aria-hidden="true" className="fill-current" /> : <Pin aria-hidden="true" />}
                      </IconButton>
                      <IconButton label={ui.bmEdit} size="sm" onClick={() => setEditing(b)}>
                        <Pencil aria-hidden="true" />
                      </IconButton>
                      <IconButton label={ui.bmDelete} size="sm" variant="danger" onClick={() => deleteBookmarks([b.id])}>
                        <Trash2 aria-hidden="true" />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {list.length > limit && (
              <div className="mt-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                  {fmt(ui.bmShowMore, { count: Math.min(PAGE, list.length - limit) })}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      <EditDialog
        ui={ui}
        target={editing}
        folderOptions={folderOptions}
        defaultFolder={activeFolder?.id ?? null}
        pinned={editing && editing !== "new" ? pinned.has(editing.id) : view === "pinned"}
        onClose={() => setEditing(null)}
      />
      <FolderDialog ui={ui} state={folderDlg} tops={tops} onClose={() => setFolderDlg(null)} onDeleted={() => pick("all")} />
      <Modal
        open={!!parsed}
        onClose={() => setParsed(null)}
        title={ui.bmImportTitle}
        closeLabel={ui.startClose}
        footer={
          parsed && parsed.items.length - parsed.existing > 0 ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setParsed(null)}>
                {ui.cancel}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const n = importParsed(parsed.items);
                  setParsed(null);
                  setStatus(n < 0 ? ui.bmFull : fmt(ui.bmImported, { count: n.toLocaleString(intlLocale(locale)) }));
                  pick("all");
                }}
              >
                {fmt(ui.bmImportDo, { count: (parsed.items.length - parsed.existing).toLocaleString(intlLocale(locale)) })}
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setParsed(null)}>
              {ui.startDone}
            </Button>
          )
        }
      >
        {parsed && (
          <div className="space-y-2 text-[14px] leading-6 text-text-secondary">
            {parsed.items.length === 0 ? (
              <p>{ui.bmImportNone}</p>
            ) : (
              <>
                <p className="text-text-primary">{fmt(ui.bmImportFound, { count: parsed.items.length.toLocaleString(intlLocale(locale)), folders: parsed.folders.toLocaleString(intlLocale(locale)) })}</p>
                {parsed.existing > 0 && <p>{fmt(ui.bmImportExisting, { count: parsed.existing.toLocaleString(intlLocale(locale)) })}</p>}
              </>
            )}
            {parsed.skipped > 0 && <p>{fmt(ui.bmImportSkipped, { count: parsed.skipped.toLocaleString(intlLocale(locale)) })}</p>}
          </div>
        )}
      </Modal>
      <Modal
        open={dupes}
        onClose={() => setDupes(false)}
        title={ui.bmDuplicates}
        closeLabel={ui.startClose}
        wide
        footer={
          dupGroups.length ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                mergeDuplicates(dupGroups);
                setStatus(ui.bmMerged);
              }}
            >
              {ui.bmMergeAll}
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setDupes(false)}>
              {ui.startDone}
            </Button>
          )
        }
      >
        {!dupGroups.length ? (
          <p className="text-[14px] text-text-secondary">{ui.bmNoDuplicates}</p>
        ) : (
          <>
            <p className="text-[14px] text-text-primary">{fmt(ui.bmDupGroups, { count: dupGroups.length })}</p>
            <p className="mt-1 text-[13px] text-text-secondary">{ui.bmDupHelp}</p>
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {dupGroups.slice(0, 100).map((g) => (
                <li key={g[0].id} className="flex items-center gap-3 px-3 py-2">
                  <SiteTile title={g[0].title} url={g[0].url} icons={icons} className="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-text-primary" dir="auto">{g[0].title}</p>
                    <p className="truncate text-[12px] text-text-tertiary" dir="ltr">
                      {g[0].url}
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] tabular-nums text-text-secondary">×{g.length}</span>
                  <Button variant="secondary" size="sm" onClick={() => mergeDuplicates([g])}>
                    {ui.bmMerge}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Modal>
    </div>
  );
}

function NavItem({ active, onClick, icon, label, count, indent }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; count: number; indent?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none",
          indent && "ps-7",
          active ? "bg-surface-section font-medium text-text-primary" : "text-text-secondary hover:bg-surface-section/60 hover:text-text-primary",
        )}
      >
        <span aria-hidden="true" className="shrink-0 text-text-tertiary">
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate" dir="auto">
          {label}
        </span>
        <span className="shrink-0 text-[12px] tabular-nums text-text-tertiary">{count}</span>
      </button>
    </li>
  );
}

function EmptyState({ ui, onImport, onAdd }: { ui: Ui; onImport: () => void; onAdd: () => void }) {
  return (
    <div className="mt-8 rounded-2xl border border-border bg-surface-card p-6 shadow-xs sm:p-8">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-surface-section text-text-secondary" aria-hidden="true">
        <BookmarkIcon size={20} />
      </span>
      <h2 className="mt-4 text-[18px] font-semibold text-text-primary">{ui.bmEmptyTitle}</h2>
      <p className="mt-1 text-sm text-text-secondary">{ui.bmEmptyDesc}</p>
      <ol className="mt-3 list-decimal space-y-1 ps-5 text-[14px] leading-6 text-text-primary marker:text-text-tertiary">
        <li>
          {ui.bmEmptyStep1.split("chrome://bookmarks")[0]}
          <code dir="ltr" className="rounded-sm bg-surface-section px-1 py-0.5 text-[13px]">chrome://bookmarks</code>
          {ui.bmEmptyStep1.split("chrome://bookmarks")[1]}
        </li>
        <li>{ui.bmEmptyStep2}</li>
        <li>{ui.bmEmptyStep3}</li>
      </ol>
      <p className="mt-3 text-[13px] text-text-secondary">{ui.bmEmptyOther}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" className="gap-1.5" onClick={onImport}>
          <Upload size={14} aria-hidden="true" />
          {ui.bmImport}
        </Button>
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={onAdd}>
          <Plus size={14} aria-hidden="true" />
          {ui.bmAdd}
        </Button>
      </div>
    </div>
  );
}

function EditDialog({
  ui,
  target,
  folderOptions,
  defaultFolder,
  pinned,
  onClose,
}: {
  ui: Ui;
  target: Bookmark | "new" | null;
  folderOptions: { value: string; label: string }[];
  defaultFolder: string | null;
  pinned: boolean;
  onClose: () => void;
}) {
  const [key, setKey] = useState<unknown>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [folder, setFolder] = useState("");
  const [tags, setTags] = useState("");
  const [pin, setPin] = useState(false);
  const [err, setErr] = useState("");
  // Reset the fields whenever a different bookmark (or "new") is opened.
  if (target !== key) {
    setKey(target);
    const b = target && target !== "new" ? target : null;
    setTitle(b?.title ?? "");
    setUrl(b?.url ?? "");
    setFolder(b ? b.folder ?? "" : defaultFolder ?? "");
    setTags(b?.tags.join(", ") ?? "");
    setPin(pinned);
    setErr("");
  }
  const save = () => {
    const u = cleanUrl(url);
    if (!u) return setErr(ui.bmInvalidUrl);
    const tagList = [...new Set(tags.split(/[,，、،]/).map((t) => t.trim()).filter(Boolean))];
    if (target === "new") addBookmark({ title, url: u, folder: folder || null, tags: tagList, pin });
    else if (target) {
      editBookmark(target.id, { title: title.trim() || hostOf(u), url: u, folder: folder || null, tags: tagList });
      if (pin !== pinned) togglePin(target.id);
    }
    onClose();
  };
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target === "new" ? ui.bmAdd : ui.bmEdit}
      closeLabel={ui.startClose}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {ui.cancel}
          </Button>
          <Button variant="primary" size="sm" onClick={save}>
            {ui.bmSave}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input label={ui.bmUrl} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="example.com" dir="ltr" inputMode="url" error={err || undefined} />
        <Input label={ui.bmName} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
        <Select label={ui.bmFolder} value={folder} onChange={setFolder} options={folderOptions} />
        <Input label={ui.bmTags} value={tags} onChange={(e) => setTags(e.target.value)} placeholder={ui.bmTagsHint} dir="auto" />
        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[14px] text-text-primary">{ui.bmPin}</span>
          <Switch checked={pin} onChange={setPin} aria-label={ui.bmPin} />
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function FolderDialog({
  ui,
  state,
  tops,
  onClose,
  onDeleted,
}: {
  ui: Ui;
  state: { mode: "new" | "rename" | "delete"; folder?: Folder; parent: string | null } | null;
  tops: Folder[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [key, setKey] = useState<unknown>(null);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  if (state !== key) {
    setKey(state);
    setName(state?.mode === "rename" ? state.folder?.name ?? "" : "");
    setParent(state?.parent ?? "");
  }
  if (!state) return null;
  const del = state.mode === "delete";
  const save = () => {
    if (del && state.folder) {
      deleteFolder(state.folder.id);
      onDeleted();
    } else if (name.trim()) {
      if (state.mode === "rename" && state.folder) renameFolder(state.folder.id, name);
      else addFolder(name, parent || null);
    } else return;
    onClose();
  };
  const title = del ? ui.bmDeleteFolder : state.mode === "rename" ? ui.bmRenameFolder : state.parent ? ui.bmSubfolder : ui.bmNewFolder;
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      closeLabel={ui.startClose}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {ui.cancel}
          </Button>
          <Button variant={del ? "danger" : "primary"} size="sm" onClick={save}>
            {del ? ui.bmDelete : ui.bmSave}
          </Button>
        </>
      }
    >
      {del ? (
        <p className="text-[14px] leading-6 text-text-secondary">
          <span className="font-medium text-text-primary" dir="auto">{state.folder?.name}</span>: {ui.bmDeleteFolderDesc}
        </p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input label={ui.bmFolderName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
          {state.mode === "new" && (
            <Select label={ui.bmParent} value={parent} onChange={setParent} options={[{ value: "", label: ui.bmTopLevel }, ...tops.map((f) => ({ value: f.id, label: f.name }))]} />
          )}
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
