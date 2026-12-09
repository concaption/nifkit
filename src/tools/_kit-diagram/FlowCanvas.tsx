"use client";
// Interactive flowchart canvas on xyflow (MIT). The document (FlowDoc) is the single source of truth: nodes and
// edges are derived from it every render, and every gesture goes back through `update` so undo, autosave and the
// share link all see the same state. Edges are "floating" (routed between node boxes by flow.ts), so what you see
// is exactly what the SVG export draws.
import "@xyflow/react/dist/base.css";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  ConnectionMode,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  NodeResizer,
  Position,
  ReactFlow,
  useReactFlow,
  ViewportPortal,
  type Connection,
  type Edge,
  type EdgeChange,
  type EdgeProps,
  type FinalConnectionState,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import {
  addAfter,
  clipOf,
  edgeColor,
  edgeOffsets,
  fitSize,
  labelLines,
  moveNodes,
  nodeColors,
  pasteNodes,
  removeSel,
  route,
  shapePath,
  snapAlign,
  textRoom,
  textShift,
  type FEdge,
  type FlowDoc,
  type FNode,
  type Guides,
  type Sel,
  type Shape,
} from "./flow";
import type { DiagramTheme } from "./theme";

export const FLOW_SHAPE_MIME = "application/x-nifkit-flow-shape";
export const newFlowId = () => Math.random().toString(36).slice(2, 9);

type Ctx = {
  byId: Map<string, FNode>;
  edgeById: Map<string, FEdge>;
  offs: Map<string, number>;
  theme: DiagramTheme;
  ec: string;
  single: boolean;
  editing: string | null;
  editEdge: string | null;
  setNodeLabel: (id: string, v: string) => void;
  setEdgeLabel: (id: string, v: string) => void;
  stopEditing: () => void;
  labels: FlowCanvasLabels;
};
const FlowCtx = createContext<Ctx | null>(null);

export type FlowCanvasLabels = { canvas: string; editLabel: string; edgeLabel: string; newStep: string };

const HANDLES: [string, Position][] = [
  ["t", Position.Top],
  ["r", Position.Right],
  ["b", Position.Bottom],
  ["l", Position.Left],
];

function LabelEditor({ value, onChange, onDone, label, className, style }: { value: string; onChange: (v: string) => void; onDone: () => void; label: string; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      dir="auto"
      rows={Math.max(1, value.split("\n").length)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
          e.preventDefault();
          onDone();
        }
      }}
      className={"nodrag nopan nowheel resize-none bg-transparent text-center outline-none " + (className ?? "")}
      style={style}
    />
  );
}

const ShapeNode = memo(function ShapeNode({ id, selected }: NodeProps) {
  const ctx = useContext(FlowCtx)!;
  const n = ctx.byId.get(id);
  if (!n) return null;
  const th = ctx.theme;
  const col = nodeColors(n, th);
  const editing = ctx.editing === id;
  const room = textRoom(n.shape, n.w);
  const lines = labelLines(n.label, room);
  const shift = textShift(n.shape, n.h) * 2;
  return (
    <div className="group relative" style={{ width: n.w, height: n.h }}>
      <NodeResizer isVisible={!!selected && ctx.single && !editing} minWidth={40} minHeight={30} color={th.accent} handleStyle={{ width: 9, height: 9, borderRadius: 2 }} />
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width={n.w} height={n.h} aria-hidden="true">
        <path d={shapePath(n.shape, n.w, n.h)} fill={col.fill} stroke={selected ? th.accent : col.stroke} strokeWidth={selected ? 2 : 1.5} strokeLinejoin="round" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center" style={{ color: col.ink, fontSize: 14, lineHeight: "18px", fontFamily: th.font, paddingTop: shift }}>
        {editing ? (
          <LabelEditor label={ctx.labels.editLabel} value={n.label} onChange={(v) => ctx.setNodeLabel(id, v)} onDone={ctx.stopEditing} style={{ width: room, color: col.ink, font: "inherit", lineHeight: "18px" }} />
        ) : (
          lines.map((l, i) => (
            <span key={i} dir="auto" className="block max-w-full whitespace-pre">
              {l || "\u00a0"}
            </span>
          ))
        )}
      </div>
      {HANDLES.map(([hid, pos]) => (
        <Handle
          key={hid}
          id={hid}
          type="source"
          position={pos}
          className={"transition-opacity motion-reduce:transition-none " + (selected ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
          style={{ width: 11, height: 11, background: th.accent, border: `2px solid ${th.bg ?? th.card}`, borderRadius: 999 }}
        />
      ))}
    </div>
  );
});

function FloatEdge({ id, source, target, markerEnd, markerStart, selected }: EdgeProps) {
  const ctx = useContext(FlowCtx)!;
  const a = ctx.byId.get(source),
    b = ctx.byId.get(target),
    e = ctx.edgeById.get(id);
  if (!a || !b || !e) return null;
  const r = route(a, b, 8, ctx.offs.get(id) ?? 0);
  const th = ctx.theme;
  const color = selected ? th.accent : ctx.ec;
  const editing = ctx.editEdge === id;
  return (
    <>
      <BaseEdge
        id={id}
        path={r.d}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={18}
        style={{ stroke: color, strokeWidth: e.style === "thick" ? 3 : selected ? 2 : 1.6, strokeDasharray: e.style === "dashed" ? "6 5" : undefined }}
      />
      {(e.label || editing) && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan absolute rounded px-1.5 py-0.5 text-center"
            style={{ transform: `translate(-50%, -50%) translate(${r.lx}px, ${r.ly}px)`, pointerEvents: "all", background: th.bg ?? th.card, color: selected ? th.accent : th.sub, fontSize: 12, lineHeight: "15px", fontFamily: th.font, whiteSpace: "pre" }}
          >
            {editing ? <LabelEditor label={ctx.labels.edgeLabel} value={e.label} onChange={(v) => ctx.setEdgeLabel(id, v)} onDone={ctx.stopEditing} style={{ width: Math.max(80, e.label.length * 7 + 20), color: th.fg, font: "inherit" }} /> : e.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { shape: ShapeNode };
const edgeTypes = { float: FloatEdge };

export type FlowCanvasProps = {
  doc: FlowDoc;
  theme: DiagramTheme;
  sel: Sel;
  setSel: (s: Sel) => void;
  /** Apply a change with undo history; a merge key folds a continuous gesture into one step. */
  update: (fn: (d: FlowDoc) => FlowDoc, merge?: string) => void;
  commit: () => void;
  snap: boolean;
  align: boolean;
  boxSelect: boolean;
  editing: string | null;
  setEditing: (id: string | null) => void;
  editEdge: string | null;
  setEditEdge: (id: string | null) => void;
  labels: FlowCanvasLabels;
  children?: ReactNode;
};

export function FlowCanvas({ doc, theme, sel, setSel, update, commit, snap, align, boxSelect, editing, setEditing, editEdge, setEditEdge, labels, children }: FlowCanvasProps) {
  const rf = useReactFlow();
  const [guides, setGuides] = useState<Guides>({ v: [], h: [] });
  const wrap = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const clip = useRef<ReturnType<typeof clipOf> | null>(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  const docRef = useRef(doc);
  docRef.current = doc;

  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);
  const edgeById = useMemo(() => new Map(doc.edges.map((e) => [e.id, e])), [doc.edges]);
  const offs = useMemo(() => edgeOffsets(doc.edges), [doc.edges]);
  const ec = edgeColor(theme);
  const selN = useMemo(() => new Set(sel.nodes), [sel.nodes]);
  const selE = useMemo(() => new Set(sel.edges), [sel.edges]);

  const nodes: Node[] = useMemo(() => doc.nodes.map((n) => ({ id: n.id, type: "shape", position: { x: n.x, y: n.y }, width: n.w, height: n.h, data: {}, selected: selN.has(n.id), ariaLabel: n.label || n.shape })), [doc.nodes, selN]);
  const edges: Edge[] = useMemo(
    () =>
      doc.edges.map((e) => {
        const on = selE.has(e.id);
        const m = { type: MarkerType.ArrowClosed, color: on ? theme.accent : ec, width: 14, height: 14, markerUnits: "userSpaceOnUse" };
        return { id: e.id, source: e.from, target: e.to, type: "float", selected: on, markerEnd: e.arrow !== "none" ? m : undefined, markerStart: e.arrow === "both" ? m : undefined, ariaLabel: e.label || undefined };
      }),
    [doc.edges, selE, theme.accent, ec],
  );

  const setNodeLabel = useCallback((id: string, v: string) => update((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, label: v } : n)) }), "label" + id), [update]);
  const setEdgeLabel = useCallback((id: string, v: string) => update((d) => ({ ...d, edges: d.edges.map((e) => (e.id === id ? { ...e, label: v } : e)) }), "elabel" + id), [update]);
  const stopEditing = useCallback(() => {
    // Grow a node that the new label no longer fits (never shrink what the user sized).
    const id = editing;
    if (id)
      update((d) => ({
        ...d,
        nodes: d.nodes.map((n) => {
          if (n.id !== id) return n;
          const f = fitSize(n.shape, n.label);
          return f.w > n.w || f.h > n.h ? { ...n, w: Math.max(n.w, f.w), h: Math.max(n.h, f.h) } : n;
        }),
      }));
    commit();
    setEditing(null);
    setEditEdge(null);
    wrap.current?.focus({ preventScroll: true });
  }, [editing, update, commit, setEditing, setEditEdge]);

  const ctx: Ctx = { byId, edgeById, offs, theme, ec, single: sel.nodes.length === 1, editing, editEdge, setNodeLabel, setEdgeLabel, stopEditing, labels };

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      let nextSel: Sel | null = null;
      const moves = new Map<string, { x: number; y: number }>();
      const sizes = new Map<string, { w: number; h: number }>();
      let dragging = false,
        ended = false;
      for (const c of changes) {
        if (c.type === "select") {
          const s: Sel = nextSel ?? { ...selRef.current, nodes: [...selRef.current.nodes] };
          s.nodes = c.selected ? [...new Set([...s.nodes, c.id])] : s.nodes.filter((x) => x !== c.id);
          nextSel = s;
        } else if (c.type === "position") {
          if (c.position) moves.set(c.id, c.position);
          if (c.dragging) dragging = true;
          if (c.dragging === false) ended = true;
        } else if (c.type === "dimensions" && c.resizing && c.dimensions) sizes.set(c.id, { w: Math.max(40, Math.round(c.dimensions.width)), h: Math.max(30, Math.round(c.dimensions.height)) });
        else if (c.type === "dimensions" && c.resizing === false) ended = true;
      }
      if (nextSel) setSel(nextSel);
      if (moves.size || sizes.size) {
        const d = docRef.current;
        // Snap the whole moving group by one delta, taken from the first moving node.
        let dx = 0,
          dy = 0,
          g: Guides = { v: [], h: [] };
        const first = [...moves.entries()][0];
        if (first && dragging && !sizes.size) {
          const n = d.nodes.find((x) => x.id === first[0])!;
          const p = first[1];
          let x = p.x,
            y = p.y;
          if (snap) {
            x = Math.round(x / 10) * 10;
            y = Math.round(y / 10) * 10;
          }
          if (align) {
            const others = d.nodes.filter((o) => !moves.has(o.id));
            const s = snapAlign({ x: p.x, y: p.y, w: n.w, h: n.h }, others);
            if (s.guides.v.length) x = s.x;
            if (s.guides.h.length) y = s.y;
            g = s.guides;
          }
          dx = x - p.x;
          dy = y - p.y;
        }
        setGuides(g);
        update(
          (doc0) => ({
            ...doc0,
            nodes: doc0.nodes.map((n) => {
              const m = moves.get(n.id),
                s = sizes.get(n.id);
              if (!m && !s) return n;
              return { ...n, ...(m ? { x: Math.round(m.x + dx), y: Math.round(m.y + dy) } : null), ...(s ? { w: s.w, h: s.h } : null) };
            }),
          }),
          sizes.size ? "resize" : "move",
        );
      }
      if (ended) {
        setGuides({ v: [], h: [] });
        commit();
      }
    },
    [setSel, snap, align, update, commit],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      let s: Sel | null = null;
      for (const c of changes)
        if (c.type === "select") {
          s = s ?? { ...selRef.current, edges: [...selRef.current.edges] };
          s.edges = c.selected ? [...new Set([...s.edges, c.id])] : s.edges.filter((x) => x !== c.id);
        }
      if (s) setSel(s);
    },
    [setSel],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target) return;
      update((d) => (d.edges.some((e) => e.from === c.source && e.to === c.target) && c.source !== c.target ? d : { ...d, edges: [...d.edges, { id: newFlowId(), from: c.source, to: c.target, label: "", style: "solid", arrow: "end" }] }));
    },
    [update],
  );

  /** Dropping a new connection on empty canvas adds a connected step there. */
  const onConnectEnd = useCallback(
    (ev: MouseEvent | TouchEvent, st: FinalConnectionState) => {
      if (st.isValid || !st.fromNode) return;
      const pt = "changedTouches" in ev ? ev.changedTouches[0] : ev;
      const target = (ev.target as Element | null)?.closest?.(".react-flow__node");
      if (target) return;
      const p = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const from = byId.get(st.fromNode.id);
      const shape: Shape = from && from.shape !== "diamond" && from.shape !== "circle" && from.shape !== "stadium" ? from.shape : "rect";
      const size = fitSize(shape, labels.newStep);
      const id = newFlowId();
      update((d) => ({
        ...d,
        nodes: [...d.nodes, { id, shape, x: Math.round((p.x - size.w / 2) / 10) * 10, y: Math.round((p.y - size.h / 2) / 10) * 10, ...size, label: labels.newStep, color: from?.color ?? "" }],
        edges: [...d.edges, { id: newFlowId(), from: st.fromNode!.id, to: id, label: "", style: "solid", arrow: "end" }],
      }));
      setSel({ nodes: [id], edges: [] });
      setEditing(id);
    },
    [rf, byId, labels.newStep, update, setSel, setEditing],
  );

  const addAt = useCallback(
    (shape: Shape, clientX: number, clientY: number) => {
      const p = rf.screenToFlowPosition({ x: clientX, y: clientY });
      const size = fitSize(shape, labels.newStep);
      const id = newFlowId();
      update((d) => ({ ...d, nodes: [...d.nodes, { id, shape, x: Math.round((p.x - size.w / 2) / 10) * 10, y: Math.round((p.y - size.h / 2) / 10) * 10, ...size, label: labels.newStep, color: "" }] }));
      setSel({ nodes: [id], edges: [] });
      setEditing(id);
    },
    [rf, labels.newStep, update, setSel, setEditing],
  );

  // Keyboard shortcuts while the canvas is the active area.
  useEffect(() => {
    const onDown = (e: PointerEvent) => (active.current = !!wrap.current?.contains(e.target as globalThis.Node));
    const onKey = (e: KeyboardEvent) => {
      if (!active.current || editing || editEdge) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=''], [contenteditable=true]")) return;
      const d = docRef.current,
        s = selRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key;
      const done = () => e.preventDefault();
      if ((k === "Delete" || k === "Backspace") && (s.nodes.length || s.edges.length)) {
        done();
        update((x) => removeSel(x, s));
        setSel({ nodes: [], edges: [] });
      } else if (mod && k.toLowerCase() === "a") {
        done();
        setSel({ nodes: d.nodes.map((n) => n.id), edges: d.edges.map((x) => x.id) });
      } else if (mod && k.toLowerCase() === "c" && s.nodes.length) {
        clip.current = clipOf(d, s.nodes);
      } else if (mod && k.toLowerCase() === "x" && s.nodes.length) {
        clip.current = clipOf(d, s.nodes);
        done();
        update((x) => removeSel(x, s));
        setSel({ nodes: [], edges: [] });
      } else if (mod && (k.toLowerCase() === "v" || k.toLowerCase() === "d")) {
        const c = k.toLowerCase() === "d" ? (s.nodes.length ? clipOf(d, s.nodes) : null) : clip.current;
        if (!c) return;
        done();
        const r = pasteNodes(d, c, newFlowId);
        update(() => r.doc);
        if (k.toLowerCase() === "v") clip.current = { nodes: c.nodes.map((n) => ({ ...n, x: n.x + 30, y: n.y + 30 })), edges: c.edges };
        setSel({ nodes: r.ids, edges: [] });
      } else if (k.startsWith("Arrow") && s.nodes.length && !mod) {
        done();
        const step = e.shiftKey ? 10 : 1;
        const dx = k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0,
          dy = k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0;
        update((x) => moveNodes(x, s.nodes, dx, dy), "nudge");
      } else if ((k === "Enter" || k === "F2") && !mod) {
        if (s.nodes.length === 1) {
          done();
          setEditing(s.nodes[0]);
        } else if (s.edges.length === 1 && !s.nodes.length) {
          done();
          setEditEdge(s.edges[0]);
        }
      } else if (k === "Tab" && s.nodes.length === 1 && !mod) {
        done();
        const r = addAfter(d, s.nodes[0], newFlowId, labels.newStep);
        update(() => r.doc);
        setSel({ nodes: [r.id], edges: [] });
        setEditing(r.id);
        const n = r.doc.nodes.find((x) => x.id === r.id)!;
        rf.setCenter(n.x + n.w / 2, n.y + n.h / 2, { zoom: rf.getZoom(), duration: 200 });
      } else if (k === "Escape") {
        setSel({ nodes: [], edges: [] });
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [editing, editEdge, update, setSel, setEditing, setEditEdge, labels.newStep, rf]);

  return (
    <FlowCtx.Provider value={ctx}>
      <div
        ref={wrap}
        tabIndex={-1}
        dir="ltr"
        aria-label={labels.canvas}
        role="application"
        className="absolute inset-0 outline-none"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(FLOW_SHAPE_MIME)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={(e) => {
          const shape = e.dataTransfer.getData(FLOW_SHAPE_MIME) as Shape;
          if (!shape) return;
          e.preventDefault();
          active.current = true;
          addAt(shape, e.clientX, e.clientY);
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest(".react-flow__pane") && !(e.target as Element).closest(".react-flow__node, .react-flow__edge")) addAt("rect", e.clientX, e.clientY);
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          onNodeDoubleClick={(_, n) => setEditing(n.id)}
          onEdgeDoubleClick={(_, ed) => setEditEdge(ed.id)}
          onPaneClick={() => setSel({ nodes: [], edges: [] })}
          connectionMode={ConnectionMode.Loose}
          connectionLineStyle={{ stroke: theme.accent, strokeWidth: 2, strokeDasharray: "5 4" }}
          connectionRadius={28}
          deleteKeyCode={null}
          selectionKeyCode="Shift"
          multiSelectionKeyCode={["Shift", "Meta", "Control"]}
          panOnDrag={boxSelect ? [1, 2] : true}
          selectionOnDrag={boxSelect}
          panOnScroll={false}
          zoomOnDoubleClick={false}
          minZoom={0.15}
          maxZoom={3}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }}
          proOptions={{ hideAttribution: true }}
          colorMode={theme.dark ? "dark" : "light"}
          style={{ background: theme.bg ?? "transparent" }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color={theme.grid} />
          <ViewportPortal>
            {guides.v.map((x) => (
              <div key={"v" + x} className="pointer-events-none absolute" style={{ left: x, top: -5000, width: 1, height: 10000, background: theme.accent, opacity: 0.7 }} />
            ))}
            {guides.h.map((y) => (
              <div key={"h" + y} className="pointer-events-none absolute" style={{ top: y, left: -5000, height: 1, width: 10000, background: theme.accent, opacity: 0.7 }} />
            ))}
          </ViewportPortal>
        </ReactFlow>
        {children}
      </div>
    </FlowCtx.Provider>
  );
}

/** Small inline preview of a shape, for palettes and pickers. */
export function ShapeIcon({ shape, size = 28, color = "currentColor" }: { shape: Shape; size?: number; color?: string }) {
  const w = shape === "circle" ? 18 : 26,
    h = 18;
  return (
    <svg width={size} height={(size * 20) / 28} viewBox="-1 -1 28 20" aria-hidden="true">
      <path d={shapePath(shape, w, h)} transform={shape === "circle" ? "translate(4 0)" : undefined} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
