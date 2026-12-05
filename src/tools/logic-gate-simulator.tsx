"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Download, Maximize, Pause, Play, SkipForward, Trash2, Upload, ZoomIn, ZoomOut } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Panel, Segmented, download, fmt, type ToolProps } from "./kit";
import { ExportButtons } from "./eng-plot";
import { DataTable, H, Mono } from "./_eng-computer/ui";
import { EXAMPLES, MULTI, emptySim, inCount, inPort, isSequential, labelOf, newId, outCount, outPort, outputValue, propagate, size, truthTable, type Circuit, type Comp, type GType, type PortRef, type Sim } from "./_eng-computer/circuit";
import { minimize, sopStr } from "./_eng-computer/boolean";

const LS_SAVED = "nifkit-logic-circuits";
const LS_CURRENT = "nifkit-logic-current";
const GRID = 10;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const HIGH = "var(--color-brand-primary)";
const LOW = "var(--color-text-tertiary)";
const INK = "var(--color-text-primary)";
const CARD = "var(--color-surface-card)";

type VB = { x: number; y: number; w: number; h: number };
type Sel = { kind: "comp" | "wire"; id: string } | null;
type Pending = { c: string; p: number; out: boolean } | null;
type Drag =
  | { kind: "comp"; id: string; ox: number; oy: number; sx: number; sy: number; moved: boolean }
  | { kind: "wire"; from: { c: string; p: number; out: boolean }; sx: number; sy: number; moved: boolean }
  | { kind: "pan"; cx: number; cy: number; vb0: VB; moved: boolean }
  | null;

function lsGet<T>(k: string): T | null {
  try {
    const s = localStorage.getItem(k);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
function lsSet(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}
function valid(x: unknown): x is Circuit {
  const c = x as Circuit;
  return !!c && Array.isArray(c.comps) && Array.isArray(c.wires) && c.comps.every((k) => typeof k.id === "string" && typeof k.type === "string" && Number.isFinite(k.x) && Number.isFinite(k.y));
}

const PALETTE: { type: GType; key?: string; label?: string }[] = [
  { type: "INPUT", key: "pSwitch" },
  { type: "CLOCK", key: "pClock" },
  { type: "HIGH", label: "1" },
  { type: "LOW", label: "0" },
  { type: "OUTPUT", key: "pLed" },
  { type: "AND", label: "AND" },
  { type: "OR", label: "OR" },
  { type: "NOT", label: "NOT" },
  { type: "NAND", label: "NAND" },
  { type: "NOR", label: "NOR" },
  { type: "XOR", label: "XOR" },
  { type: "XNOR", label: "XNOR" },
  { type: "BUF", key: "pBuf" },
  { type: "DFF", key: "pDff" },
  { type: "TFF", key: "pTff" },
];

/** Gate body drawn in local coordinates. */
function Body({ c, sel, outs }: { c: Comp; sel: boolean; outs: number[] }) {
  const { w, h } = size(c);
  const stroke = sel ? HIGH : INK;
  const sw = sel ? 2.5 : 1.6;
  const L = 12;
  const bubble = c.type === "NAND" || c.type === "NOR" || c.type === "XNOR" || c.type === "NOT";
  const R = w - (bubble ? 18 : 10);
  const bw = R - L;
  const ins = inCount(c);
  const leads: ReactNode[] = [];
  for (let i = 0; i < ins; i++) {
    const y = inPort(c, i).y - c.y;
    leads.push(<line key={"l" + i} x1={0} y1={y} x2={L + (c.type === "OR" || c.type === "NOR" || c.type === "XOR" || c.type === "XNOR" ? 6 : 0)} y2={y} stroke={INK} strokeWidth={1.4} />);
  }
  const outLead = <line x1={R + (bubble ? 8 : 0)} y1={h / 2} x2={w} y2={h / 2} stroke={INK} strokeWidth={1.4} />;
  let shape: ReactNode = null;
  switch (c.type) {
    case "AND":
    case "NAND":
      shape = <path d={`M${L},0 H${R - h / 2} A${h / 2},${h / 2} 0 0 1 ${R - h / 2},${h} H${L} Z`} fill={CARD} stroke={stroke} strokeWidth={sw} />;
      break;
    case "OR":
    case "NOR":
    case "XOR":
    case "XNOR": {
      const x0 = c.type === "XOR" || c.type === "XNOR" ? L + 6 : L;
      shape = (
        <>
          <path d={`M${x0},0 Q${x0 + bw * 0.6},0 ${R},${h / 2} Q${x0 + bw * 0.6},${h} ${x0},${h} Q${x0 + bw * 0.28},${h / 2} ${x0},0 Z`} fill={CARD} stroke={stroke} strokeWidth={sw} />
          {x0 !== L && <path d={`M${L - 2},0 Q${L - 2 + bw * 0.28},${h / 2} ${L - 2},${h}`} fill="none" stroke={stroke} strokeWidth={sw} />}
        </>
      );
      break;
    }
    case "NOT":
    case "BUF":
      shape = <path d={`M${L},2 L${R},${h / 2} L${L},${h - 2} Z`} fill={CARD} stroke={stroke} strokeWidth={sw} />;
      break;
    case "INPUT": {
      const on = !!c.on;
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={8} fill={CARD} stroke={stroke} strokeWidth={sw} />
          <rect x={6} y={8} width={26} height={h - 16} rx={(h - 16) / 2} fill={on ? HIGH : "var(--color-surface-section)"} stroke={LOW} strokeWidth={1} />
          <circle cx={on ? 32 - (h - 16) / 2 : 6 + (h - 16) / 2} cy={h / 2} r={(h - 16) / 2 - 2} fill={CARD} />
          <text x={45} y={h / 2 + 5} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>{on ? 1 : 0}</text>
          <text x={w / 2} y={-6} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{c.label}</text>
        </>
      );
    }
    case "CLOCK":
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={8} fill={CARD} stroke={stroke} strokeWidth={sw} />
          <path d={`M8,${h - 10} H16 V10 H26 V${h - 10} H36 V10 H44`} fill="none" stroke={outs[0] ? HIGH : LOW} strokeWidth={2} />
          <text x={w / 2} y={-6} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{c.label}</text>
        </>
      );
    case "HIGH":
    case "LOW":
      return (
        <>
          <rect x={0} y={0} width={w} height={h} rx={6} fill={CARD} stroke={stroke} strokeWidth={sw} />
          <text x={w / 2} y={h / 2 + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={c.type === "HIGH" ? HIGH : LOW}>{c.type === "HIGH" ? 1 : 0}</text>
        </>
      );
    case "DFF":
    case "TFF":
      return (
        <>
          {leads}
          <rect x={8} y={0} width={w - 16} height={h} rx={4} fill={CARD} stroke={stroke} strokeWidth={sw} />
          <line x1={w - 8} y1={outPort(c, 0).y - c.y} x2={w} y2={outPort(c, 0).y - c.y} stroke={INK} strokeWidth={1.4} />
          <line x1={w - 8} y1={outPort(c, 1).y - c.y} x2={w} y2={outPort(c, 1).y - c.y} stroke={INK} strokeWidth={1.4} />
          <text x={14} y={inPort(c, 0).y - c.y + 4} fontSize="12" fill={INK}>{c.type === "DFF" ? "D" : "T"}</text>
          <path d={`M8,${inPort(c, 1).y - c.y - 6} L16,${inPort(c, 1).y - c.y} L8,${inPort(c, 1).y - c.y + 6}`} fill="none" stroke={INK} strokeWidth={1.4} />
          <text x={w - 14} y={outPort(c, 0).y - c.y + 4} textAnchor="end" fontSize="12" fill={INK}>Q</text>
          <text x={w - 14} y={outPort(c, 1).y - c.y + 4} textAnchor="end" fontSize="12" fill={INK}>Q&apos;</text>
          <text x={w / 2} y={h + 14} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">{c.type === "DFF" ? "D FF" : "T FF"}</text>
        </>
      );
    case "OUTPUT":
      return null;
  }
  return (
    <>
      {leads}
      {shape}
      {bubble && <circle cx={R + 4} cy={h / 2} r={4} fill={CARD} stroke={stroke} strokeWidth={sw} />}
      {outLead}
      {ins > 2 && c.type !== "NOT" && <text x={(L + R) / 2} y={h / 2 + 4} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">{ins}</text>}
    </>
  );
}

export default function LogicGateSimulator({ t, c: common }: ToolProps) {
  const [circ, setCirc] = useState<Circuit>(() => structuredClone(EXAMPLES.halfAdder));
  const [clock, setClock] = useState(0);
  const [sim, setSim] = useState<Sim>(emptySim());
  const [stable, setStable] = useState(true);
  const [running, setRunning] = useState(false);
  const [hz, setHz] = useState("1");
  const [sel, setSel] = useState<Sel>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [temp, setTemp] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [vb, setVb] = useState<VB>({ x: 0, y: 0, w: 900, h: 560 });
  const [saved, setSaved] = useState<Record<string, Circuit>>({});
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>(null);
  const simRef = useRef(sim);
  simRef.current = sim;
  const fileRef = useRef<HTMLInputElement>(null);

  // Restore the last circuit and saved list (browser storage may be unavailable).
  useEffect(() => {
    const cur = lsGet<Circuit>(LS_CURRENT);
    if (cur && valid(cur)) setCirc(cur);
    const s = lsGet<Record<string, Circuit>>(LS_SAVED);
    if (s && typeof s === "object") setSaved(s);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => lsSet(LS_CURRENT, circ), 400);
    return () => clearTimeout(id);
  }, [circ]);

  // Re-simulate whenever the circuit or clock changes.
  useEffect(() => {
    const r = propagate(circ, simRef.current, clock);
    setSim(r.sim);
    setStable(r.stable);
  }, [circ, clock]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setClock((k) => 1 - k), 500 / Number(hz));
    return () => clearInterval(id);
  }, [running, hz]);

  // Keep the viewBox aspect equal to the canvas box; start zoomed in on phones.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const apply = () => {
      const r = el.clientHeight / Math.max(1, el.clientWidth);
      setVb((v) => ({ ...v, h: v.w * r }));
    };
    if (el.clientWidth < 640) setVb((v) => ({ ...v, w: 560 }));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toSvg = useCallback((cx: number, cy: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const byId = useMemo(() => new Map(circ.comps.map((k) => [k.id, k])), [circ.comps]);
  const val = (r: PortRef) => sim.vals[r.c]?.[r.p] ?? 0;

  const connect = (a: { c: string; p: number; out: boolean }, b: { c: string; p: number; out: boolean }) => {
    if (a.out === b.out) return false;
    const from = a.out ? a : b, to = a.out ? b : a;
    setCirc((cc) => ({ ...cc, wires: [...cc.wires.filter((w) => !(w.to.c === to.c && w.to.p === to.p)), { id: newId("w"), from: { c: from.c, p: from.p }, to: { c: to.c, p: to.p } }] }));
    return true;
  };

  const portAt = (x: number, y: number, wantOut: boolean) => {
    let best: { c: string; p: number; out: boolean; d: number } | null = null;
    for (const k of circ.comps) {
      const n = wantOut ? outCount(k) : inCount(k);
      for (let i = 0; i < n; i++) {
        const pp = wantOut ? outPort(k, i) : inPort(k, i);
        const d = Math.hypot(pp.x - x, pp.y - y);
        if (d < 16 && (!best || d < best.d)) best = { c: k.id, p: i, out: wantOut, d };
      }
    }
    return best;
  };

  const usedLabels = (type: GType) => new Set(circ.comps.filter((k) => k.type === type).map((k) => k.label));
  const nextLabel = (type: GType) => {
    const used = usedLabels(type);
    const pool = type === "INPUT" ? "ABCDEFGHJKLMNPQRSTUV".split("") : type === "OUTPUT" ? ["Y", "Z", "W", "V", "U"] : type === "CLOCK" ? ["CLK"] : [];
    for (const l of pool) if (!used.has(l)) return l;
    if (!pool.length) return undefined;
    for (let i = 1; ; i++) if (!used.has(pool[0] + i)) return pool[0] + i;
  };
  const addComp = (type: GType, at?: { x: number; y: number }) => {
    const k = circ.comps.length;
    const x = at ? at.x : vb.x + vb.w / 2 - 36 + ((k * 24) % 120) - 60;
    const y = at ? at.y : vb.y + vb.h / 2 - 24 + ((k * 24) % 96) - 48;
    const comp: Comp = { id: newId(), type, x: snap(x), y: snap(y), label: nextLabel(type), ...(MULTI.includes(type) ? { n: 2 } : {}) };
    setCirc((cc) => ({ ...cc, comps: [...cc.comps, comp] }));
    setSel({ kind: "comp", id: comp.id });
  };
  const removeSel = () => {
    if (!sel) return;
    if (sel.kind === "comp") setCirc((cc) => ({ comps: cc.comps.filter((k) => k.id !== sel.id), wires: cc.wires.filter((w) => w.from.c !== sel.id && w.to.c !== sel.id) }));
    else setCirc((cc) => ({ ...cc, wires: cc.wires.filter((w) => w.id !== sel.id) }));
    setSel(null);
  };
  const updateComp = (id: string, patch: Partial<Comp>) => setCirc((cc) => ({ ...cc, comps: cc.comps.map((k) => (k.id === id ? { ...k, ...patch } : k)) }));

  // ---------- pointer handling ----------
  const capture = (e: RPointerEvent) => {
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onCompDown = (e: RPointerEvent, k: Comp) => {
    e.stopPropagation();
    capture(e);
    const p = toSvg(e.clientX, e.clientY);
    drag.current = { kind: "comp", id: k.id, ox: p.x - k.x, oy: p.y - k.y, sx: p.x, sy: p.y, moved: false };
    setSel({ kind: "comp", id: k.id });
  };
  const onPortDown = (e: RPointerEvent, c: string, p: number, out: boolean) => {
    e.stopPropagation();
    if (pending && pending.out !== out) {
      connect(pending, { c, p, out });
      setPending(null);
      return;
    }
    capture(e);
    const q = toSvg(e.clientX, e.clientY);
    drag.current = { kind: "wire", from: { c, p, out }, sx: q.x, sy: q.y, moved: false };
    const k = byId.get(c)!;
    const pp = out ? outPort(k, p) : inPort(k, p);
    setTemp({ x1: pp.x, y1: pp.y, x2: q.x, y2: q.y });
  };
  const onBgDown = (e: RPointerEvent) => {
    capture(e);
    drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, vb0: vb, moved: false };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      const svg = svgRef.current!;
      const scale = d.vb0.w / Math.max(1, svg.clientWidth);
      const dx = (e.clientX - d.cx) * scale, dy = (e.clientY - d.cy) * scale;
      if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > 3) d.moved = true;
      if (d.moved) setVb({ ...d.vb0, x: d.vb0.x - dx, y: d.vb0.y - dy });
      return;
    }
    const p = toSvg(e.clientX, e.clientY);
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true;
    if (d.kind === "comp" && d.moved) updateComp(d.id, { x: snap(p.x - d.ox), y: snap(p.y - d.oy) });
    if (d.kind === "wire") setTemp((tt) => (tt ? { ...tt, x2: p.x, y2: p.y } : tt));
  };
  const onUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "pan" && !d.moved) {
      setSel(null);
      setPending(null);
    }
    if (d.kind === "comp" && !d.moved) {
      const k = byId.get(d.id);
      if (k?.type === "INPUT") updateComp(k.id, { on: !k.on });
    }
    if (d.kind === "wire") {
      setTemp(null);
      const p = toSvg(e.clientX, e.clientY);
      const target = portAt(p.x, p.y, !d.from.out);
      if (target && d.moved) connect(d.from, target);
      else if (!d.moved) setPending(pending && pending.c === d.from.c && pending.p === d.from.p && pending.out === d.from.out ? null : d.from);
    }
  };

  const zoom = (f: number) => setVb((v) => ({ x: v.x + (v.w - v.w * f) / 2, y: v.y + (v.h - v.h * f) / 2, w: v.w * f, h: v.h * f }));
  const fit = () => {
    if (!circ.comps.length) return;
    const xs = circ.comps.flatMap((k) => [k.x, k.x + size(k).w]), ys = circ.comps.flatMap((k) => [k.y - 20, k.y + size(k).h + 20]);
    const x0 = Math.min(...xs) - 40, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 30;
    const r = vb.h / vb.w;
    let w = x1 - x0, h = y1 - y0;
    if (h / w > r) w = h / r;
    else h = w * r;
    setVb({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h });
  };

  const loadCircuit = (cc: Circuit) => {
    setCirc(structuredClone(cc));
    setSim(emptySim());
    simRef.current = emptySim();
    setSel(null);
    setPending(null);
    setTimeout(fit, 0);
  };
  const save = () => {
    const nm = name.trim() || fmt(t.untitled, { n: Object.keys(saved).length + 1 });
    const next = { ...saved, [nm]: circ };
    setSaved(next);
    lsSet(LS_SAVED, next);
    setName(nm);
    setMsg(fmt(t.savedMsg, { name: nm }));
  };
  const del = (nm: string) => {
    const next = { ...saved };
    delete next[nm];
    setSaved(next);
    lsSet(LS_SAVED, next);
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!valid(data)) throw new Error("bad");
      loadCircuit(data);
      setMsg(null);
    } catch {
      setMsg(t.errImport);
    }
  };

  // ---------- truth table ----------
  const topo = JSON.stringify([circ.comps.map((k) => [k.id, k.type, k.n, k.label]), circ.wires.map((w) => [w.from, w.to])]);
  const tt = useMemo(() => {
    const seq = isSequential(circ);
    const table = truthTable(circ, 10);
    return { seq, table };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topo]);
  const selComp = sel?.kind === "comp" ? byId.get(sel.id) : undefined;

  const ttText = tt.table ? [[...tt.table.ins.map((k, i) => labelOf(k, i)), ...tt.table.outs.map((k, i) => labelOf(k, i))].join("\t"), ...tt.table.rows.map((r) => [...r.inputs, ...r.outputs].join("\t"))].join("\n") : "";

  const wirePath = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.max(30, Math.abs(x2 - x1) / 2);
    return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  };

  return (
    <div className="space-y-4">
      <Controls className="gap-3">
        <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label={t.palette}>
          {PALETTE.map((p) => (
            <button
              key={p.type}
              type="button"
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/x-gate", p.type)}
              onClick={() => addComp(p.type)}
              className="h-9 rounded-lg border border-border bg-surface-card px-2.5 text-xs font-semibold text-text-primary transition-colors hover:border-border-hover hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
              title={t.addHint}
            >
              {p.key ? t[p.key] : p.label}
            </button>
          ))}
        </div>
      </Controls>

      <Panel className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={running ? "secondary" : "primary"} onClick={() => setRunning((r) => !r)}>
            {running ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {running ? t.pause : t.run}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setClock((k) => 1 - k)} disabled={running}>
            <SkipForward size={14} aria-hidden="true" />
            {t.step}
          </Button>
          <Segmented label={t.speed} value={hz} options={["0.5", "1", "2", "5"].map((v) => ({ value: v, label: `${v} Hz` }))} onChange={setHz} />
          <span className="text-xs text-text-secondary" dir="ltr">CLK = {clock}</span>
          <div className="ms-auto flex items-center gap-1">
            <IconButton label={t.zoomIn} size="sm" onClick={() => zoom(0.8)}><ZoomIn size={15} /></IconButton>
            <IconButton label={t.zoomOut} size="sm" onClick={() => zoom(1.25)}><ZoomOut size={15} /></IconButton>
            <IconButton label={t.fit} size="sm" onClick={fit}><Maximize size={15} /></IconButton>
            <IconButton label={t.deleteSel} size="sm" variant="danger" disabled={!sel} onClick={removeSel}><Trash2 size={15} /></IconButton>
          </div>
        </div>
        {!stable && <p className="text-sm text-semantic-warning">{t.oscillating}</p>}
        <div
          ref={boxRef}
          className="relative h-[60vh] min-h-[340px] overflow-hidden rounded-xl border border-border bg-surface-section outline-none focus-visible:shadow-focus"
          tabIndex={0}
          aria-label={t.canvas}
          onKeyDown={(e) => {
            if ((e.key === "Delete" || e.key === "Backspace") && sel && !(e.target instanceof HTMLInputElement)) {
              e.preventDefault();
              removeSel();
            }
            if (e.key === "Escape") {
              setPending(null);
              setSel(null);
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const type = e.dataTransfer.getData("text/x-gate") as GType;
            if (!type) return;
            e.preventDefault();
            const p = toSvg(e.clientX, e.clientY);
            addComp(type, { x: p.x - 30, y: p.y - 20 });
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            className="block h-full w-full touch-none select-none"
            onPointerDown={onBgDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            role="application"
            aria-label={t.canvas}
          >
            <defs>
              <pattern id="lg-grid" width={20} height={20} patternUnits="userSpaceOnUse">
                <circle cx={1} cy={1} r={1} fill="var(--color-border)" />
              </pattern>
            </defs>
            <rect x={vb.x - 4000} y={vb.y - 4000} width={vb.w + 8000} height={vb.h + 8000} fill="url(#lg-grid)" />
            {circ.wires.map((w) => {
              const a = byId.get(w.from.c), b = byId.get(w.to.c);
              if (!a || !b) return null;
              const p1 = outPort(a, w.from.p), p2 = inPort(b, w.to.p);
              const d = wirePath(p1.x, p1.y, p2.x, p2.y);
              const on = val(w.from) === 1;
              const isSel = sel?.kind === "wire" && sel.id === w.id;
              return (
                <g key={w.id}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} className="cursor-pointer" onPointerDown={(e) => { e.stopPropagation(); setSel({ kind: "wire", id: w.id }); }} />
                  <path d={d} fill="none" stroke={isSel ? "var(--color-semantic-warning)" : on ? HIGH : LOW} strokeWidth={isSel ? 3.5 : on ? 2.8 : 2} pointerEvents="none" />
                </g>
              );
            })}
            {temp && <path d={wirePath(temp.x1, temp.y1, temp.x2, temp.y2)} fill="none" stroke={HIGH} strokeWidth={2} strokeDasharray="5 4" pointerEvents="none" />}
            {circ.comps.map((k) => {
              const { w, h } = size(k);
              const isSel = sel?.kind === "comp" && sel.id === k.id;
              const outs = sim.vals[k.id] ?? [];
              const led = k.type === "OUTPUT" ? outputValue(circ, sim, k) : 0;
              return (
                <g key={k.id} transform={`translate(${k.x},${k.y})`}>
                  <g onPointerDown={(e) => onCompDown(e, k)} className={k.type === "INPUT" ? "cursor-pointer" : "cursor-move"}>
                    <rect x={0} y={0} width={w} height={h} fill="transparent" />
                    {k.type === "OUTPUT" ? (
                      <>
                        <line x1={0} y1={h / 2} x2={6} y2={h / 2} stroke={INK} strokeWidth={1.4} />
                        <circle cx={w / 2 + 2} cy={h / 2} r={15} fill={led ? "#22c55e" : CARD} stroke={isSel ? HIGH : INK} strokeWidth={isSel ? 2.5 : 1.6} />
                        {led ? <circle cx={w / 2 + 2} cy={h / 2} r={20} fill="#22c55e" opacity={0.25} /> : null}
                        <text x={w / 2 + 2} y={h / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={led ? "#fff" : LOW}>{led}</text>
                        <text x={w / 2 + 2} y={h + 14} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">{k.label}</text>
                      </>
                    ) : (
                      <Body c={k} sel={isSel} outs={outs} />
                    )}
                  </g>
                  {Array.from({ length: inCount(k) }, (_, i) => {
                    const pp = inPort(k, i);
                    const isPend = pending && !pending.out && pending.c === k.id && pending.p === i;
                    const v = circ.wires.find((ww) => ww.to.c === k.id && ww.to.p === i);
                    return (
                      <g key={"i" + i} onPointerDown={(e) => onPortDown(e, k.id, i, false)} className="cursor-crosshair">
                        <circle cx={pp.x - k.x} cy={pp.y - k.y} r={12} fill="transparent" />
                        <circle cx={pp.x - k.x} cy={pp.y - k.y} r={isPend ? 6 : 4} fill={v && val(v.from) ? HIGH : CARD} stroke={isPend ? "var(--color-semantic-warning)" : INK} strokeWidth={isPend ? 2.5 : 1.3} />
                      </g>
                    );
                  })}
                  {Array.from({ length: outCount(k) }, (_, i) => {
                    const pp = outPort(k, i);
                    const isPend = pending && pending.out && pending.c === k.id && pending.p === i;
                    return (
                      <g key={"o" + i} onPointerDown={(e) => onPortDown(e, k.id, i, true)} className="cursor-crosshair">
                        <circle cx={pp.x - k.x} cy={pp.y - k.y} r={12} fill="transparent" />
                        <circle cx={pp.x - k.x} cy={pp.y - k.y} r={isPend ? 6 : 4} fill={outs[i] ? HIGH : CARD} stroke={isPend ? "var(--color-semantic-warning)" : INK} strokeWidth={isPend ? 2.5 : 1.3} />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
          {pending && <div className="pointer-events-none absolute start-2 top-2 rounded-lg bg-surface-card px-2 py-1 text-xs text-text-secondary shadow-xs">{t.pendingHint}</div>}
        </div>
        <p className="text-xs text-text-tertiary">{t.help}</p>
        {selComp && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-3">
            <span className="text-sm font-medium text-text-primary">{fmt(t.selected, { type: selComp.type })}</span>
            {(selComp.type === "INPUT" || selComp.type === "OUTPUT" || selComp.type === "CLOCK") && (
              <div className="w-32">
                <Input value={selComp.label ?? ""} dir="ltr" aria-label={t.label} placeholder={t.label} onChange={(e) => updateComp(selComp.id, { label: e.target.value.slice(0, 8) })} />
              </div>
            )}
            {MULTI.includes(selComp.type) && <Segmented label={t.inputs} showLabel value={String(inCount(selComp))} options={["2", "3", "4", "6", "8"].map((v) => ({ value: v, label: v }))} onChange={(v) => { updateComp(selComp.id, { n: +v }); setCirc((cc) => ({ ...cc, wires: cc.wires.filter((w) => !(w.to.c === selComp.id && w.to.p >= +v)) })); }} />}
            <Button size="sm" variant="danger" onClick={removeSel}><Trash2 size={14} aria-hidden="true" />{common.remove}</Button>
          </div>
        )}
      </Panel>

      <Panel className="space-y-3">
        <H>{t.files}</H>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48"><Input value={name} aria-label={t.name} placeholder={t.name} onChange={(e) => setName(e.target.value)} dir="auto" /></div>
          <Button size="sm" onClick={save}>{t.save}</Button>
          {Object.keys(saved).length > 0 && (
            <Select size="sm" aria-label={t.load} value="" placeholder={t.load} onChange={(v) => { loadCircuit(saved[v]); setName(v); }} options={Object.keys(saved).map((k) => ({ value: k, label: k }))} containerClassName="w-48" />
          )}
          {name && saved[name] && <IconButton label={fmt(t.deleteSaved, { name })} size="sm" variant="danger" onClick={() => del(name)}><Trash2 size={15} /></IconButton>}
          <Select size="sm" aria-label={t.examples} value="" placeholder={t.examples} onChange={(v) => loadCircuit(EXAMPLES[v])} options={Object.keys(EXAMPLES).map((k) => ({ value: k, label: t["ex_" + k] }))} containerClassName="w-48" />
          <Button size="sm" variant="secondary" onClick={() => download(JSON.stringify(circ, null, 2), `${(name || "circuit").replace(/[^\w-]+/g, "-")}.json`, "application/json")}>
            <Download size={14} aria-hidden="true" />JSON
          </Button>
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} aria-hidden="true" />{t.import}
          </Button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-hidden="true" tabIndex={-1} onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }} />
          <Button size="sm" variant="ghost" onClick={() => { setCirc({ comps: [], wires: [] }); setSel(null); }}>{common.clear}</Button>
          <div className="ms-auto"><ExportButtons target={svgRef} name={name || "circuit"} /></div>
        </div>
        {msg && <p className="text-sm text-text-secondary" aria-live="polite">{msg}</p>}
        <p className="text-xs text-text-tertiary">{t.storageNote}</p>
      </Panel>

      <Panel>
        <H end={ttText ? <CopyButton text={ttText} c={common} /> : undefined}>{t.truthTable}</H>
        {!tt.table ? (
          <ErrorText msg={t.tooManyInputs} />
        ) : tt.table.ins.length === 0 || tt.table.outs.length === 0 ? (
          <p className="text-sm text-text-tertiary">{t.needIo}</p>
        ) : (
          <>
            {tt.seq && <p className="mb-3 text-sm text-semantic-warning">{t.sequentialNote}</p>}
            <DataTable
              className="max-h-96"
              head={[...tt.table.ins.map((k, i) => labelOf(k, i)), ...tt.table.outs.map((k, i) => <b key={k.id}>{labelOf(k, i)}</b>)]}
              rows={tt.table.rows.slice(0, 256).map((r) => [...r.inputs, ...r.outputs.map((v, i) => <b key={i}>{v}</b>)])}
            />
            {!tt.seq && tt.table.ins.length <= 8 && (
              <div className="mt-3 space-y-1">
                {tt.table.outs.map((o, oi) => {
                  const vars = tt.table!.ins.map((k, i) => labelOf(k, i).replace(/[^A-Za-z0-9_]/g, "") || "X" + i);
                  const ones = tt.table!.rows.flatMap((r, ri) => (r.outputs[oi] ? [ri] : []));
                  const m = minimize(vars.length, ones, []);
                  return (
                    <div key={o.id}>
                      <Mono>{labelOf(o, oi)} = {sopStr(m.sop.solutions[0].map((i) => m.sop.primes[i]), vars, "prime")}</Mono>
                    </div>
                  );
                })}
                <p className="text-xs text-text-tertiary">{t.sopNote}</p>
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
