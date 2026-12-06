"use client";
// Sticky notes board: several boards of colour notes you drag, resize and type into. Double-click (or the button)
// adds a note; keyboard: arrows move the selected note, Alt+arrows resize it. Saved in this browser (localStorage);
// export PNG, Markdown or JSON.
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy as CopyIcon, LayoutGrid, Plus, Trash2, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { copyText, download, fmt, type ToolProps } from "./kit";
import { BoardBar, DataBar, KeyHints } from "./_tk-productivity/BoardBar";
import { SWATCHES, SwatchPicker, swatch } from "./_tk-productivity/Dialog";
import { SVG_FONT, escXml, num, parseCollection, slugify, str, svgToPng, uid, useLocalDoc, wrap, type Collection } from "./_tk-productivity/store";

const KEY = "nifkit:tk-sticky";
type Note = { id: string; x: number; y: number; w: number; h: number; color: string; text: string; z: number };
type Board = { id: string; name: string; notes: Note[] };
type Doc = Collection<Board>;
const MIN_W = 120;
const MIN_H = 90;
const COLORS = new Set<string>(SWATCHES.map((s) => s.id));

function parseNote(v: unknown): Note | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return {
    id: str(o.id, 40) || uid(),
    x: Math.max(0, Math.min(20000, num(o.x))),
    y: Math.max(0, Math.min(20000, num(o.y))),
    w: Math.max(MIN_W, Math.min(1200, num(o.w, 200))),
    h: Math.max(MIN_H, Math.min(1200, num(o.h, 180))),
    color: COLORS.has(str(o.color)) ? str(o.color) : "yellow",
    text: str(o.text, 10000),
    z: num(o.z, 1),
  };
}
function parseBoard(v: unknown): Board | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.notes)) return null;
  return { id: str(o.id, 40) || uid(), name: str(o.name, 80), notes: o.notes.map(parseNote).filter((n): n is Note => !!n).slice(0, 500) };
}

export default function StickyNotes({ t, c }: ToolProps) {
  const { doc, setDoc, status, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => {
      const b: Board = {
        id: uid(),
        name: t.sampleName,
        notes: [
          { id: uid(), x: 24, y: 24, w: 210, h: 170, color: "yellow", text: t.tip1, z: 1 },
          { id: uid(), x: 258, y: 48, w: 210, h: 170, color: "pink", text: t.tip2, z: 2 },
          { id: uid(), x: 492, y: 20, w: 210, h: 170, color: "blue", text: t.tip3, z: 3 },
          { id: uid(), x: 120, y: 232, w: 240, h: 150, color: "green", text: t.tip4, z: 4 },
        ],
      };
      return { v: 1, current: b.id, items: [b] };
    },
    (v) => parseCollection(v, parseBoard),
  );
  const board = doc.items.find((b) => b.id === doc.current) ?? doc.items[0];
  const [sel, setSel] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const op = useRef<{ id: string; kind: "move" | "resize"; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number; started: boolean } | null>(null);

  const setNotes = (f: (n: Note[]) => Note[], history = true) => setDoc((d) => ({ ...d, items: d.items.map((b) => (b.id === board.id ? { ...b, notes: f(b.notes) } : b)) }), history);
  const patch = (id: string, p: Partial<Note>, history = true) => setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, ...p } : n)), history);
  const topZ = () => board.notes.reduce((m, n) => Math.max(m, n.z), 0) + 1;
  const front = (id: string) => {
    const n = board.notes.find((x) => x.id === id);
    if (n && n.z !== topZ() - 1) patch(id, { z: topZ() }, false);
  };
  const selected = board.notes.find((n) => n.id === sel);

  const addAt = (x: number, y: number, color?: string) => {
    const note: Note = { id: uid(), x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), w: 200, h: 170, color: color ?? selected?.color ?? "yellow", text: "", z: topZ() };
    setNotes((ns) => [...ns, note]);
    setSel(note.id);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[data-note="${note.id}"] textarea`)?.focus());
  };
  const addVisible = (color?: string) => {
    const a = area.current;
    const bx = a ? a.scrollLeft / zoom : 0;
    const by = a ? a.scrollTop / zoom : 0;
    const k = board.notes.length % 8;
    addAt(bx + 24 + k * 24, by + 24 + k * 24, color);
  };

  const size = useMemo(() => {
    const w = Math.max(1400, ...board.notes.map((n) => n.x + n.w + 400));
    const h = Math.max(900, ...board.notes.map((n) => n.y + n.h + 300));
    return { w, h };
  }, [board.notes]);

  const onDown = (e: React.PointerEvent, n: Note, kind: "move" | "resize") => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSel(n.id);
    front(n.id);
    op.current = { id: n.id, kind, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, ow: n.w, oh: n.h, started: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const o = op.current;
      if (!o) return;
      const dx = (e.clientX - o.sx) / zoom;
      const dy = (e.clientY - o.sy) / zoom;
      if (!o.started) {
        if (Math.hypot(dx, dy) < 3) return;
        o.started = true;
        checkpoint();
      }
      e.preventDefault();
      const a = area.current;
      if (a) {
        const r = a.getBoundingClientRect();
        if (e.clientX > r.right - 30) a.scrollLeft += 10;
        if (e.clientY > r.bottom - 30) a.scrollTop += 10;
        if (e.clientX < r.left + 30) a.scrollLeft -= 10;
        if (e.clientY < r.top + 30) a.scrollTop -= 10;
      }
      if (o.kind === "move") patch(o.id, { x: Math.max(0, Math.round(o.ox + dx)), y: Math.max(0, Math.round(o.oy + dy)) }, false);
      else patch(o.id, { w: Math.max(MIN_W, Math.round(o.ow + dx)), h: Math.max(MIN_H, Math.round(o.oh + dy)) }, false);
    };
    const up = () => {
      op.current = null;
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  });

  const onNoteKey = (e: React.KeyboardEvent, n: Note) => {
    if (e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 1 : 10;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key as "ArrowLeft"];
    if (d) {
      e.preventDefault();
      checkpoint();
      if (e.altKey) patch(n.id, { w: Math.max(MIN_W, n.w + d[0]), h: Math.max(MIN_H, n.h + d[1]) }, false);
      else patch(n.id, { x: Math.max(0, n.x + d[0]), y: Math.max(0, n.y + d[1]) }, false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      (e.currentTarget as HTMLElement).querySelector("textarea")?.focus();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      setNotes((ns) => ns.filter((x) => x.id !== n.id));
      setSel(null);
    }
  };

  const tidy = () => {
    const sorted = [...board.notes].sort((a, b) => a.y - b.y || a.x - b.x);
    const cols = Math.max(1, Math.floor(((area.current?.clientWidth ?? 900) / zoom - 24) / 234));
    setNotes(() => sorted.map((n, i) => ({ ...n, w: 210, h: 180, x: 24 + (i % cols) * 234, y: 24 + Math.floor(i / cols) * 204 })));
  };

  const svg = () => {
    const ns = [...board.notes].sort((a, b) => a.z - b.z);
    const minX = Math.min(...ns.map((n) => n.x)) - 24;
    const minY = Math.min(...ns.map((n) => n.y)) - 24;
    const w = Math.max(...ns.map((n) => n.x + n.w)) - minX + 24;
    const h = Math.max(...ns.map((n) => n.y + n.h)) - minY + 24;
    const body = ns
      .map((n) => {
        const s = swatch(n.color);
        const lines = wrap(n.text, n.w - 24, 15, Math.floor((n.h - 30) / 20));
        const x = n.x - minX;
        const y = n.y - minY;
        return `<g><rect x="${x + 2}" y="${y + 3}" width="${n.w}" height="${n.h}" rx="6" fill="#000" opacity=".08"/><rect x="${x}" y="${y}" width="${n.w}" height="${n.h}" rx="6" fill="${s.bg}"/><rect x="${x}" y="${y}" width="${n.w}" height="10" rx="6" fill="${s.solid}" opacity=".35"/>${lines
          .map((ln, i) => `<text x="${x + 12}" y="${y + 34 + i * 20}" font-size="15" fill="${s.ink}">${escXml(ln)}</text>`)
          .join("")}</g>`;
      })
      .join("");
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family='${SVG_FONT}'><rect width="100%" height="100%" fill="#f8fafc"/>${body}</svg>`, w, h };
  };
  const md = () => {
    const out = [`# ${board.name || t.untitled}`, ""];
    for (const n of [...board.notes].sort((a, b) => a.y - b.y || a.x - b.x)) {
      if (!n.text.trim()) continue;
      const [first, ...rest] = n.text.trim().split(/\r?\n/);
      out.push(`- ${first}`, ...rest.map((r) => `  ${r}`));
    }
    return out.join("\n") + "\n";
  };

  return (
    <div className="space-y-4">
      <BoardBar
        t={{ ...t, collection: t.boardLabel, newCollection: t.newBoard }}
        items={doc.items}
        current={board.id}
        onSelect={(id) => {
          setDoc((d) => ({ ...d, current: id }), false);
          setSel(null);
        }}
        onNew={() => {
          const b: Board = { id: uid(), name: fmt(t.boardN, { n: doc.items.length + 1 }), notes: [] };
          setDoc((d) => ({ ...d, current: b.id, items: [...d.items, b] }));
        }}
        onRename={(name) => setDoc((d) => ({ ...d, items: d.items.map((b) => (b.id === board.id ? { ...b, name } : b)) }))}
        onDelete={() =>
          setDoc((d) => {
            const items = d.items.filter((b) => b.id !== board.id);
            if (!items.length) {
              const b: Board = { id: uid(), name: fmt(t.boardN, { n: 1 }), notes: [] };
              return { ...d, current: b.id, items: [b] };
            }
            return { ...d, items, current: items[0].id };
          })
        }
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => addVisible()}>
          <Plus size={15} aria-hidden="true" />
          {t.addNote}
        </Button>
        <SwatchPicker label={t.noteColor} names={t} value={selected?.color ?? ""} onChange={(id) => (selected ? patch(selected.id, { color: id }) : addVisible(id))} />
        {selected && (
          <>
            <IconButton
              label={t.duplicate}
              variant="secondary"
              size="toolbar"
              onClick={() => {
                const n = { ...selected, id: uid(), x: selected.x + 24, y: selected.y + 24, z: topZ() };
                setNotes((ns) => [...ns, n]);
                setSel(n.id);
              }}
            >
              <CopyIcon />
            </IconButton>
            <IconButton
              label={t.deleteNote}
              variant="danger"
              size="toolbar"
              onClick={() => {
                setNotes((ns) => ns.filter((x) => x.id !== selected.id));
                setSel(null);
              }}
            >
              <Trash2 />
            </IconButton>
          </>
        )}
        <div className="ms-auto flex items-center gap-1">
          <IconButton label={t.tidy} size="toolbar" onClick={tidy} disabled={!board.notes.length}>
            <LayoutGrid />
          </IconButton>
          <IconButton label={t.zoomOut} size="toolbar" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))} disabled={zoom <= 0.5}>
            <ZoomOut />
          </IconButton>
          <button type="button" onClick={() => setZoom(1)} className="w-12 rounded-lg text-center text-[12.5px] tabular-nums text-text-secondary hover:text-text-primary" dir="ltr" aria-label={t.zoomReset}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label={t.zoomIn} size="toolbar" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} disabled={zoom >= 1.5}>
            <ZoomIn />
          </IconButton>
        </div>
      </div>

      <div
        ref={area}
        dir="ltr"
        role="region"
        aria-label={board.name || t.untitled}
        className="relative h-[min(70vh,44rem)] min-h-[26rem] overflow-auto rounded-2xl border border-border bg-surface-section"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.surface) setSel(null);
        }}
      >
        <div style={{ width: size.w * zoom, height: size.h * zoom }}>
          <div
            data-surface="1"
            className="relative origin-top-left [background-image:radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:24px_24px]"
            style={{ width: size.w, height: size.h, transform: `scale(${zoom})` }}
            onDoubleClick={(e) => {
              if (!(e.target as HTMLElement).dataset.surface) return;
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              addAt((e.clientX - r.left) / zoom - 20, (e.clientY - r.top) / zoom - 12);
            }}
          >
            {board.notes.map((n) => {
              const s = swatch(n.color);
              return (
                <div
                  key={n.id}
                  data-note={n.id}
                  tabIndex={0}
                  role="group"
                  aria-label={n.text.trim().split("\n")[0]?.slice(0, 60) || t.emptyNote}
                  onKeyDown={(e) => onNoteKey(e, n)}
                  onFocus={() => setSel(n.id)}
                  onPointerDown={() => {
                    setSel(n.id);
                    front(n.id);
                  }}
                  className={cn("absolute flex flex-col rounded-md shadow-card outline-none", sel === n.id ? "ring-2 ring-brand-primary" : "focus-visible:ring-2 focus-visible:ring-brand-primary")}
                  style={{ left: n.x, top: n.y, width: n.w, height: n.h, zIndex: n.z, background: s.bg, color: s.ink }}
                >
                  <div onPointerDown={(e) => onDown(e, n, "move")} className="h-4 shrink-0 cursor-move touch-none rounded-t-md" style={{ background: s.solid, opacity: 0.35 }} title={t.dragHint} aria-hidden="true" />
                  <textarea
                    value={n.text}
                    dir="auto"
                    aria-label={t.noteText}
                    placeholder={t.typeHere}
                    onFocus={() => {
                      checkpoint();
                      setSel(n.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") (e.currentTarget.parentElement as HTMLElement).focus();
                    }}
                    onChange={(e) => patch(n.id, { text: e.target.value.slice(0, 10000) }, false)}
                    className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-5 outline-none placeholder:opacity-50"
                    style={{ color: s.ink }}
                  />
                  <div onPointerDown={(e) => onDown(e, n, "resize")} className="absolute bottom-0 end-0 h-5 w-5 cursor-nwse-resize touch-none" aria-hidden="true">
                    <svg viewBox="0 0 20 20" className="h-full w-full opacity-40">
                      <path d="M16 8L8 16M16 13l-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </div>
                </div>
              );
            })}
            {!board.notes.length && (
              <p data-surface="1" className="absolute inset-x-0 top-24 text-center text-[14px] text-text-tertiary">
                {t.emptyBoard}
              </p>
            )}
          </div>
        </div>
      </div>

      <KeyHints
        items={[
          [t.dblClick, t.kAdd],
          ["Tab", t.kSelect],
          ["← → ↑ ↓", t.kMove],
          ["Alt ← → ↑ ↓", t.kResize],
          ["Enter", t.kType],
          ["Esc", t.kDoneTyping],
          ["Del", t.kDelete],
          ["Ctrl Z", t.undo],
        ]}
      />
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt, file) => {
          const raw = JSON.parse(txt);
          const col = parseCollection(raw, parseBoard);
          const one = col ? null : parseBoard(raw);
          const added = (col?.items ?? (one ? [one] : [])).map((b) => ({ ...b, id: uid(), name: b.name || file.name.replace(/\.\w+$/, "") }));
          if (!added.length) return t.importBad;
          setDoc((d) => ({ ...d, current: added[0].id, items: [...d.items, ...added] }));
          return null;
        }}
        exports={[
          {
            label: "PNG",
            run: async () => {
              if (!board.notes.length) return;
              const s = svg();
              download(await svgToPng(s.svg, s.w, s.h, 2, "#f8fafc"), `${slugify(board.name, "sticky-notes")}.png`, "image/png");
            },
          },
          { label: t.exportMd, run: () => download(md(), `${slugify(board.name, "sticky-notes")}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-sticky-notes", ...doc }, null, 2), "sticky-notes.json", "application/json") },
        ]}
      />
    </div>
  );
}
