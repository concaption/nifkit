"use client";
// Layers tree: every graphic element as a row (groups expand), with select, rename (double-click), hide, lock and
// drag-to-reorder (drop above, below or into a group). Top of the list = front of the drawing.
import { useState } from "react";
import { ChevronRight, Eye, EyeOff, Folder, Image as ImageIcon, Lock, Square, Type, Unlock, Circle, PenTool, Link } from "@/components/icons";
import { cn } from "@/lib/utils";
import { IconLine, IconStar } from "./icons";
import { LOCK, isContainer, label as labelOf, renameId, reparent } from "./svgdoc";
import type { Editor } from "./store";

const ICON: Record<string, typeof Square> = { rect: Square, circle: Circle, ellipse: Circle, text: Type, image: ImageIcon, path: PenTool, line: IconLine, polyline: IconLine, polygon: IconStar, g: Folder, a: Link, use: Link, svg: Square, switch: Folder };

export function Layers({ ed, t }: { ed: Editor; t: Record<string, string> }) {
  const [collapsed, setCollapsed] = useState(() => new WeakSet<Element>());
  const [, force] = useState(0);
  const [renaming, setRenaming] = useState<Element | null>(null);
  const [dragging, setDragging] = useState<Element | null>(null);
  const [drop, setDrop] = useState<{ el: Element; where: "before" | "after" | "inside" } | null>(null);
  const root = ed.root;
  if (!root) return null;

  const rows: { el: Element; depth: number }[] = [];
  const walk = (parent: Element, depth: number) => {
    // Front-most first, like design tools.
    for (const el of ed.kids(parent).reverse()) {
      rows.push({ el, depth });
      if (isContainer(el) && !collapsed.has(el)) walk(el, depth + 1);
    }
  };
  walk(root, 0);

  const toggleCollapse = (el: Element) => {
    if (collapsed.has(el)) collapsed.delete(el);
    else collapsed.add(el);
    setCollapsed(collapsed);
    force((n) => n + 1);
  };

  const onDrop = () => {
    const src = dragging,
      d = drop;
    setDragging(null);
    setDrop(null);
    if (!src || !d || d.el === src || src.contains(d.el)) return;
    const moving = ed.sel.includes(src) ? ed.order(ed.sel).filter((e) => !e.contains(d.el) && e !== d.el) : [src];
    // Rows are front-first: "before" a row (above it) means after it in the document.
    for (const el of d.where === "before" ? [...moving].reverse() : moving) {
      if (d.where === "inside") reparent(el, d.el, null, root);
      else if (d.where === "before") reparent(el, d.el.parentElement!, d.el.nextSibling, root);
      else reparent(el, d.el.parentElement!, d.el, root);
    }
    ed.sel = moving;
    ed.commit();
  };

  if (!rows.length)
    return <p className="px-3 py-6 text-center text-xs text-text-tertiary">{t.noLayers}</p>;

  return (
    <ul role="tree" aria-label={t.layers} className="py-1 text-[13px]" onDragEnd={() => (setDragging(null), setDrop(null))}>
      {rows.map(({ el, depth }, i) => {
        const Icon = ICON[el.localName] ?? Square;
        const selected = ed.sel.includes(el);
        const hidden = ed.isHidden(el);
        const locked = el.hasAttribute(LOCK);
        const group = isContainer(el);
        const dropHere = drop?.el === el;
        return (
          <li
            key={i + ":" + el.localName}
            role="treeitem"
            aria-selected={selected}
            aria-expanded={group ? !collapsed.has(el) : undefined}
            aria-level={depth + 1}
            draggable={renaming !== el}
            onDragStart={(e) => {
              setDragging(el);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", labelOf(el));
            }}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              const f = (e.clientY - r.top) / r.height;
              const where = group && f > 0.3 && f < 0.7 ? "inside" : f < 0.5 ? "before" : "after";
              if (drop?.el !== el || drop.where !== where) setDrop({ el, where });
            }}
            onDrop={(e) => {
              e.preventDefault();
              onDrop();
            }}
            className={cn(
              "group relative flex h-8 cursor-default items-center gap-1 pe-1 transition-colors touch:h-10",
              selected ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section",
              hidden && "opacity-50",
              dropHere && drop?.where === "inside" && "ring-2 ring-inset ring-brand-primary",
            )}
            style={{ paddingInlineStart: 6 + depth * 14 }}
            onClick={(e) => {
              if (e.shiftKey || e.metaKey || e.ctrlKey) ed.select(selected ? ed.sel.filter((s) => s !== el) : [...ed.sel, el]);
              else {
                // Selecting inside a group enters it, so the canvas edits that element.
                const parent = el.parentElement;
                ed.scope = parent && parent !== (root as Element) ? parent : null;
                ed.select([el]);
              }
            }}
            onDoubleClick={() => setRenaming(el)}
          >
            {dropHere && drop?.where !== "inside" && <span aria-hidden="true" className={cn("pointer-events-none absolute inset-x-1 h-0.5 rounded bg-brand-primary", drop?.where === "before" ? "top-0" : "bottom-0")} />}
            {group ? (
              <button type="button" aria-label={collapsed.has(el) ? t.expand : t.collapse} className="grid h-5 w-5 shrink-0 place-items-center rounded text-text-tertiary hover:text-text-primary" onClick={(e) => (e.stopPropagation(), toggleCollapse(el))}>
                <ChevronRight size={12} aria-hidden="true" className={cn("transition-transform rtl:rotate-180", !collapsed.has(el) && "rotate-90 rtl:rotate-90")} />
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}
            <Icon size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
            {renaming === el ? (
              <input
                autoFocus
                aria-label={t.rename}
                defaultValue={el.id}
                dir="ltr"
                className="h-6 min-w-0 flex-1 rounded border border-brand-primary bg-surface-card px-1 text-[12px] outline-none"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setRenaming(null);
                }}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  setRenaming(null);
                  if (v !== el.id) {
                    renameId(root, el, v);
                    ed.commit();
                  }
                }}
              />
            ) : (
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {labelOf(el)}
              </span>
            )}
            <button
              type="button"
              aria-label={hidden ? t.show : t.hide}
              title={hidden ? t.show : t.hide}
              className={cn("grid h-6 w-6 shrink-0 place-items-center rounded text-text-tertiary hover:text-text-primary focus-visible:opacity-100 touch:h-9 touch:w-9", !hidden && "opacity-0 group-hover:opacity-100 touch:opacity-100")}
              onClick={(e) => (e.stopPropagation(), ed.toggleHidden(el))}
            >
              {hidden ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-label={locked ? t.unlock : t.lock}
              title={locked ? t.unlock : t.lock}
              className={cn("grid h-6 w-6 shrink-0 place-items-center rounded text-text-tertiary hover:text-text-primary focus-visible:opacity-100 touch:h-9 touch:w-9", !locked && "opacity-0 group-hover:opacity-100 touch:opacity-100")}
              onClick={(e) => (e.stopPropagation(), ed.toggleLock(el))}
            >
              {locked ? <Lock size={14} aria-hidden="true" /> : <Unlock size={14} aria-hidden="true" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
