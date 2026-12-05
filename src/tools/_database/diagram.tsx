"use client";
// Entity-relationship diagram drawn as plain SVG: auto layout by relation depth, draggable boxes,
// crow's foot connectors, zoom, light/dark palette and SVG/PNG export. Shared by the ER-from-SQL and
// Prisma schema tools.
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, RotateCcw, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Check, download, type Common } from "../kit";

export type DField = { name: string; type: string; pk?: boolean; fk?: boolean; unique?: boolean; nullable?: boolean };
export type DEntity = { id: string; title: string; kind?: string; fields: DField[] };
export type DEdge = { from: string; fromField?: string; to: string; toField?: string; oneToOne?: boolean; manyToMany?: boolean; optional?: boolean; label?: string };

const CW = 7.25; // monospace char width at 12px
const ROW = 22;
const HEAD = 30;
const PAD = 12;
const GAP_X = 90;
const GAP_Y = 36;

type Box = { x: number; y: number; w: number; h: number };

function sizeOf(e: DEntity, showTypes: boolean) {
  const nameW = Math.max(...e.fields.map((f) => f.name.length + (f.pk || f.fk ? 3 : 0)), 4);
  const typeW = showTypes ? Math.max(...e.fields.map((f) => f.type.length), 0) : 0;
  const w = Math.max(e.title.length * 7.8 + PAD * 2, (nameW + typeW) * CW + PAD * 2 + (typeW ? 24 : 0), 140);
  return { w: Math.ceil(w), h: HEAD + Math.max(e.fields.length, 1) * ROW + 6 };
}

/** Rank = depth in the "references" graph (referenced tables on the left). */
function layout(entities: DEntity[], edges: DEdge[], showTypes: boolean): Record<string, Box> {
  const rank: Record<string, number> = {};
  const parents: Record<string, string[]> = {};
  for (const e of entities) parents[e.id] = [];
  for (const ed of edges) if (ed.from !== ed.to && parents[ed.from]) parents[ed.from].push(ed.to);
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    if (rank[id] !== undefined) return rank[id];
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const ps = (parents[id] ?? []).filter((p) => parents[p]);
    const d = ps.length ? Math.max(...ps.map(depth)) + 1 : 0;
    visiting.delete(id);
    return (rank[id] = d);
  };
  const connected = new Set(edges.flatMap((e) => [e.from, e.to]));
  entities.forEach((e) => depth(e.id));
  const cols: DEntity[][] = [];
  const loose: DEntity[] = [];
  for (const e of entities) {
    if (!connected.has(e.id)) loose.push(e);
    else (cols[rank[e.id]] ??= []).push(e);
  }
  const boxes: Record<string, Box> = {};
  let x = 20;
  let maxH = 0;
  for (const col of cols.filter(Boolean)) {
    let y = 20;
    let w = 0;
    for (const e of col) {
      const s = sizeOf(e, showTypes);
      boxes[e.id] = { x, y, ...s };
      y += s.h + GAP_Y;
      w = Math.max(w, s.w);
    }
    maxH = Math.max(maxH, y);
    x += w + GAP_X;
  }
  // Unrelated entities: a grid below (or alone).
  let lx = 20;
  let ly = cols.length ? maxH + 10 : 20;
  let rowH = 0;
  const limit = Math.max(x, 900);
  for (const e of loose) {
    const s = sizeOf(e, showTypes);
    if (lx + s.w > limit && lx > 20) {
      lx = 20;
      ly += rowH + GAP_Y;
      rowH = 0;
    }
    boxes[e.id] = { x: lx, y: ly, ...s };
    lx += s.w + 40;
    rowH = Math.max(rowH, s.h);
  }
  return boxes;
}

const PALETTES = {
  light: { bg: "#ffffff", box: "#ffffff", border: "#d4d4d8", head: "#f4f4f5", title: "#18181b", text: "#27272a", type: "#71717a", line: "#71717a", pk: "#b45309", fk: "#2563eb", enumHead: "#ecfdf5" },
  dark: { bg: "#18181b", box: "#27272a", border: "#3f3f46", head: "#323238", title: "#fafafa", text: "#e4e4e7", type: "#a1a1aa", line: "#a1a1aa", pk: "#fbbf24", fk: "#60a5fa", enumHead: "#1f3a30" },
};

export function DiagramView({ entities, edges, t, c, filename }: { entities: DEntity[]; edges: DEdge[]; t: Record<string, string>; c: Common; filename: string }) {
  const [showTypes, setShowTypes] = useState(true);
  const [dark, setDark] = useState(false);
  const [zoom, setZoom] = useState(1);
  const key = entities.map((e) => `${e.id}:${e.fields.length}`).join("|") + showTypes;
  const auto = useMemo(() => layout(entities, edges, showTypes), [entities, edges, showTypes]);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  useEffect(() => setMoved({}), [key]);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const P = dark ? PALETTES.dark : PALETTES.light;

  const boxes: Record<string, Box> = {};
  for (const e of entities) {
    const b = auto[e.id];
    if (!b) continue;
    const m = moved[e.id];
    boxes[e.id] = m ? { ...b, x: m.x, y: m.y } : b;
  }
  const all = Object.values(boxes);
  const W = Math.max(300, ...all.map((b) => b.x + b.w + 20));
  const H = Math.max(160, ...all.map((b) => b.y + b.h + 20));

  const fieldY = (id: string, field?: string) => {
    const b = boxes[id];
    const e = entities.find((x) => x.id === id);
    const i = field && e ? e.fields.findIndex((f) => f.name === field) : -1;
    return i >= 0 ? b.y + HEAD + i * ROW + ROW / 2 + 3 : b.y + HEAD / 2;
  };

  function connector(ed: DEdge, i: number) {
    const a = boxes[ed.from];
    const b = boxes[ed.to];
    if (!a || !b) return null;
    const y1 = fieldY(ed.from, ed.fromField);
    const y2 = fieldY(ed.to, ed.toField);
    if (ed.from === ed.to) {
      const x = a.x + a.w;
      return (
        <g key={i}>
          <path d={`M${x} ${y1} h28 V${y2} h-28`} fill="none" stroke={P.line} strokeWidth={1.3} />
          {endMark(x, y1, 1, ed.manyToMany || !ed.oneToOne ? "many" : "one", ed.optional)}
          {endMark(x, y2, 1, ed.manyToMany ? "many" : "one", false)}
        </g>
      );
    }
    const aRight = a.x + a.w;
    const bRight = b.x + b.w;
    let x1: number, x2: number, d1: number, d2: number;
    if (aRight + 20 < b.x) [x1, d1, x2, d2] = [aRight, 1, b.x, -1];
    else if (bRight + 20 < a.x) [x1, d1, x2, d2] = [a.x, -1, bRight, 1];
    else [x1, d1, x2, d2] = [aRight, 1, bRight, 1];
    const k = Math.max(40, Math.abs(x2 - x1) / 2);
    const path = `M${x1} ${y1} C${x1 + d1 * k} ${y1} ${x2 + d2 * k} ${y2} ${x2} ${y2}`;
    return (
      <g key={i}>
        <path d={path} fill="none" stroke={P.line} strokeWidth={1.3} />
        {endMark(x1, y1, d1, ed.manyToMany || !ed.oneToOne ? "many" : "one", ed.optional)}
        {endMark(x2, y2, d2, ed.manyToMany ? "many" : "one", ed.optional && !ed.manyToMany)}
        {ed.label && (
          <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} fontSize={10} fill={P.type} textAnchor="middle" fontFamily="ui-monospace, monospace">
            {ed.label}
          </text>
        )}
      </g>
    );
  }

  // Crow's foot end: "many" = three prongs, "one" = bar; optional adds a circle.
  function endMark(x: number, y: number, dir: number, kind: "one" | "many", optional?: boolean) {
    const s = P.line;
    const o = optional ? (
      <circle cx={x + dir * 22} cy={y} r={4} fill={P.bg} stroke={s} strokeWidth={1.2} />
    ) : (
      <line x1={x + dir * 20} y1={y - 6} x2={x + dir * 20} y2={y + 6} stroke={s} strokeWidth={1.3} />
    );
    if (kind === "many")
      return (
        <g>
          <path d={`M${x} ${y - 7} L${x + dir * 12} ${y} L${x} ${y + 7} M${x} ${y} H${x + dir * 12}`} fill="none" stroke={s} strokeWidth={1.3} />
          {o}
        </g>
      );
    return (
      <g>
        <line x1={x + dir * 12} y1={y - 6} x2={x + dir * 12} y2={y + 6} stroke={s} strokeWidth={1.3} />
        {o}
      </g>
    );
  }

  function onDown(e: React.PointerEvent, id: string) {
    const b = boxes[id];
    drag.current = { id, sx: e.clientX, sy: e.clientY, ox: b.x, oy: b.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const x = Math.max(0, d.ox + (e.clientX - d.sx) / zoom);
    const y = Math.max(0, d.oy + (e.clientY - d.sy) / zoom);
    setMoved((m) => ({ ...m, [d.id]: { x, y } }));
  }

  function svgText() {
    const el = svgRef.current;
    if (!el) return "";
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(W));
    clone.setAttribute("height", String(H));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML;
  }

  async function png() {
    const s = svgText();
    const img = new Image();
    const url = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" }));
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("svg"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = W * 2;
    canvas.height = H * 2;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    canvas.toBlob((b) => b && download(b, `${filename}.png`), "image/png");
  }

  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-2">
        <Check label={t.showTypes} v={showTypes} set={setShowTypes} />
        <Check label={t.darkDiagram} v={dark} set={setDark} />
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <IconButton label={t.zoomOut} size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.15).toFixed(2)))}>
            <ZoomOut size={15} aria-hidden="true" />
          </IconButton>
          <span className="w-12 text-center text-xs tabular-nums text-text-secondary" dir="ltr">
            {Math.round(zoom * 100)}%
          </span>
          <IconButton label={t.zoomIn} size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)))}>
            <ZoomIn size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.resetLayout} size="sm" variant="secondary" onClick={() => (setMoved({}), setZoom(1))}>
            <RotateCcw size={15} aria-hidden="true" />
          </IconButton>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(svgText(), `${filename}.svg`, "image/svg+xml")} disabled={!entities.length}>
            <Download size={15} aria-hidden="true" />
            SVG
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={png} disabled={!entities.length}>
            <Download size={15} aria-hidden="true" />
            PNG
          </Button>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.dragHint}</p>
      <div className="max-h-[70vh] overflow-auto rounded-2xl border border-border" style={{ background: P.bg }} dir="ltr">
        <svg
          ref={svgRef}
          width={W * zoom}
          height={H * zoom}
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={onMove}
          onPointerUp={() => (drag.current = null)}
          onPointerLeave={() => (drag.current = null)}
          role="img"
          aria-label={t.diagramLabel}
          style={{ touchAction: "none", display: "block" }}
        >
          <rect width={W} height={H} fill={P.bg} />
          {edges.map(connector)}
          {entities.map((e) => {
            const b = boxes[e.id];
            if (!b) return null;
            return (
              <g key={e.id} transform={`translate(${b.x} ${b.y})`} onPointerDown={(ev) => onDown(ev, e.id)} style={{ cursor: "move" }}>
                <rect width={b.w} height={b.h} rx={8} fill={P.box} stroke={P.border} />
                <path d={`M0 8 a8 8 0 0 1 8 -8 h${b.w - 16} a8 8 0 0 1 8 8 v${HEAD - 8} h-${b.w} z`} fill={e.kind === "enum" ? P.enumHead : P.head} stroke={P.border} />
                <text x={PAD} y={20} fontSize={13} fontWeight={700} fill={P.title} fontFamily="ui-sans-serif, system-ui, sans-serif">
                  {e.title}
                </text>
                {e.kind && e.kind !== "table" && (
                  <text x={b.w - PAD} y={20} fontSize={10} fill={P.type} textAnchor="end" fontFamily="ui-monospace, monospace">
                    {e.kind}
                  </text>
                )}
                {e.fields.map((f, i) => {
                  const y = HEAD + i * ROW + 15 + 3;
                  return (
                    <g key={f.name + i}>
                      {i > 0 && <line x1={0} x2={b.w} y1={HEAD + i * ROW + 3} y2={HEAD + i * ROW + 3} stroke={P.border} strokeOpacity={0.5} />}
                      <text x={PAD} y={y} fontSize={12} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fill={P.text}>
                        {f.pk && <tspan fill={P.pk} fontWeight={700}>PK </tspan>}
                        {!f.pk && f.fk && <tspan fill={P.fk} fontWeight={700}>FK </tspan>}
                        <tspan fontWeight={f.pk ? 700 : 400}>{f.name}</tspan>
                        {f.nullable === false && !f.pk ? <tspan fill={P.type}> *</tspan> : null}
                      </text>
                      {showTypes && (
                        <text x={b.w - PAD} y={y} fontSize={11} textAnchor="end" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fill={P.type}>
                          {f.type}
                          {f.unique && !f.pk ? " UQ" : ""}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
