"use client";
// Sidebar: the collection tree (rename, duplicate, delete, move, drag and drop, per-row menu) and request history.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Close, Folder, FolderOpen, FolderPlus, History as HistoryIcon, Import, Layers, MoreHorizontal, Plus, Search, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt, Segmented } from "../kit";
import { statusTone } from "./format";
import { containsId, countRequests, findPath } from "./tree";
import { methodColor, type Collection, type HistoryEntry, type Node } from "./types";

const TONE = { success: "text-semantic-success", info: "text-text-secondary", warning: "text-semantic-warning", error: "text-semantic-error", default: "text-text-secondary" } as const;

export type NodeAction = "open" | "openNew" | "addRequest" | "addFolder" | "rename" | "duplicate" | "delete" | "moveUp" | "moveDown" | "settings" | "export";
export type DropPos = "before" | "after" | "inside";

type Props = {
  t: Record<string, string>;
  collections: Collection[];
  history: HistoryEntry[];
  activeRef: { col: string; id: string } | null;
  view: "collections" | "history";
  setView: (v: "collections" | "history") => void;
  onAction: (a: NodeAction, col: string, id: string | null) => void;
  onRename: (col: string, id: string | null, name: string) => void;
  onToggle: (col: string, id: string | null) => void;
  onDrop: (fromCol: string, id: string, toCol: string, target: string | null, pos: DropPos) => void;
  onNewCollection: () => void;
  onImport: () => void;
  onOpenHistory: (h: HistoryEntry) => void;
  onDeleteHistory: (id: string) => void;
  onClearHistory: () => void;
  renaming: { col: string; id: string | null } | null;
  setRenaming: (r: { col: string; id: string | null } | null) => void;
  onClose: () => void;
};

function Menu({ anchor, items, onClose }: { anchor: HTMLElement; items: ({ label: string; onSelect: () => void; danger?: boolean } | null)[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const h = box.current?.offsetHeight ?? 200;
    const w = 200;
    const rtl = getComputedStyle(anchor).direction === "rtl";
    const left = rtl ? Math.max(4, r.left) : Math.max(4, Math.min(r.right - w, window.innerWidth - w - 4));
    const top = r.bottom + h + 8 > window.innerHeight ? Math.max(4, r.top - h - 4) : r.bottom + 4;
    setPos({ top, left });
    box.current?.querySelector<HTMLElement>("button")?.focus();
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = e.target as globalThis.Node;
      if (!box.current?.contains(el) && !anchor.contains(el)) onClose();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [anchor, onClose]);
  return (
    <div
      ref={box}
      role="menu"
      style={{ position: "fixed", top: pos.top, left: pos.left }}
      onKeyDown={(e) => {
        const btns = Array.from(box.current?.querySelectorAll<HTMLElement>("button") ?? []);
        const i = btns.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown") (e.preventDefault(), btns[(i + 1) % btns.length]?.focus());
        if (e.key === "ArrowUp") (e.preventDefault(), btns[(i - 1 + btns.length) % btns.length]?.focus());
        if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), onClose(), anchor.focus());
      }}
      className="animate-dropdown-in z-[75] w-[200px] rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
    >
      {items.map((it, i) =>
        it === null ? (
          <div key={i} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              it.onSelect();
            }}
            className={cn("flex w-full rounded-lg px-2 py-1.5 text-start text-[13px] outline-none hover:bg-surface-section focus-visible:bg-surface-section touch:min-h-10", it.danger ? "text-semantic-error" : "text-text-primary")}
          >
            {it.label}
          </button>
        ),
      )}
    </div>
  );
}

function RenameInput({ value, onDone, label }: { value: string; onDone: (v: string | null) => void; label: string }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const finish = (x: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(x);
  };
  return (
    <input
      autoFocus
      dir="auto"
      aria-label={label}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.preventDefault(), finish(v.trim() || value));
        if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), finish(null));
      }}
      onBlur={() => finish(v.trim() || value)}
      onClick={(e) => e.stopPropagation()}
      className="min-w-0 flex-1 rounded-md border border-brand-primary bg-surface-card px-1.5 py-0.5 text-[13px] text-text-primary outline-none"
    />
  );
}

export function Sidebar(p: Props) {
  const { t } = p;
  const [filter, setFilter] = useState("");
  const [menu, setMenu] = useState<{ anchor: HTMLElement; col: string; node: Node | null } | null>(null);
  const [drag, setDrag] = useState<{ col: string; id: string } | null>(null);
  const [over, setOver] = useState<{ id: string; pos: DropPos } | null>(null);
  const q = filter.trim().toLowerCase();

  const visible = (n: Node): boolean => !q || n.name.toLowerCase().includes(q) || (n.kind === "request" && n.url.toLowerCase().includes(q)) || (n.kind === "folder" && n.items.some(visible));

  const dropPos = (e: React.DragEvent, container: boolean): DropPos => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (container) return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
    return y < 0.5 ? "before" : "after";
  };

  const rowProps = (col: Collection, node: Node | null) => {
    const id = node?.id ?? col.id;
    const isContainer = !node || node.kind === "folder";
    return {
      draggable: !!node && p.renaming?.id !== node.id,
      onDragStart: (e: React.DragEvent) => {
        if (!node) return;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-api-node", node.id);
        setDrag({ col: col.id, id: node.id });
      },
      onDragEnd: () => {
        setDrag(null);
        setOver(null);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!drag || drag.id === id) return;
        const src = p.collections.find((c) => c.id === drag.col);
        const moving = src ? findPath(src, drag.id)?.node : null;
        if (moving && node && containsId(moving, node.id)) return;
        e.preventDefault();
        const pos = node ? dropPos(e, isContainer) : "inside";
        if (over?.id !== id || over.pos !== pos) setOver({ id, pos });
      },
      onDragLeave: () => setOver((o) => (o?.id === id ? null : o)),
      onDrop: (e: React.DragEvent) => {
        if (!drag) return;
        e.preventDefault();
        const pos = node ? dropPos(e, isContainer) : "inside";
        p.onDrop(drag.col, drag.id, col.id, node?.id ?? null, pos);
        setDrag(null);
        setOver(null);
      },
    };
  };

  const dropCls = (id: string) => (over?.id === id ? (over.pos === "inside" ? "bg-brand-primary-light" : over.pos === "before" ? "shadow-[inset_0_2px_0_rgb(var(--fx-brand-primary))]" : "shadow-[inset_0_-2px_0_rgb(var(--fx-brand-primary))]") : "");

  const menuItems = (col: Collection, node: Node | null) => {
    const id = node?.id ?? null;
    const a = (x: NodeAction) => () => p.onAction(x, col.id, id);
    if (!node)
      return [
        { label: t.addRequest, onSelect: a("addRequest") },
        { label: t.addFolder, onSelect: a("addFolder") },
        null,
        { label: t.rename, onSelect: () => p.setRenaming({ col: col.id, id: null }) },
        { label: t.duplicate, onSelect: a("duplicate") },
        { label: t.collectionSettings, onSelect: a("settings") },
        { label: t.exportCollection, onSelect: a("export") },
        null,
        { label: t.moveUp, onSelect: a("moveUp") },
        { label: t.moveDown, onSelect: a("moveDown") },
        { label: t.delete, onSelect: a("delete"), danger: true },
      ];
    if (node.kind === "folder")
      return [
        { label: t.addRequest, onSelect: a("addRequest") },
        { label: t.addFolder, onSelect: a("addFolder") },
        null,
        { label: t.rename, onSelect: () => p.setRenaming({ col: col.id, id }) },
        { label: t.duplicate, onSelect: a("duplicate") },
        { label: t.folderSettings, onSelect: a("settings") },
        null,
        { label: t.moveUp, onSelect: a("moveUp") },
        { label: t.moveDown, onSelect: a("moveDown") },
        { label: t.delete, onSelect: a("delete"), danger: true },
      ];
    return [
      { label: t.openNewTab, onSelect: a("openNew") },
      { label: t.rename, onSelect: () => p.setRenaming({ col: col.id, id }) },
      { label: t.duplicate, onSelect: a("duplicate") },
      null,
      { label: t.moveUp, onSelect: a("moveUp") },
      { label: t.moveDown, onSelect: a("moveDown") },
      { label: t.delete, onSelect: a("delete"), danger: true },
    ];
  };

  const MoreBtn = ({ col, node }: { col: Collection; node: Node | null }) => (
    <button
      type="button"
      aria-label={fmt(t.actionsFor, { name: node?.name ?? col.name })}
      aria-haspopup="menu"
      onClick={(e) => {
        e.stopPropagation();
        setMenu({ anchor: e.currentTarget, col: col.id, node });
      }}
      className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-text-tertiary opacity-0 hover:bg-surface-elevated hover:text-text-primary focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100"
    >
      <MoreHorizontal size={14} aria-hidden="true" />
    </button>
  );

  const renderNode = (col: Collection, n: Node, depth: number): ReactNode => {
    if (!visible(n)) return null;
    const pad = { paddingInlineStart: 8 + depth * 14 };
    const renamingThis = p.renaming?.col === col.id && p.renaming.id === n.id;
    if (n.kind === "folder") {
      const open = n.open || !!q;
      return (
        <li key={n.id} role="treeitem" aria-expanded={open} aria-selected={false}>
          <div
            {...rowProps(col, n)}
            onClick={() => p.onToggle(col.id, n.id)}
            onDoubleClick={() => p.setRenaming({ col: col.id, id: n.id })}
            className={cn("group flex h-8 cursor-pointer items-center gap-1.5 rounded-lg pe-1 text-[13px] text-text-primary hover:bg-surface-section", drag?.id === n.id && "opacity-40", dropCls(n.id))}
            style={pad}
          >
            {open ? <ChevronDown size={13} className="shrink-0 text-text-muted" aria-hidden="true" /> : <ChevronRight size={13} className="shrink-0 text-text-muted rtl:rotate-180" aria-hidden="true" />}
            {open ? <FolderOpen size={14} className="shrink-0 text-text-tertiary" aria-hidden="true" /> : <Folder size={14} className="shrink-0 text-text-tertiary" aria-hidden="true" />}
            {renamingThis ? <RenameInput value={n.name} label={t.rename} onDone={(v) => (p.setRenaming(null), v !== null && p.onRename(col.id, n.id, v))} /> : <span className="min-w-0 flex-1 truncate" dir="auto">{n.name}</span>}
            <MoreBtn col={col} node={n} />
          </div>
          {open && <ul role="group">{n.items.map((c) => renderNode(col, c, depth + 1))}</ul>}
        </li>
      );
    }
    const active = p.activeRef?.col === col.id && p.activeRef.id === n.id;
    return (
      <li key={n.id} role="treeitem" aria-selected={active}>
        <div
          {...rowProps(col, n)}
          onClick={() => p.onAction("open", col.id, n.id)}
          onDoubleClick={() => p.setRenaming({ col: col.id, id: n.id })}
          onKeyDown={(e) => {
            if (e.key === "Enter") p.onAction("open", col.id, n.id);
            if (e.key === "F2") p.setRenaming({ col: col.id, id: n.id });
          }}
          tabIndex={0}
          className={cn(
            "group flex h-8 cursor-pointer items-center gap-2 rounded-lg pe-1 text-[13px] outline-none hover:bg-surface-section focus-visible:shadow-focus",
            active ? "bg-brand-primary-light/60 text-text-primary" : "text-text-secondary",
            drag?.id === n.id && "opacity-40",
            dropCls(n.id),
          )}
          style={{ paddingInlineStart: 8 + depth * 14 + 18 }}
        >
          <span className={cn("w-9 shrink-0 font-mono text-[10px] font-bold", methodColor[n.method] ?? "text-text-secondary")}>{n.method === "DELETE" ? "DEL" : n.method === "OPTIONS" ? "OPT" : n.method}</span>
          {renamingThis ? <RenameInput value={n.name} label={t.rename} onDone={(v) => (p.setRenaming(null), v !== null && p.onRename(col.id, n.id, v))} /> : <span className="min-w-0 flex-1 truncate" dir="auto">{n.name || n.url || t.untitled}</span>}
          <MoreBtn col={col} node={n} />
        </div>
      </li>
    );
  };

  // History grouped by day
  const groups = useMemo(() => {
    const out: { label: string; items: HistoryEntry[] }[] = [];
    const today = new Date();
    const dayKey = (d: Date) => d.toDateString();
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    for (const h of p.history) {
      if (q && !`${h.req.method} ${h.req.url} ${h.req.name}`.toLowerCase().includes(q)) continue;
      const d = new Date(h.at);
      const label = dayKey(d) === dayKey(today) ? t.today : dayKey(d) === dayKey(yest) ? t.yesterday : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
      const g = out[out.length - 1];
      if (g?.label === label) g.items.push(h);
      else out.push({ label, items: [h] });
    }
    return out;
  }, [p.history, q, t.today, t.yesterday]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
        <Segmented
          value={p.view}
          onChange={p.setView}
          label={t.sidebar}
          options={[
            { value: "collections", label: t.collections },
            { value: "history", label: t.history },
          ]}
        />
        <div className="ms-auto flex items-center">
          {p.view === "collections" ? (
            <>
              <IconButton size="sm" label={t.newCollection} title={t.newCollection} onClick={p.onNewCollection}>
                <Plus size={15} aria-hidden="true" />
              </IconButton>
              <IconButton size="sm" label={t.import} title={t.import} onClick={p.onImport}>
                <Import size={15} aria-hidden="true" />
              </IconButton>
            </>
          ) : (
            <IconButton size="sm" variant="danger" label={t.clearHistory} title={t.clearHistory} disabled={!p.history.length} onClick={p.onClearHistory}>
              <Trash2 size={15} aria-hidden="true" />
            </IconButton>
          )}
          <span className="lg:hidden">
            <IconButton size="sm" label={t.closeSidebar} onClick={p.onClose}>
              <Close size={15} aria-hidden="true" />
            </IconButton>
          </span>
        </div>
      </div>
      <div className="shrink-0 px-2 py-2">
        <div className="relative">
          <Search size={13} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            dir="auto"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t.filter}
            aria-label={t.filter}
            className="w-full rounded-lg border border-border bg-surface-card py-1 pe-2 ps-7 text-xs outline-none focus:border-brand-primary"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
        {p.view === "collections" ? (
          p.collections.length === 0 ? (
            <div className="space-y-2 p-3 text-center text-xs text-text-tertiary">
              <Layers size={22} className="mx-auto" aria-hidden="true" />
              <p>{t.noCollections}</p>
            </div>
          ) : (
            <ul role="tree" aria-label={t.collections} className="space-y-0.5">
              {p.collections.map((col) => {
                const open = col.open || !!q;
                const renamingThis = p.renaming?.col === col.id && p.renaming.id === null;
                return (
                  <li key={col.id} role="treeitem" aria-expanded={open} aria-selected={false}>
                    <div
                      {...rowProps(col, null)}
                      onClick={() => p.onToggle(col.id, null)}
                      onDoubleClick={() => p.setRenaming({ col: col.id, id: null })}
                      className={cn("group flex h-8 cursor-pointer items-center gap-1.5 rounded-lg pe-1 ps-1.5 text-[13px] font-semibold text-text-primary hover:bg-surface-section", dropCls(col.id))}
                    >
                      {open ? <ChevronDown size={13} className="shrink-0 text-text-muted" aria-hidden="true" /> : <ChevronRight size={13} className="shrink-0 text-text-muted rtl:rotate-180" aria-hidden="true" />}
                      <Layers size={14} className="shrink-0 text-brand-primary" aria-hidden="true" />
                      {renamingThis ? <RenameInput value={col.name} label={t.rename} onDone={(v) => (p.setRenaming(null), v !== null && p.onRename(col.id, null, v))} /> : <span className="min-w-0 flex-1 truncate" dir="auto">{col.name}</span>}
                      <span className="shrink-0 text-[10px] font-normal text-text-muted">{countRequests(col.items)}</span>
                      <MoreBtn col={col} node={null} />
                    </div>
                    {open && (
                      <ul role="group">
                        {col.items.map((n) => renderNode(col, n, 1))}
                        {col.items.length === 0 && (
                          <li className="flex items-center gap-2 py-1 ps-8 text-xs text-text-tertiary">
                            <button type="button" className="inline-flex items-center gap-1 text-brand-primary hover:underline" onClick={() => p.onAction("addRequest", col.id, null)}>
                              <Plus size={12} aria-hidden="true" />
                              {t.addRequest}
                            </button>
                            <button type="button" className="inline-flex items-center gap-1 text-brand-primary hover:underline" onClick={() => p.onAction("addFolder", col.id, null)}>
                              <FolderPlus size={12} aria-hidden="true" />
                              {t.addFolder}
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : groups.length === 0 ? (
          <div className="space-y-2 p-3 text-center text-xs text-text-tertiary">
            <HistoryIcon size={22} className="mx-auto" aria-hidden="true" />
            <p>{t.noHistory}</p>
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="mb-2">
              <p className="sticky top-0 z-[1] bg-surface-card px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{g.label}</p>
              <ul className="space-y-0.5">
                {g.items.map((h) => (
                  <li key={h.id} className="group flex items-center rounded-lg hover:bg-surface-section">
                    <button type="button" onClick={() => p.onOpenHistory(h)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-start" title={h.req.url}>
                      <span className={cn("w-9 shrink-0 font-mono text-[10px] font-bold", methodColor[h.req.method] ?? "text-text-secondary")}>{h.req.method === "DELETE" ? "DEL" : h.req.method === "OPTIONS" ? "OPT" : h.req.method}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[12px] text-text-primary" dir="ltr">
                          {h.req.url.replace(/^https?:\/\//, "") || t.untitled}
                        </span>
                        <span className="flex gap-2 text-[10px] text-text-tertiary">
                          <span className={TONE[h.status ? statusTone(h.status) : "error"]}>{h.status || t.failed}</span>
                          <span>{h.ms} ms</span>
                          <span>{new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        </span>
                      </span>
                    </button>
                    <button type="button" aria-label={t.removeFromHistory} onClick={() => p.onDeleteHistory(h.id)} className="me-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-text-tertiary opacity-0 hover:text-semantic-error focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100">
                      <Close size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
      {menu && (() => {
        const col = p.collections.find((c) => c.id === menu.col);
        return col ? <Menu anchor={menu.anchor} items={menuItems(col, menu.node)} onClose={() => setMenu(null)} /> : null;
      })()}
    </div>
  );
}
