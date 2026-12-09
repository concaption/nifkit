"use client";
// A page workspace: pages from one or more PDFs (and images), shown as a grid you can select,
// reorder, rotate, duplicate, delete and pad with blank pages, then export as a new PDF.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Copy, FilePlus, RotateCcw, RotateCw, Trash2, Undo2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { fmt, HeaderActions, HeaderButton, useShortcuts } from "../kit";
import { canvasBlob, loadPdfLib, nextFrame, normRot, openPdfjs, renderPageWidth, type PdfjsDoc } from "./core";
import { PageGrid, move, useSelection } from "./pages";

export type Source = { id: string; name: string; bytes: Uint8Array; pages: number; sizes: [number, number][] };
export type WPage = { key: string; src: string | null; index: number; rot: number; size?: [number, number] };

let seq = 0;
const uid = () => `k${++seq}`;

export function useWorkspace() {
  const [sources, setSources] = useState<Source[]>([]);
  const [pages, setPages] = useState<WPage[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});
  const sel = useSelection();
  const docs = useRef(new Map<string, PdfjsDoc>());
  const urls = useRef<string[]>([]);
  // Undo: every change to the page list is a step (up to 50). Clearing the workspace clears the history.
  const past = useRef<WPage[][]>([]);
  const prev = useRef<WPage[]>([]);
  const undoing = useRef(false);
  const [canUndo, setCanUndo] = useState(false);
  useEffect(() => {
    if (!pages.length) past.current = [];
    else if (undoing.current) undoing.current = false;
    else if (prev.current.length && prev.current !== pages) past.current = [...past.current.slice(-49), prev.current];
    prev.current = pages;
    setCanUndo(past.current.length > 0);
  }, [pages]);
  const undo = () => {
    const p = past.current.pop();
    if (!p) return;
    undoing.current = true;
    setPages(p);
  };

  useEffect(
    () => () => {
      docs.current.forEach((d) => d.destroy());
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );

  const renderThumbs = async (src: Source) => {
    const doc = await openPdfjs(src.bytes);
    docs.current.set(src.id, doc);
    const list: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      try {
        const cv = await renderPageWidth(doc, i, 220);
        const u = URL.createObjectURL(await canvasBlob(cv, "image/jpeg", 0.75));
        urls.current.push(u);
        list[i - 1] = u;
        setThumbs((t) => ({ ...t, [src.id]: [...list] }));
      } catch {
        /* leave placeholder */
      }
      await nextFrame();
    }
  };

  /** Add a PDF (already decrypted bytes). Pages are appended, or inserted after `at`. */
  const addPdf = async (name: string, bytes: Uint8Array, at?: number) => {
    const { PDFDocument } = await loadPdfLib();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const src: Source = {
      id: uid(),
      name,
      bytes,
      pages: doc.getPageCount(),
      sizes: doc.getPages().map((p) => {
        const { width, height } = p.getSize();
        return [width, height] as [number, number];
      }),
    };
    setSources((s) => [...s, src]);
    const added = Array.from({ length: src.pages }, (_, i): WPage => ({ key: uid(), src: src.id, index: i, rot: 0 }));
    setPages((p) => (at === undefined ? [...p, ...added] : [...p.slice(0, at), ...added, ...p.slice(at)]));
    renderThumbs(src);
    return src;
  };

  const keys = pages.map((p) => p.key);
  const targets = () => (sel.sel.size ? pages.filter((p) => sel.sel.has(p.key)) : pages).map((p) => p.key);

  const rotate = (by: number, only?: string[]) => {
    const set = new Set(only ?? targets());
    setPages((ps) => ps.map((p) => (set.has(p.key) ? { ...p, rot: normRot(p.rot + by) } : p)));
  };
  const remove = (only?: string[]) => {
    const set = new Set(only ?? [...sel.sel]);
    setPages((ps) => ps.filter((p) => !set.has(p.key)));
    sel.clear();
  };
  const duplicate = (only?: string[], copies = 1) => {
    const set = new Set(only ?? [...sel.sel]);
    setPages((ps) => ps.flatMap((p) => (set.has(p.key) ? [p, ...Array.from({ length: copies }, () => ({ ...p, key: uid() }))] : [p])));
  };
  const insertBlank = (afterKey?: string) => {
    setPages((ps) => {
      const i = afterKey ? ps.findIndex((p) => p.key === afterKey) : ps.length - 1;
      const ref = ps[Math.max(0, i)];
      const src = sources.find((s) => s.id === ref?.src);
      const size: [number, number] = ref?.size ?? (src ? src.sizes[ref.index] : [595.28, 841.89]);
      const blank: WPage = { key: uid(), src: null, index: 0, rot: ref?.rot ?? 0, size };
      return [...ps.slice(0, i + 1), blank, ...ps.slice(i + 1)];
    });
  };
  const reorder = (from: number, to: number) => setPages((ps) => move(ps, from, to));
  const moveSelected = (dir: "start" | "end") =>
    setPages((ps) => {
      const a = ps.filter((p) => sel.sel.has(p.key)),
        b = ps.filter((p) => !sel.sel.has(p.key));
      return dir === "start" ? [...a, ...b] : [...b, ...a];
    });
  const reverse = () => setPages((ps) => [...ps].reverse());
  const reset = () => {
    setPages([]);
    setSources([]);
    sel.clear();
  };

  /** Build the output PDF from the given pages (default: all). */
  const build = async (list: WPage[] = pages, meta?: { title?: string; author?: string }) => {
    const { PDFDocument, degrees } = await loadPdfLib();
    const out = await PDFDocument.create();
    const loaded = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();
    for (const p of list) {
      if (!p.src) {
        const pg = out.addPage(p.size ?? [595.28, 841.89]);
        pg.setRotation(degrees(p.rot));
        continue;
      }
      let doc = loaded.get(p.src);
      if (!doc) {
        const s = sources.find((x) => x.id === p.src)!;
        doc = await PDFDocument.load(s.bytes, { ignoreEncryption: true, updateMetadata: false });
        loaded.set(p.src, doc);
      }
      const [pg] = await out.copyPages(doc, [p.index]);
      pg.setRotation(degrees(normRot(pg.getRotation().angle + p.rot)));
      out.addPage(pg);
    }
    if (meta?.title) out.setTitle(meta.title);
    if (meta?.author) out.setAuthor(meta.author);
    return out.save({ useObjectStreams: true });
  };

  return { sources, pages, setPages, thumbs, sel, keys, undo, canUndo, addPdf, rotate, remove, duplicate, insertBlank, reorder, moveSelected, reverse, reset, build };
}

export type Workspace = ReturnType<typeof useWorkspace>;

/** Toolbar + grid. `t` needs: selectAll, selectNone, selectedCount, rotateLeft, rotateRight, duplicate, delete, insertBlank, moveStart, moveEnd, reverse, page, blankPage, dragHint. */
export function WorkspaceView({ ws, t, showSource }: { ws: Workspace; t: Record<string, string>; showSource?: boolean }) {
  const { pages, sel } = ws;
  const n = sel.sel.size;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && ws.canUndo) {
        e.preventDefault();
        ws.undo();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [ws]);
  const srcIndex = (id: string | null) => ws.sources.findIndex((s) => s.id === id);
  useShortcuts(t.undo ? [{ keys: ["Mod", "Z"], label: t.undo }] : []);
  return (
    <div className="space-y-3">
      {pages.length > 0 && (
        <HeaderActions>
          <HeaderButton label={t.undo ?? "Undo"} disabled={!ws.canUndo} onClick={ws.undo}>
            <Undo2 aria-hidden="true" />
          </HeaderButton>
          <HeaderButton label={t.rotateLeft} onClick={() => ws.rotate(-90)}>
            <RotateCcw aria-hidden="true" />
          </HeaderButton>
          <HeaderButton label={t.rotateRight} onClick={() => ws.rotate(90)}>
            <RotateCw aria-hidden="true" />
          </HeaderButton>
        </HeaderActions>
      )}
      <div className="panel flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => (n === pages.length ? sel.clear() : sel.all(ws.keys))}>
          {n === pages.length && n > 0 ? t.selectNone : t.selectAll}
        </Button>
        <span className="text-sm text-text-secondary tabular-nums">{fmt(t.selectedCount, { n, total: pages.length })}</span>
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
        <IconButton label={t.undo ?? "Undo"} variant="secondary" size="sm" disabled={!ws.canUndo} onClick={ws.undo}>
          <Undo2 aria-hidden="true" />
        </IconButton>
        <IconButton label={t.rotateLeft} variant="secondary" size="sm" onClick={() => ws.rotate(-90)}>
          <RotateCcw aria-hidden="true" />
        </IconButton>
        <IconButton label={t.rotateRight} variant="secondary" size="sm" onClick={() => ws.rotate(90)}>
          <RotateCw aria-hidden="true" />
        </IconButton>
        <Button size="sm" variant="secondary" className="gap-1.5" disabled={!pages.length} onClick={() => ws.insertBlank([...sel.sel].pop())}>
          <FilePlus size={15} aria-hidden="true" />
          {t.insertBlank}
        </Button>
        <Button size="sm" variant="secondary" disabled={pages.length < 2} onClick={ws.reverse}>
          {t.reverse}
        </Button>
        {n > 0 && (
          <>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => ws.duplicate()}>
              <Copy size={15} aria-hidden="true" />
              {t.duplicate}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => ws.moveSelected("start")}>
              {t.moveStart}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => ws.moveSelected("end")}>
              {t.moveEnd}
            </Button>
            <Button size="sm" variant="danger" className="gap-1.5" disabled={n >= pages.length} onClick={() => ws.remove()}>
              <Trash2 size={15} aria-hidden="true" />
              {t.delete}
            </Button>
          </>
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.dragHint}</p>
      <PageGrid
        items={pages.map((p) => ({
          key: p.key,
          thumb: p.src ? ws.thumbs[p.src]?.[p.index] : undefined,
          blank: !p.src,
          rotation: p.rot,
          label: p.src ? `${fmt(t.page, { n: p.index + 1 })}` : t.blankPage,
          badge: showSource && ws.sources.length > 1 && p.src ? <Badge variant="brand">{String.fromCharCode(65 + (srcIndex(p.src) % 26))}</Badge> : undefined,
        }))}
        selected={sel.sel}
        onToggle={(k, shift) => sel.toggle(k, ws.keys, shift)}
        onReorder={ws.reorder}
        selectLabel={(it) => String(it.label)}
        actions={(it, i) => (
          <>
            <IconButton label={t.moveBack} size="sm" disabled={i === 0} onClick={() => ws.reorder(i, i - 1)} className="rtl:rotate-180">
              <ArrowLeft aria-hidden="true" />
            </IconButton>
            <IconButton label={t.moveForward} size="sm" disabled={i === pages.length - 1} onClick={() => ws.reorder(i, i + 1)} className="rtl:rotate-180">
              <ArrowRight aria-hidden="true" />
            </IconButton>
            <IconButton label={t.rotateRight} size="sm" onClick={() => ws.rotate(90, [it.key])}>
              <RotateCw aria-hidden="true" />
            </IconButton>
            <IconButton label={t.delete} size="sm" variant="danger" disabled={pages.length < 2} onClick={() => ws.remove([it.key])}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          </>
        )}
      />
    </div>
  );
}
