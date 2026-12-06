"use client";
// Mind map maker: keyboard-driven (Tab child, Enter sibling, arrows to move, type to edit), auto layout on one or both
// sides, branch colours, collapse. Several maps saved in this browser; export PNG, SVG, Markdown outline or JSON;
// import an outline (indented text, Markdown bullets or headings).
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsLeft, ChevronsRight, CornerDownRight, FileImport, Maximize, Plus, Trash2, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Textarea } from "@/components/ui/Textarea";
import { copyText, download, fmt, Segmented, type ToolProps } from "./kit";
import { BoardBar, DataBar, KeyHints } from "./_tk-productivity/BoardBar";
import { Dialog, SwatchPicker } from "./_tk-productivity/Dialog";
import { count, edgePath, find, fromOutline, layout, mapNode, mapSvg, parseMap, removeNode, sampleMap, textY, toOutline, weight, type MNode, type MindMap } from "./_tk-productivity/mindmap";
import { parseCollection, slugify, svgToPng, uid, useLocalDoc, type Collection } from "./_tk-productivity/store";

const KEY = "nifkit:tk-mindmap";
type Doc = Collection<MindMap>;
const PAD = 40;

export default function MindMapMaker({ t, c }: ToolProps) {
  const sample = () =>
    sampleMap({
      name: t.sampleName,
      root: t.sRoot,
      branches: [
        [t.sB1, [t.sB1a, t.sB1b, t.sB1c]],
        [t.sB2, [t.sB2a, t.sB2b]],
        [t.sB3, [t.sB3a, t.sB3b]],
        [t.sB4, [t.sB4a]],
      ],
    });
  const { doc, setDoc, status, undo, redo, canUndo, canRedo } = useLocalDoc<Doc>(
    KEY,
    () => {
      const m = sample();
      return { v: 1, current: m.id, items: [m] };
    },
    (v) => parseCollection(v, parseMap),
  );
  const map = doc.items.find((m) => m.id === doc.current) ?? doc.items[0];
  const [sel, setSel] = useState(map.root.id);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [zoom, setZoom] = useState(1);
  const [importOpen, setImportOpen] = useState(false);
  const [outline, setOutline] = useState("");
  const [announce, setAnnounce] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);

  const lay = useMemo(() => layout(map), [map]);
  const byId = useMemo(() => new Map(lay.boxes.map((b) => [b.id, b])), [lay]);
  const W = lay.maxX - lay.minX + PAD * 2;
  const H = lay.maxY - lay.minY + PAD * 2;
  const px = (x: number) => (x - lay.minX + PAD) * zoom;
  const py = (y: number) => (y - lay.minY + PAD) * zoom;

  // Keep the selection valid (map switch, delete, undo, collapse).
  useEffect(() => {
    if (!byId.has(sel)) setSel(map.root.id);
  }, [byId, sel, map.root.id]);

  // Centre the root when a map opens.
  useEffect(() => {
    const el = box.current;
    const r = byId.get(map.root.id);
    if (!el || !r) return;
    el.scrollLeft = px(r.x + r.w / 2) - el.clientWidth / 2;
    el.scrollTop = py(r.y + r.h / 2) - el.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id]);

  const setMap = (f: (m: MindMap) => MindMap, history = true) => setDoc((d) => ({ ...d, items: d.items.map((m) => (m.id === map.id ? f(m) : m)) }), history);
  const setRoot = (f: (r: MNode) => MNode, history = true) => setMap((m) => ({ ...m, root: f(m.root) }), history);

  const scrollIntoView = (id: string) =>
    requestAnimationFrame(() => {
      const el = box.current;
      const b = layoutRef.current.boxes.find((x) => x.id === id);
      if (!el || !b) return;
      const l = px(b.x) - 24;
      const r = px(b.x + b.w) + 24;
      const tp = py(b.y) - 24;
      const bt = py(b.y + b.h) + 24;
      if (l < el.scrollLeft) el.scrollLeft = l;
      else if (r > el.scrollLeft + el.clientWidth) el.scrollLeft = r - el.clientWidth;
      if (tp < el.scrollTop) el.scrollTop = tp;
      else if (bt > el.scrollTop + el.clientHeight) el.scrollTop = bt - el.clientHeight;
    });
  const layoutRef = useRef(lay);
  layoutRef.current = lay;

  const select = (id: string) => {
    setSel(id);
    const f = find(map.root, id);
    if (f) setAnnounce(fmt(t.selected, { text: f.node.text || t.untitled, n: f.node.children.length }));
    scrollIntoView(id);
  };
  const startEdit = (id: string, initial?: string) => {
    const f = initial === undefined ? find(map.root, id) : null;
    if (initial === undefined && !f) return;
    setSel(id);
    setEditing(id);
    setDraft(initial ?? f!.node.text);
    scrollIntoView(id);
    selectAll.current = initial === undefined;
  };
  const selectAll = useRef(false);
  useEffect(() => {
    const el = editRef.current;
    if (!editing || !el) return;
    el.focus();
    if (selectAll.current) el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  // A node added by Tab/Enter that is left empty is removed again on Escape or commit.
  const fresh = useRef<string | null>(null);
  const dropFresh = (id: string) => {
    const f = find(map.root, id);
    setRoot((r) => removeNode(r, id), false);
    if (f?.parent) setSel(f.parent.id);
  };
  const commit = (focusMap = true) => {
    if (!editing) return;
    const id = editing;
    const text = draft.replace(/\s+$/, "").slice(0, 300);
    if (!text.trim() && fresh.current === id) dropFresh(id);
    else setRoot((r) => mapNode(r, id, (n) => (n.text === text ? n : { ...n, text })), fresh.current !== id);
    fresh.current = null;
    setEditing(null);
    if (focusMap) requestAnimationFrame(() => box.current?.focus());
  };
  const addChild = (id: string) => {
    const n: MNode = { id: uid(), text: "", children: [] };
    setRoot((r) => mapNode(r, id, (p) => ({ ...p, collapsed: undefined, children: [...p.children, n] })));
    fresh.current = n.id;
    requestAnimationFrame(() => startEdit(n.id, ""));
  };
  const addSibling = (id: string) => {
    const f = find(map.root, id);
    if (!f?.parent) return addChild(id);
    const n: MNode = { id: uid(), text: "", children: [] };
    const pid = f.parent.id;
    setRoot((r) => mapNode(r, pid, (p) => ({ ...p, children: [...p.children.slice(0, f.index + 1), n, ...p.children.slice(f.index + 1)] })));
    fresh.current = n.id;
    requestAnimationFrame(() => startEdit(n.id, ""));
  };
  const remove = (id: string) => {
    const f = find(map.root, id);
    if (!f?.parent) return;
    const next = f.parent.children[f.index + 1] ?? f.parent.children[f.index - 1] ?? f.parent;
    setRoot((r) => removeNode(r, id));
    select(next.id);
    setAnnounce(fmt(t.deletedNode, { text: f.node.text || t.untitled, n: count(f.node) - 1 }));
  };
  const toggle = (id: string) => {
    const f = find(map.root, id);
    if (!f?.node.children.length) return;
    setRoot((r) => mapNode(r, id, (n) => ({ ...n, collapsed: n.collapsed ? undefined : true })));
  };
  const reorder = (id: string, dir: -1 | 1) => {
    const f = find(map.root, id);
    if (!f?.parent) return;
    const j = f.index + dir;
    if (j < 0 || j >= f.parent.children.length) return;
    setRoot((r) =>
      mapNode(r, f.parent!.id, (p) => {
        const ch = [...p.children];
        [ch[f.index], ch[j]] = [ch[j], ch[f.index]];
        return { ...p, children: ch };
      }),
    );
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (editing || e.target !== e.currentTarget) return;
    const f = find(map.root, sel);
    const b = byId.get(sel);
    if (!f || !b) return;
    const k = e.key;
    const visibleKids = f.node.collapsed ? [] : f.node.children;
    const childOnSide = (side: 1 | -1) => visibleKids.find((ch) => byId.get(ch.id)?.side === side);
    if (k === "Tab" && !e.shiftKey) {
      e.preventDefault();
      addChild(sel);
    } else if (k === "Enter") {
      e.preventDefault();
      if (e.shiftKey && f.parent) addSibling(sel);
      else if (e.shiftKey || !f.parent) addChild(sel);
      else addSibling(sel);
    } else if (k === "F2") {
      e.preventDefault();
      startEdit(sel);
    } else if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      remove(sel);
    } else if (k === " ") {
      e.preventDefault();
      toggle(sel);
    } else if ((k === "ArrowUp" || k === "ArrowDown") && e.altKey) {
      e.preventDefault();
      reorder(sel, k === "ArrowUp" ? -1 : 1);
    } else if (k === "ArrowUp" || k === "ArrowDown") {
      e.preventDefault();
      if (!f.parent) return;
      const sibs = f.parent.children.filter((s) => byId.get(s.id)?.side === b.side);
      const i = sibs.findIndex((s) => s.id === sel);
      const n = sibs[i + (k === "ArrowUp" ? -1 : 1)];
      if (n) select(n.id);
    } else if (k === "ArrowRight" || k === "ArrowLeft") {
      e.preventDefault();
      const side: 1 | -1 = k === "ArrowRight" ? 1 : -1;
      if (!f.parent) {
        const ch = childOnSide(side);
        if (ch) select(ch.id);
      } else if (b.side === side) {
        if (f.node.collapsed) toggle(sel);
        else if (visibleKids[0]) select(visibleKids[0].id);
      } else select(f.parent.id);
    } else if (k === "Escape") {
      select(map.root.id);
    } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      startEdit(sel, k);
    }
  };

  const fit = () => {
    const el = box.current;
    if (!el) return;
    const z = Math.max(0.3, Math.min(1.5, Math.min(el.clientWidth / W, el.clientHeight / H)));
    setZoom(+z.toFixed(2));
    requestAnimationFrame(() => {
      el.scrollLeft = (W * z - el.clientWidth) / 2;
      el.scrollTop = (H * z - el.clientHeight) / 2;
    });
  };

  const selectedNode = find(map.root, sel)?.node;
  const editBox = editing ? byId.get(editing) : undefined;
  const name = slugify(map.name || map.root.text, "mind-map");

  const importOutline = (text: string, fileName?: string): string | null => {
    const root = fromOutline(text, fileName?.replace(/\.\w+$/, "") || t.importedMap);
    if (!root) return t.outlineEmpty;
    const m: MindMap = { id: uid(), name: root.text.slice(0, 80) || t.importedMap, root, layout: "both" };
    setDoc((d) => ({ ...d, current: m.id, items: [...d.items, m] }));
    setSel(root.id);
    return null;
  };

  return (
    <div className="space-y-4">
      <BoardBar
        t={{ ...t, collection: t.mapLabel, newCollection: t.newMap }}
        items={doc.items}
        current={map.id}
        onSelect={(id) => {
          setDoc((d) => ({ ...d, current: id }), false);
          setEditing(null);
        }}
        onNew={() => {
          const m: MindMap = { id: uid(), name: fmt(t.mapN, { n: doc.items.length + 1 }), layout: "both", root: { id: uid(), text: t.centralIdea, children: [] } };
          setDoc((d) => ({ ...d, current: m.id, items: [...d.items, m] }));
          setSel(m.root.id);
          requestAnimationFrame(() => box.current?.focus());
        }}
        onRename={(nm) => setMap((m) => ({ ...m, name: nm }))}
        onDelete={() =>
          setDoc((d) => {
            const items = d.items.filter((m) => m.id !== map.id);
            if (!items.length) {
              const m: MindMap = { id: uid(), name: fmt(t.mapN, { n: 1 }), layout: "both", root: { id: uid(), text: t.centralIdea, children: [] } };
              return { ...d, current: m.id, items: [m] };
            }
            return { ...d, items, current: items[0].id };
          })
        }
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      >
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setImportOpen(true)}>
          <FileImport size={15} aria-hidden="true" />
          {t.fromOutline}
        </Button>
      </BoardBar>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" className="gap-1.5" onClick={() => addChild(sel)}>
          <Plus size={15} aria-hidden="true" />
          {t.addChild}
        </Button>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => addSibling(sel)} disabled={sel === map.root.id}>
          <CornerDownRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />
          {t.addSibling}
        </Button>
        <IconButton label={t.deleteNode} variant="danger" size="toolbar" onClick={() => remove(sel)} disabled={sel === map.root.id}>
          <Trash2 />
        </IconButton>
        {selectedNode && selectedNode.children.length > 0 && (
          <IconButton label={selectedNode.collapsed ? t.expand : t.collapse} size="toolbar" onClick={() => toggle(sel)}>
            {selectedNode.collapsed ? <ChevronsRight className="rtl:rotate-180" /> : <ChevronsLeft className="rtl:rotate-180" />}
          </IconButton>
        )}
        <SwatchPicker label={t.branchColour} names={t} value={selectedNode?.color ?? ""} onChange={(id) => setRoot((r) => mapNode(r, sel, (n) => ({ ...n, color: id })))} />
        <div className="ms-auto flex flex-wrap items-center gap-1">
          <Segmented
            value={map.layout}
            onChange={(v) => setMap((m) => ({ ...m, layout: v }))}
            label={t.layout}
            size="sm"
            options={[
              { value: "both", label: t.layoutBoth },
              { value: "right", label: t.layoutRight },
            ]}
          />
          <IconButton label={t.zoomOut} size="toolbar" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))}>
            <ZoomOut />
          </IconButton>
          <button type="button" onClick={() => setZoom(1)} className="w-12 rounded-lg text-center text-[12.5px] tabular-nums text-text-secondary hover:text-text-primary" dir="ltr" aria-label={t.zoomReset}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label={t.zoomIn} size="toolbar" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))}>
            <ZoomIn />
          </IconButton>
          <IconButton label={t.fit} size="toolbar" onClick={fit}>
            <Maximize />
          </IconButton>
        </div>
      </div>

      <div
        ref={box}
        dir="ltr"
        tabIndex={0}
        role="application"
        aria-roledescription={t.mapRole}
        aria-label={`${map.name || t.untitled}. ${t.mapHelp}`}
        onKeyDown={onKey}
        className="relative h-[min(68vh,40rem)] min-h-[24rem] overflow-auto rounded-2xl border border-border bg-surface-card outline-none focus-visible:shadow-focus"
      >
        <svg width={W * zoom} height={H * zoom} viewBox={`${lay.minX - PAD} ${lay.minY - PAD} ${W} ${H}`} className="block select-none" style={{ fontFamily: "inherit" }}>
          {lay.boxes.map((b) => {
            const p = b.parent ? byId.get(b.parent) : null;
            return p ? <path key={`e${b.id}`} d={edgePath(p, b)} fill="none" stroke={b.color} strokeWidth={b.depth === 1 ? 2.5 : 1.8} strokeLinecap="round" /> : null;
          })}
          {lay.boxes.map((b) => {
            const isSel = b.id === sel;
            const fill = b.depth === 0 ? "#111827" : b.depth === 1 ? b.color : "#ffffff";
            const ink = b.depth <= 1 ? "#ffffff" : "#111827";
            const cx = b.side === 1 ? b.x + b.w + 9 : b.x - 9;
            return (
              <g
                key={b.id}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (editing && editing !== b.id) commit(false);
                  select(b.id);
                  box.current?.focus();
                }}
                onDoubleClick={() => startEdit(b.id)}
                className="cursor-pointer"
              >
                {isSel && <rect x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} rx={b.depth === 0 ? 17 : 12} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2.5} />}
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.depth === 0 ? 14 : 9} fill={fill} stroke={b.depth >= 2 ? b.color : "none"} strokeWidth={1.5} />
                {editing !== b.id &&
                  b.lines.map((ln, i) => (
                    <text key={i} x={b.x + b.w / 2} y={textY(b, i)} fontSize={b.size} fontWeight={weight(b.depth)} fill={ink} textAnchor="middle" unicodeBidi="plaintext">
                      {ln}
                    </text>
                  ))}
                {b.hidden > 0 && (
                  <g
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      toggle(b.id);
                    }}
                  >
                    <circle cx={cx} cy={b.y + b.h / 2} r={9} fill="#fff" stroke={b.color} strokeWidth={1.5} />
                    <text x={cx} y={b.y + b.h / 2 + 3.5} fontSize={10} fontWeight={700} fill={b.color} textAnchor="middle">
                      {b.hidden > 99 ? 99 : b.hidden}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        {editBox && (
          <textarea
            ref={editRef}
            value={draft}
            dir="auto"
            aria-label={t.editNode}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (fresh.current === editing) dropFresh(editing!);
                fresh.current = null;
                setEditing(null);
                box.current?.focus();
              } else if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                commit();
              } else if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                const id = editing!;
                commit();
                requestAnimationFrame(() => addChild(id));
              }
            }}
            className="absolute z-10 resize-none rounded-lg border-2 border-brand-primary bg-white px-2 py-1 text-center text-[#111827] shadow-elevated outline-none"
            style={{ left: px(editBox.x) - 2, top: py(editBox.y) - 2, width: Math.max(140, editBox.w * zoom + 4), minHeight: editBox.h * zoom + 4, fontSize: editBox.size * zoom, lineHeight: 1.3, fontWeight: weight(editBox.depth) }}
          />
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <KeyHints
        items={[
          ["Tab", t.kChild],
          ["Enter", t.kSibling],
          [t.kTypeKey, t.kEdit],
          ["← → ↑ ↓", t.kMove],
          ["Space", t.kCollapse],
          ["Alt ↑ ↓", t.kReorder],
          ["Del", t.kDelete],
          ["Ctrl Z", t.undo],
        ]}
      />
      <DataBar
        t={t}
        c={c}
        status={status}
        accept=".json,.md,.markdown,.txt,.opml,application/json,text/markdown,text/plain"
        onImport={(txt, file) => {
          if (/\.json$/i.test(file.name) || txt.trim().startsWith("{")) {
            const raw = JSON.parse(txt);
            const col = parseCollection(raw, parseMap);
            const one = col ? null : parseMap(raw);
            const added = (col?.items ?? (one ? [one] : [])).map((m) => ({ ...m, id: uid() }));
            if (!added.length) return t.importBad;
            setDoc((d) => ({ ...d, current: added[0].id, items: [...d.items, ...added] }));
            return null;
          }
          return importOutline(txt, file.name);
        }}
        exports={[
          {
            label: "PNG",
            run: async () => {
              const s = mapSvg(lay);
              download(await svgToPng(s.svg, s.w, s.h, 2), `${name}.png`, "image/png");
            },
          },
          { label: "SVG", run: () => download(mapSvg(lay).svg, `${name}.svg`, "image/svg+xml") },
          { label: t.exportOutline, run: () => download(toOutline(map.root), `${name}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyOutline, run: () => copyText(toOutline(map.root)).then(() => undefined) },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-mind-map", ...doc }, null, 2), "mind-maps.json", "application/json") },
        ]}
      />

      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t.fromOutline}
        closeLabel={t.close}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOutline(t.outlineSample)}>
              {c.trySample}
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="ms-auto"
              disabled={!outline.trim()}
              onClick={() => {
                if (!importOutline(outline)) {
                  setImportOpen(false);
                  setOutline("");
                }
              }}
            >
              {t.createMap}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-text-secondary">{t.outlineHelp}</p>
        <Textarea value={outline} onChange={(e) => setOutline(e.target.value)} rows={10} aria-label={t.fromOutline} placeholder={t.outlineSample} className="font-mono text-[13px]" dir="auto" />
      </Dialog>
    </div>
  );
}
