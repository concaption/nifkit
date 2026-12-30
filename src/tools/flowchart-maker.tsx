"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { ArrowLeftRight, Copy, Grid, Maximize, MousePointer, Network, Redo2, Trash2, Undo2, Upload, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { CanvasToolbar, ChipGrid, ChipGroup, ColorField, EditorLayout, InspectorHint, InspectorSection, Segmented, SwatchRow, ToolbarButton, ToolbarDivider, fmt, useUndo, type ToolProps } from "./kit";
import { DiagramExport } from "./_kit-diagram/DiagramExport";
import { FLOW_SHAPE_MIME, FlowCanvas, newFlowId, ShapeIcon } from "./_kit-diagram/FlowCanvas";
import { alignNodes, clipOf, fitSize, layout, NO_SEL, parseMermaid, pasteNodes, removeSel, renderFlow, SHAPES, toMermaid, validateFlow, type AlignMode, type Arrow, type Dir, type EdgeStyle, type FEdge, type FlowDoc, type FNode, type Sel, type Shape } from "./_kit-diagram/flow";
import { useDiagramTheme } from "./_kit-diagram/hooks";
import { store, useHashShare } from "./_kit-diagram/share";
import type { Surface } from "./_kit-diagram/theme";

type Doc = FlowDoc & { surface: Surface };
const STORE_KEY = "nifkit.flowchart.v1";

const SAMPLES: Record<string, string> = {
  order: `flowchart TD
  A([Order received]) --> B{Payment ok?}
  B -->|Yes| C[Pack items]
  B -->|No| D[Email customer]
  D -.->|retry| B
  C --> E[/Ship parcel/]
  E --> F[(Orders DB)]
  E --> G([Done])`,
  login: `flowchart TD
  A([Open app]) --> B{Signed in?}
  B -->|Yes| H[Home screen]
  B -->|No| C[Show sign in]
  C --> D[/Email and password/]
  D --> E{Valid?}
  E -->|Yes| H
  E -->|No| F[Show error]
  F --> C
  H --> G([Done])`,
  support: `flowchart LR
  A([Ticket in]) --> B{Urgent?}
  B -->|Yes| C[Page on-call]
  B -->|No| D[Add to queue]
  C --> E[Fix and reply]
  D --> E
  E --> F[(Help desk)]`,
};

function fromSample(id: string, surface: Surface = "auto"): Doc {
  const r = parseMermaid(SAMPLES[id] ?? SAMPLES.order, newFlowId);
  return { ...(r?.doc ?? { nodes: [], edges: [], dir: "TB" }), surface };
}

function validate(raw: unknown): Doc | null {
  const d = validateFlow(raw);
  if (!d) return null;
  const s = (raw as { surface?: unknown }).surface;
  return { ...d, surface: (["auto", "light", "dark", "transparent"] as Surface[]).includes(s as Surface) ? (s as Surface) : "auto" };
}

export default function FlowchartMaker(props: ToolProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor({ t, c }: ToolProps) {
  const u = useUndo<Doc>(() => validate(store.get(STORE_KEY)) ?? fromSample("order"));
  const doc = u.state;
  const rf = useReactFlow();
  const [sel, setSel] = useState<Sel>(NO_SEL);
  const [editing, setEditing] = useState<string | null>(null);
  const [editEdge, setEditEdge] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [align, setAlign] = useState(true);
  const [boxSelect, setBoxSelect] = useState(false);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const theme = useDiagramTheme(doc.surface, "site");
  const loc = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";

  const fitSoon = useCallback(() => requestAnimationFrame(() => rf.fitView({ padding: 0.2, maxZoom: 1.2, duration: 250 })), [rf]);
  const share = useHashShare(
    doc,
    (d) => {
      u.reset(d);
      setSel(NO_SEL);
      fitSoon();
    },
    validate,
  );

  // Autosave in this browser.
  useEffect(() => {
    const id = setTimeout(() => store.set(STORE_KEY, doc), 400);
    return () => clearTimeout(id);
  }, [doc]);

  const update = useCallback((fn: (d: FlowDoc) => FlowDoc, merge?: string) => u.set((d) => ({ ...d, ...fn(d) }), merge ? { merge } : undefined), [u]);
  const replace = (d: Doc) => {
    u.set(d);
    setSel(NO_SEL);
    setEditing(null);
    fitSoon();
  };

  const selNodes = useMemo(() => doc.nodes.filter((n) => sel.nodes.includes(n.id)), [doc.nodes, sel.nodes]);
  const selEdges = useMemo(() => doc.edges.filter((e) => sel.edges.includes(e.id)), [doc.edges, sel.edges]);
  const one = selNodes.length === 1 ? selNodes[0] : null;
  const oneEdge = !selNodes.length && selEdges.length === 1 ? selEdges[0] : null;

  const setNodes = (patch: Partial<FNode> | ((n: FNode) => Partial<FNode>), merge?: string) => {
    const ids = new Set(sel.nodes);
    update((d) => ({ ...d, nodes: d.nodes.map((n) => (ids.has(n.id) ? { ...n, ...(typeof patch === "function" ? patch(n) : patch) } : n)) }), merge);
  };
  const setEdges = (patch: Partial<FEdge>, merge?: string) => {
    const ids = new Set(sel.edges);
    update((d) => ({ ...d, edges: d.edges.map((e) => (ids.has(e.id) ? { ...e, ...patch } : e)) }), merge);
  };
  const tidy = (dir: Dir = doc.dir) => {
    u.set((d) => ({ ...d, dir, nodes: layout({ ...d, dir }) }));
    fitSoon();
  };
  const addShape = (shape: Shape) => {
    const el = document.querySelector(".react-flow");
    const r = el?.getBoundingClientRect();
    const p = rf.screenToFlowPosition({ x: r ? r.left + r.width / 2 : 300, y: r ? r.top + r.height / 2 : 200 });
    const size = fitSize(shape, t.newStep);
    const id = newFlowId();
    // Nudge so repeated clicks do not stack exactly on top of each other.
    const busy = (x: number, y: number) => doc.nodes.some((n) => Math.abs(n.x - x) < 10 && Math.abs(n.y - y) < 10);
    let x = Math.round((p.x - size.w / 2) / 10) * 10,
      y = Math.round((p.y - size.h / 2) / 10) * 10;
    while (busy(x, y)) {
      x += 20;
      y += 20;
    }
    update((d) => ({ ...d, nodes: [...d.nodes, { id, shape, x, y, ...size, label: t.newStep, color: "" }] }));
    setSel({ nodes: [id], edges: [] });
    setEditing(id);
  };
  const deleteSel = () => {
    update((d) => removeSel(d, sel));
    setSel(NO_SEL);
  };
  const duplicate = () => {
    const r = pasteNodes(doc, clipOf(doc, sel.nodes), newFlowId);
    update(() => r.doc);
    setSel({ nodes: r.ids, edges: [] });
  };

  const runImport = (text: string) => {
    setImportMsg(null);
    const s = text.trim();
    if (!s) return;
    if (s.startsWith("{")) {
      try {
        const d = validate(JSON.parse(s));
        if (d) {
          replace({ ...d, surface: doc.surface });
          return setImportMsg({ ok: true, text: fmt(t.imported, { n: d.nodes.length }) });
        }
      } catch {
        /* fall through */
      }
      return setImportMsg({ ok: false, text: t.importBadJson });
    }
    const r = parseMermaid(s.replace(/^```(?:mermaid)?\s*|```\s*$/g, ""), newFlowId);
    if (!r || !r.doc.nodes.length) return setImportMsg({ ok: false, text: t.importBad });
    replace({ ...r.doc, surface: doc.surface });
    setImportMsg({ ok: true, text: r.skipped.length ? fmt(t.importedSkipped, { n: r.doc.nodes.length, lines: r.skipped.slice(0, 8).join(", ") }) : fmt(t.imported, { n: r.doc.nodes.length }) });
  };

  const out = useMemo(() => renderFlow(doc, theme), [doc, theme]);
  const mermaid = useMemo(() => toMermaid(doc), [doc]);
  const json = useMemo(() => JSON.stringify({ dir: doc.dir, nodes: doc.nodes, edges: doc.edges, surface: doc.surface }, null, 2), [doc]);
  const swatches = [...theme.palette.slice(0, 7)];

  const toolbar = (
    <CanvasToolbar label={t.toolbar}>
      <ToolbarButton label={t.undo} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo2 aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.redo} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo2 aria-hidden="true" />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.boxSelect} active={boxSelect} onClick={() => setBoxSelect((v) => !v)}>
        <MousePointer aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.snapGrid} active={snap} onClick={() => setSnap((v) => !v)}>
        <Grid aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.tidy} onClick={() => tidy()}>
        <Network aria-hidden="true" />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.zoomOut} onClick={() => rf.zoomOut({ duration: 150 })}>
        <ZoomOut aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.zoomIn} onClick={() => rf.zoomIn({ duration: 150 })}>
        <ZoomIn aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.fit} onClick={fitSoon}>
        <Maximize aria-hidden="true" />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const palette = (
    <div className="absolute start-2 top-2 z-10 flex max-h-[calc(100%-5rem)] flex-col gap-0.5 overflow-y-auto rounded-xl border border-border bg-surface-card/95 p-1 shadow-card backdrop-blur" role="group" aria-label={t.shapes}>
      {SHAPES.map((s) => (
        <button
          key={s}
          type="button"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(FLOW_SHAPE_MIME, s);
            e.dataTransfer.effectAllowed = "copy";
          }}
          onClick={() => addShape(s)}
          title={fmt(t.addShape, { shape: t[`shape_${s}`] })}
          aria-label={fmt(t.addShape, { shape: t[`shape_${s}`] })}
          className="flex h-9 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
        >
          <ShapeIcon shape={s} size={26} />
        </button>
      ))}
    </div>
  );

  const canvas = (
    <FlowCanvas
      doc={doc}
      theme={theme}
      sel={sel}
      setSel={setSel}
      update={update}
      commit={u.commit}
      snap={snap}
      align={align}
      boxSelect={boxSelect}
      editing={editing}
      setEditing={setEditing}
      editEdge={editEdge}
      setEditEdge={setEditEdge}
      labels={{ canvas: t.canvas, editLabel: t.label, edgeLabel: t.edgeLabel, newStep: t.newStep }}
    >
      {palette}
    </FlowCanvas>
  );

  const shapeOpts = SHAPES.map((s) => ({ value: s, label: <ShapeIcon shape={s} size={24} />, title: t[`shape_${s}`] }));
  const alignOpts: AlignMode[] = ["left", "hcenter", "right", "top", "vcenter", "bottom", "hspace", "vspace"];

  const inspector = (
    <>
      {selNodes.length > 0 && (
        <InspectorSection label={one ? t.step : fmt(t.stepsSelected, { n: selNodes.length })}>
          {one && <Textarea label={t.label} dir="auto" rows={2} value={one.label} onChange={(e) => setNodes({ label: e.target.value }, "label")} />}
          <ChipGrid label={t.shape} showLabel size="compact" columns={5} value={one?.shape ?? (selNodes.every((n) => n.shape === selNodes[0].shape) ? selNodes[0].shape : ("" as Shape))} onChange={(v: Shape) => setNodes((n) => ({ shape: v, ...(v === "circle" ? { h: n.w } : null) }))} options={shapeOpts} />
          <SwatchRow label={t.fill} value={one ? one.color || "none" : null} onChange={(v) => setNodes({ color: v === "none" ? "" : v })} options={[{ value: "none", color: theme.card, label: t.noFill }, ...swatches.map((col) => ({ value: col, color: col, label: col }))]} />
          <ColorField size="compact" label={t.customColor} allowNone noneLabel={t.noFill} value={one?.color || null} onChange={(v) => setNodes({ color: v ?? "" }, "color")} />
          {one && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField aria-label={t.width} prefix={t.w} value={one.w} min={40} max={1000} step={10} onChange={(v) => setNodes({ w: Math.max(40, v ?? one.w) }, "w")} />
              <NumberField aria-label={t.height} prefix={t.h} value={one.h} min={30} max={1000} step={10} onChange={(v) => setNodes({ h: Math.max(30, v ?? one.h) }, "h")} />
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => setNodes((n) => fitSize(n.shape, n.label))}>
              {t.fitText}
            </Button>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={duplicate}>
              <Copy size={15} aria-hidden="true" />
              {t.duplicate}
            </Button>
            <Button variant="danger" size="sm" className="gap-1.5" onClick={deleteSel}>
              <Trash2 size={15} aria-hidden="true" />
              {c.remove ?? t.delete}
            </Button>
          </div>
          {selNodes.length > 1 && <ChipGrid label={t.alignLabel} showLabel size="compact" columns={4} value={"" as AlignMode} onChange={(m: AlignMode) => update((d) => alignNodes(d, sel.nodes, m))} options={alignOpts.map((m) => ({ value: m, label: t[`align_${m}`] }))} />}
        </InspectorSection>
      )}

      {oneEdge && (
        <InspectorSection label={t.connector}>
          <div>
            <Input label={t.edgeLabel} dir="auto" value={oneEdge.label} onChange={(e) => setEdges({ label: e.target.value }, "elabel")} />
          </div>
          <Segmented label={t.lineStyle} showLabel value={oneEdge.style} onChange={(v: EdgeStyle) => setEdges({ style: v })} options={[{ value: "solid", label: t.solid }, { value: "dashed", label: t.dashed }, { value: "thick", label: t.thick }]} />
          <Segmented label={t.arrows} showLabel value={oneEdge.arrow} onChange={(v: Arrow) => setEdges({ arrow: v })} options={[{ value: "end", label: t.arrowEnd }, { value: "both", label: t.arrowBoth }, { value: "none", label: t.arrowNone }]} />
          <div className="flex flex-wrap gap-1.5">
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => update((d) => ({ ...d, edges: d.edges.map((e) => (e.id === oneEdge.id ? { ...e, from: e.to, to: e.from } : e)) }))}>
              <ArrowLeftRight size={15} aria-hidden="true" />
              {t.reverse}
            </Button>
            <Button variant="danger" size="sm" className="gap-1.5" onClick={deleteSel}>
              <Trash2 size={15} aria-hidden="true" />
              {c.remove ?? t.delete}
            </Button>
          </div>
        </InspectorSection>
      )}
      {!selNodes.length && selEdges.length > 1 && (
        <InspectorSection label={fmt(t.connectorsSelected, { n: selEdges.length })}>
          <Segmented label={t.lineStyle} showLabel value={selEdges.every((e) => e.style === selEdges[0].style) ? selEdges[0].style : ("" as EdgeStyle)} onChange={(v: EdgeStyle) => setEdges({ style: v })} options={[{ value: "solid", label: t.solid }, { value: "dashed", label: t.dashed }, { value: "thick", label: t.thick }]} />
          <Button variant="danger" size="sm" onClick={deleteSel}>
            {c.remove ?? t.delete}
          </Button>
        </InspectorSection>
      )}

      <InspectorSection label={t.diagram}>
        <ChipGroup label={t.examples} showLabel="inline" size="sm" onPick={(id) => (id === "blank" ? replace({ nodes: [], edges: [], dir: "TB", surface: doc.surface }) : replace(fromSample(id, doc.surface)))} options={[...Object.keys(SAMPLES).map((k) => ({ value: k, label: t[`ex_${k}`] })), { value: "blank", label: t.blank }]} />
        <Segmented label={t.direction} showLabel value={doc.dir} onChange={(v: Dir) => tidy(v)} options={(["TB", "LR", "BT", "RL"] as Dir[]).map((d) => ({ value: d, label: t[`dir_${d}`] }))} />
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => tidy()}>
          <Network size={15} aria-hidden="true" />
          {t.tidy}
        </Button>
        <Switch label={t.snapGrid} checked={snap} onChange={setSnap} />
        <Switch label={t.alignGuides} checked={align} onChange={setAlign} />
        <Segmented label={t.background} showLabel value={doc.surface} onChange={(v: Surface) => u.set((d) => ({ ...d, surface: v }))} options={[{ value: "auto", label: t.auto }, { value: "light", label: t.light }, { value: "dark", label: t.dark }, { value: "transparent", label: t.transparent }]} />
        <InspectorHint>{t.howTo}</InspectorHint>
      </InspectorSection>

      <InspectorSection label={c.export ?? t.export}>
        <DiagramExport
          c={c}
          name="flowchart"
          svg={() => out.svg}
          size={[out.width, out.height]}
          jpgBackground={theme.bg ?? "#ffffff"}
          code={[
            { id: "mermaid", label: "Mermaid", code: mermaid, filename: "flowchart.mmd" },
            { id: "json", label: "JSON", code: json, filename: "flowchart.json" },
          ]}
          share={{ label: t.copyLink, done: t.linkCopied, url: share.shareUrl }}
          print={{ label: t.print, title: "Flowchart", landscape: out.width > out.height }}
        />
        <InspectorHint>{t.saved}</InspectorHint>
      </InspectorSection>

      <InspectorSection label={t.import} defaultOpen={false}>
        <Textarea label={t.importLabel} dir="ltr" rows={5} className="font-mono text-xs" placeholder={"flowchart TD\n  A[Start] --> B{Ok?}\n  B -->|Yes| C[Done]"} value={importText} onChange={(e) => setImportText(e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          <Button variant="primary" size="sm" disabled={!importText.trim()} onClick={() => runImport(importText)}>
            {t.importReplace}
          </Button>
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => fileRef.current?.click()}>
            <Upload size={15} aria-hidden="true" />
            {t.openFile}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".mmd,.mermaid,.json,.txt,.md"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) runImport(await f.text());
            }}
          />
        </div>
        {importMsg && (
          <p role="status" className={"text-sm " + (importMsg.ok ? "text-text-secondary" : "text-semantic-error")}>
            {importMsg.text}
          </p>
        )}
        <InspectorHint>
          {t.relatedPre}{" "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/mermaid-editor/`}>
            {t.linkMermaid}
          </a>{" "}
          {t.relatedMid}{" "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/mind-map-maker/`}>
            {t.linkMindMap}
          </a>
          .
        </InspectorHint>
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={t.settings} height="min(760px, calc(100dvh - 7rem))" />;
}
