"use client";
// Folder tree for the LaTeX workspace. Paths are plain "a/b/c.tex" strings; folders come from the paths plus a list of
// empty folders. Rename happens inline; actions show on the selected row.
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, Image as ImageIcon, Pencil, Star, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { IMAGE_EXT } from "./project";

type Node = { name: string; path: string; dir: boolean; children: Node[] };

function buildTree(paths: string[], folders: string[]): Node[] {
  const root: Node = { name: "", path: "", dir: true, children: [] };
  const dirNode = (path: string): Node => {
    if (!path) return root;
    const parent = dirNode(path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
    let n = parent.children.find((c) => c.dir && c.path === path);
    if (!n) parent.children.push((n = { name: path.slice(path.lastIndexOf("/") + 1), path, dir: true, children: [] }));
    return n;
  };
  for (const f of folders) dirNode(f);
  for (const p of paths) {
    const parent = dirNode(p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
    parent.children.push({ name: p.slice(p.lastIndexOf("/") + 1), path: p, dir: false, children: [] });
  }
  const sort = (n: Node) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

export type TreeProps = {
  t: Record<string, string>;
  paths: string[];
  textPaths: Set<string>;
  folders: string[];
  active: string;
  main: string;
  selected: string;
  onSelect: (path: string, dir: boolean) => void;
  onRename: (path: string, name: string, dir: boolean) => void;
  onDelete: (path: string, dir: boolean) => void;
  onSetMain: (path: string) => void;
};

export function FileTree(p: TreeProps) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const tree = buildTree(p.paths, p.folders);

  const row = (n: Node, depth: number) => {
    const isSel = n.path === p.selected;
    const open = !closed.has(n.path);
    const icon = n.dir ? (open ? <FolderOpen size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />) : IMAGE_EXT.test(n.path) || !p.textPaths.has(n.path) ? <ImageIcon size={15} aria-hidden="true" /> : <FileText size={15} aria-hidden="true" />;
    return (
      <li key={n.path} role="treeitem" aria-selected={isSel} aria-expanded={n.dir ? open : undefined}>
        <div className={cn("group flex min-h-8 items-center gap-1 rounded-lg pe-1 text-sm", isSel ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section", n.path === p.active && !n.dir && "font-medium text-text-primary")} style={{ paddingInlineStart: 4 + depth * 14 }}>
          {editing === n.path ? (
            <form
              className="flex-1 py-0.5"
              onSubmit={(e) => {
                e.preventDefault();
                setEditing(null);
                if (draft.trim() && draft.trim() !== n.name) p.onRename(n.path, draft.trim(), n.dir);
              }}
            >
              <Input aria-label={fmt(p.t.renameItem, { name: n.name })} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => setEditing(null)} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} autoFocus dir="ltr" className="h-7 py-0 text-sm" />
            </form>
          ) : (
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-start focus-visible:shadow-focus focus-visible:outline-none"
              onClick={() => {
                if (n.dir)
                  setClosed((s) => {
                    const x = new Set(s);
                    if (x.has(n.path)) x.delete(n.path);
                    else x.add(n.path);
                    return x;
                  });
                p.onSelect(n.path, n.dir);
              }}
              dir="ltr"
            >
              {n.dir ? open ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" /> : <span className="w-[13px]" />}
              {icon}
              <span className="truncate">{n.name}</span>
              {n.path === p.main && <Star size={12} className="shrink-0 text-brand-primary" aria-label={p.t.mainFile} />}
            </button>
          )}
          {isSel && editing !== n.path && (
            <span className="flex shrink-0 items-center">
              {!n.dir && /\.tex$/i.test(n.path) && n.path !== p.main && (
                <IconButton label={p.t.setMain} size="sm" variant="ghost" onClick={() => p.onSetMain(n.path)}>
                  <Star size={13} aria-hidden="true" />
                </IconButton>
              )}
              <IconButton
                label={fmt(p.t.renameItem, { name: n.name })}
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(n.name);
                  setEditing(n.path);
                }}
              >
                <Pencil size={13} aria-hidden="true" />
              </IconButton>
              {n.path !== p.main && (
                <IconButton label={fmt(p.t.deleteItem, { name: n.name })} size="sm" variant="ghost" onClick={() => p.onDelete(n.path, n.dir)}>
                  <Trash2 size={13} aria-hidden="true" />
                </IconButton>
              )}
            </span>
          )}
        </div>
        {n.dir && open && n.children.length > 0 && <ul role="group">{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <ul role="tree" aria-label={p.t.files} className="space-y-0.5">
      {tree.map((n) => row(n, 0))}
    </ul>
  );
}
