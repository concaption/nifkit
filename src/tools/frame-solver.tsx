"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-civil-industrial/ui";
import { type Member, type MemberLoad, type Node, type SupportKind, solveFrame } from "./_eng-civil-industrial/frame";

// Display units: kN, m, E in GPa, A in cm², I in cm⁴. Gravity member loads are entered downward positive.
type NRow = { id: number; x: number; y: number; support: SupportKind };
type MRow = { id: number; i: number; j: number; E: number; A: number; I: number; hi: boolean; hj: boolean };
type NLRow = { id: number; node: number; Fx: number; Fy: number; M: number };
type MLRow = { id: number; member: number; kind: "udl" | "point"; dir: "gy" | "local"; w: number; a: number };
type Model = { nodes: NRow[]; members: MRow[]; nl: NLRow[]; ml: MLRow[] };

let uid = 1000;
const nd = (x: number, y: number, support: SupportKind = "free"): NRow => ({ id: uid++, x, y, support });
const mb = (i: number, j: number, A = 53.8, I = 8356, E = 200): MRow => ({ id: uid++, i, j, E, A, I, hi: false, hj: false });
const nlo = (node: number, Fx: number, Fy: number, M = 0): NLRow => ({ id: uid++, node, Fx, Fy, M });
const mlo = (member: number, kind: "udl" | "point", w: number, a = 0, dir: "gy" | "local" = "gy"): MLRow => ({ id: uid++, member, kind, dir, w, a });

const PRESETS: Record<string, () => Model> = {
  portal: () => ({
    nodes: [nd(0, 0, "fixed"), nd(0, 4), nd(6, 4), nd(6, 0, "fixed")],
    members: [mb(0, 1), mb(1, 2, 72.7, 11770), mb(3, 2)],
    nl: [nlo(1, 20, 0)],
    ml: [mlo(1, "udl", 15)],
  }),
  pinnedPortal: () => ({
    nodes: [nd(0, 0, "pin"), nd(0, 5), nd(8, 5), nd(8, 0, "pin")],
    members: [mb(0, 1), mb(1, 2, 72.7, 11770), mb(3, 2)],
    nl: [nlo(1, 10, 0)],
    ml: [mlo(1, "udl", 12)],
  }),
  gable: () => ({
    nodes: [nd(0, 0, "fixed"), nd(0, 5), nd(6, 7), nd(12, 5), nd(12, 0, "fixed")],
    members: [mb(0, 1), mb(1, 2), mb(2, 3), mb(4, 3)],
    nl: [nlo(1, 8, 0)],
    ml: [mlo(1, "udl", 6), mlo(2, "udl", 6)],
  }),
  twoBay: () => ({
    nodes: [nd(0, 0, "fixed"), nd(0, 4), nd(5, 4), nd(5, 0, "fixed"), nd(10, 4), nd(10, 0, "fixed")],
    members: [mb(0, 1), mb(1, 2, 72.7, 11770), mb(3, 2), mb(2, 4, 72.7, 11770), mb(5, 4)],
    nl: [nlo(1, 15, 0)],
    ml: [mlo(1, "udl", 20), mlo(3, "udl", 20)],
  }),
  threeHinged: () => ({
    nodes: [nd(0, 0, "pin"), nd(0, 4), nd(4, 4), nd(8, 4), nd(8, 0, "pin")],
    members: [mb(0, 1), { ...mb(1, 2), hj: true }, mb(2, 3), mb(4, 3)],
    nl: [],
    ml: [mlo(1, "udl", 10), mlo(2, "udl", 10)],
  }),
  continuous: () => ({
    nodes: [nd(0, 0, "pin"), nd(6, 0, "rollerX"), nd(12, 0, "rollerX")],
    members: [mb(0, 1), mb(1, 2)],
    nl: [],
    ml: [mlo(0, "udl", 10), mlo(1, "point", 40, 3)],
  }),
};

type View = "model" | "deformed" | "N" | "V" | "M";
const W = 640, H = 420;

export default function FrameSolver({ t }: ToolProps) {
  const [preset, setPreset] = useState("portal");
  const [m, setM] = useState<Model>(PRESETS.portal);
  const [view, setView] = useState<View>("M");
  const upd = <K extends keyof Model>(k: K, id: number, p: Partial<Model[K][number]>) =>
    setM((o) => ({ ...o, [k]: (o[k] as { id: number }[]).map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const del = (k: keyof Model, id: number) => setM((o) => ({ ...o, [k]: (o[k] as { id: number }[]).filter((r) => r.id !== id) }));

  const res = useMemo(() => {
    const nodes: Node[] = m.nodes.map((n) => ({ x: n.x, y: n.y, support: n.support }));
    const members: Member[] = m.members.map((r, k) => ({
      i: r.i,
      j: r.j,
      E: r.E * 1e6,
      A: r.A * 1e-4,
      I: r.I * 1e-8,
      hingeI: r.hi,
      hingeJ: r.hj,
      loads: m.ml
        .filter((l) => l.member === k)
        .map((l): MemberLoad => {
          const v = l.dir === "gy" ? -l.w : l.w;
          return l.kind === "udl" ? { kind: "udl", dir: l.dir, w: v } : { kind: "point", dir: l.dir, P: v, a: l.a };
        }),
    }));
    return solveFrame(nodes, members, m.nl.map((l) => ({ node: l.node, Fx: l.Fx, Fy: l.Fy, M: l.M })));
  }, [m]);
  const ok = res.ok ? res : null;
  const err = !res.ok ? (res.error === "unstable" ? t.errUnstable : res.error === "badMember" ? t.errMember : t.errEmpty) : null;

  // ---------- drawing ----------
  const xs = m.nodes.map((n) => n.x), ys = m.nodes.map((n) => n.y);
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const size = Math.max(maxX - minX, maxY - minY, 1e-9);
  const sc = Math.min((W - 160) / Math.max(maxX - minX, size * 0.3), (H - 140) / Math.max(maxY - minY, size * 0.3));
  const ox = (W - (maxX - minX) * sc) / 2, oy = H - (H - (maxY - minY) * sc) / 2;
  const P = (x: number, y: number): [number, number] => [ox + (x - minX) * sc, oy - (y - minY) * sc];

  const diagram = (() => {
    const els: React.ReactNode[] = [];
    // structure
    m.members.forEach((r, k) => {
      const a = m.nodes[r.i], b = m.nodes[r.j];
      if (!a || !b) return;
      const [x1, y1] = P(a.x, a.y), [x2, y2] = P(b.x, b.y);
      els.push(<line key={"m" + r.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-text-primary)" strokeWidth={view === "model" ? 3 : 2} opacity={view === "model" ? 1 : 0.55} />);
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      for (const [h, node, dirS] of [[r.hi, a, 1], [r.hj, b, -1]] as const) {
        if (!h) continue;
        const [hx, hy] = P(node.x + dirS * ux * Math.min(0.06 * size, L / 4), node.y + dirS * uy * Math.min(0.06 * size, L / 4));
        els.push(<circle key={"h" + r.id + dirS} cx={hx} cy={hy} r={4.5} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.5} />);
      }
      if (view === "model") {
        els.push(
          <text key={"ml" + r.id} x={(x1 + x2) / 2 + 6} y={(y1 + y2) / 2 - 6} fontSize="11" fill="var(--color-brand-primary)">
            M{k + 1}
          </text>,
        );
      }
    });
    // result diagrams
    if (ok && view !== "model") {
      let maxAbs = 0;
      const samples = ok.members.map((mr) => Array.from({ length: 41 }, (_, k) => mr.station((mr.L * k) / 40)));
      if (view === "deformed") {
        for (const sm of samples) for (const s of sm) maxAbs = Math.max(maxAbs, Math.hypot(s.u, s.v));
      } else for (const sm of samples) for (const s of sm) maxAbs = Math.max(maxAbs, Math.abs(s[view]));
      const amp = maxAbs > 0 ? (0.12 * size) / maxAbs : 0;
      ok.members.forEach((mr, k) => {
        const r = m.members[k];
        const a = m.nodes[r.i];
        const c = mr.c, s = mr.s;
        const pts: string[] = [];
        const base: string[] = [];
        let peak = { v: 0, x: 0 };
        samples[k].forEach((st, idx) => {
          const xi = (mr.L * idx) / 40;
          const wx = a.x + c * xi, wy = a.y + s * xi;
          if (view === "deformed") {
            const dx = st.u * c - st.v * s, dy = st.u * s + st.v * c;
            pts.push(P(wx + dx * amp, wy + dy * amp).join(","));
            return;
          }
          const val = st[view];
          if (Math.abs(val) > Math.abs(peak.v)) peak = { v: val, x: xi };
          const off = (view === "M" ? -val : val) * amp; // moment drawn on the tension side
          pts.push(P(wx - s * off, wy + c * off).join(","));
          base.push(P(wx, wy).join(","));
        });
        if (view === "deformed") {
          els.push(<polyline key={"d" + k} points={pts.join(" ")} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2.2} strokeDasharray="0" />);
          return;
        }
        const color = view === "N" ? "#22c55e" : view === "V" ? "#0ea5e9" : "var(--color-brand-primary)";
        els.push(<polygon key={"p" + k} points={[...pts, ...base.reverse()].join(" ")} fill={color} opacity={0.2} stroke="none" />);
        els.push(<polyline key={"l" + k} points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.6} />);
        const label = (xi: number, val: number, key: string) => {
          const off = (view === "M" ? -val : val) * amp;
          const [lx, ly] = P(a.x + c * xi - s * off, a.y + s * xi + c * off);
          return (
            <text key={key} x={lx + 3} y={ly - 3} fontSize="10" fill="var(--color-text-primary)">
              {fmtEng(val, 3)}
            </text>
          );
        };
        const v0 = samples[k][0][view], v1 = samples[k][40][view];
        if (Math.abs(v0) > maxAbs * 0.02) els.push(label(0, v0, "a" + k));
        if (Math.abs(v1) > maxAbs * 0.02) els.push(label(mr.L, v1, "b" + k));
        if (peak.x > mr.L * 0.05 && peak.x < mr.L * 0.95 && Math.abs(peak.v) > Math.max(Math.abs(v0), Math.abs(v1)) * 1.02) els.push(label(peak.x, peak.v, "c" + k));
      });
    }
    // supports
    m.nodes.forEach((n, k) => {
      const [x, y] = P(n.x, n.y);
      els.push(<circle key={"n" + n.id} cx={x} cy={y} r={3} fill="var(--color-text-primary)" />);
      if (view === "model")
        els.push(
          <text key={"nt" + n.id} x={x - 6} y={y - 7} textAnchor="end" fontSize="10" fill="var(--color-text-tertiary)">
            N{k + 1}
          </text>,
        );
      if (n.support === "fixed") els.push(<rect key={"s" + n.id} x={x - 12} y={y} width={24} height={6} fill="var(--color-text-tertiary)" />);
      else if (n.support === "pin" || n.support === "rollerX")
        els.push(
          <g key={"s" + n.id}>
            <path d={`M${x},${y} L${x - 9},${y + 14} L${x + 9},${y + 14} Z`} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.3} />
            {n.support === "rollerX" && <line x1={x - 12} x2={x + 12} y1={y + 19} y2={y + 19} stroke="var(--color-text-primary)" strokeWidth={1.3} />}
          </g>,
        );
      else if (n.support === "rollerY")
        els.push(
          <g key={"s" + n.id}>
            <path d={`M${x},${y} L${x - 14},${y - 9} L${x - 14},${y + 9} Z`} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.3} />
            <line x1={x - 19} x2={x - 19} y1={y - 12} y2={y + 12} stroke="var(--color-text-primary)" strokeWidth={1.3} />
          </g>,
        );
    });
    // loads in model view
    if (view === "model") {
      m.nl.forEach((l) => {
        const n = m.nodes[l.node];
        if (!n) return;
        const [x, y] = P(n.x, n.y);
        const F = Math.hypot(l.Fx, l.Fy);
        if (F > 0) {
          const dx = (l.Fx / F) * 40, dy = (-l.Fy / F) * 40;
          els.push(<line key={"f" + l.id} x1={x - dx} y1={y - dy} x2={x - dx * 0.15} y2={y - dy * 0.15} stroke="#ef4444" strokeWidth={2} markerEnd="url(#fr-ar)" />);
          els.push(
            <text key={"ft" + l.id} x={x - dx - 4} y={y - dy - 4} textAnchor="end" fontSize="10" fill="#ef4444">
              {fmtEng(F)} kN
            </text>,
          );
        }
        if (l.M)
          els.push(
            <text key={"fm" + l.id} x={x + 6} y={y + 14} fontSize="10" fill="#ef4444">
              {l.M > 0 ? "↺" : "↻"} {fmtEng(Math.abs(l.M))} kN·m
            </text>,
          );
      });
      m.ml.forEach((l) => {
        const r = m.members[l.member];
        if (!r) return;
        const a = m.nodes[r.i], b = m.nodes[r.j];
        if (!a || !b) return;
        const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const c = (b.x - a.x) / L, s = (b.y - a.y) / L;
        // arrow direction in world: gravity down, or local y
        const [dxw, dyw] = l.dir === "gy" ? [0, l.w >= 0 ? -1 : 1] : [-s * Math.sign(l.w || 1), c * Math.sign(l.w || 1)];
        const len = 0.07 * size;
        const pos = l.kind === "udl" ? Array.from({ length: 7 }, (_, k) => (L * k) / 6) : [Math.min(Math.max(l.a, 0), L)];
        pos.forEach((xi, k) => {
          const tx = a.x + c * xi, ty = a.y + s * xi;
          const [x1, y1] = P(tx - dxw * len, ty - dyw * len), [x2, y2] = P(tx - dxw * len * 0.12, ty - dyw * len * 0.12);
          els.push(<line key={"w" + l.id + "-" + k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0ea5e9" strokeWidth={l.kind === "udl" ? 1.2 : 2} markerEnd="url(#fr-ar2)" />);
        });
        if (l.kind === "udl") {
          const [x1, y1] = P(a.x - dxw * len, a.y - dyw * len), [x2, y2] = P(b.x - dxw * len, b.y - dyw * len);
          els.push(<line key={"wl" + l.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0ea5e9" strokeWidth={1.2} />);
        }
        const mid = l.kind === "udl" ? L / 2 : Math.min(Math.max(l.a, 0), L);
        const [tx, ty] = P(a.x + c * mid - dxw * len * 1.25, a.y + s * mid - dyw * len * 1.25);
        els.push(
          <text key={"wt" + l.id} x={tx} y={ty} textAnchor="middle" fontSize="10" fill="#0ea5e9">
            {fmtEng(Math.abs(l.w))} {l.kind === "udl" ? "kN/m" : "kN"}
          </text>,
        );
      });
    }
    return (
      <Diagram width={W} height={H} exportName={`frame-${view}`} ariaLabel={t.diagram}>
        <defs>
          <marker id="fr-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#ef4444" />
          </marker>
          <marker id="fr-ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#0ea5e9" />
          </marker>
        </defs>
        {els}
      </Diagram>
    );
  })();

  // ---------- working ----------
  const steps = useMemo(() => {
    if (!ok) return [] as string[];
    const L: string[] = [];
    const n = (v: number) => fmtEng(v, 4);
    L.push("# " + t.stepDof);
    L.push(fmt(t.dofText, { nodes: m.nodes.length, dof: ok.ndof, free: ok.free.length }));
    const m1 = ok.members[0];
    if (m1) {
      L.push("# " + fmt(t.stepLocal, { m: 1 }));
      L.push(`L = ${n(m1.L)} m,  c = cos θ = ${n(m1.c)},  s = sin θ = ${n(m1.s)}`);
      L.push(`EA/L = ${n(m1.kLocal[0][0])},  12EI/L³ = ${n(m1.kLocal[1][1])},  6EI/L² = ${n(m1.kLocal[1][2])},  4EI/L = ${n(m1.kLocal[2][2])}`);
      for (const row of m1.kLocal) L.push("[ " + row.map((v) => n(v).padStart(11)).join(" ") + " ]");
      L.push(`k_global = Tᵀ k T,   T = [[c, s, 0], [-s, c, 0], [0, 0, 1]] ${t.perNode}`);
      L.push(`${t.fef}: [${m1.fixedEnd.map((v) => n(v)).join(", ")}]`);
    }
    L.push("# " + t.stepSolve);
    L.push(`K_ff · d_f = F_f - F_fef  ->  ${t.solved}`);
    m.nodes.forEach((_, k) => L.push(`N${k + 1}: u = ${n(ok.d[k * 3] * 1000)} mm,  v = ${n(ok.d[k * 3 + 1] * 1000)} mm,  θ = ${n(ok.d[k * 3 + 2])} rad`));
    L.push("# " + t.stepForces);
    L.push(`f = k T d + f_fef  (${t.localEnd})`);
    ok.members.forEach((mr, k) => L.push(`M${k + 1}: [${mr.endForces.map((v) => n(v)).join(", ")}]`));
    return L;
  }, [ok, m, t]);

  const supportOpts = (["free", "pin", "fixed", "rollerX", "rollerY"] as SupportKind[]).map((k) => ({ value: k, label: t["sup_" + k] }));
  const nodeOpts = m.nodes.map((_, k) => ({ value: String(k), label: `N${k + 1}` }));
  const memberOpts = m.members.map((_, k) => ({ value: String(k), label: `M${k + 1}` }));
  const viewOpts = [
    { value: "model" as View, label: t.viewModel },
    { value: "deformed" as View, label: t.viewDeformed },
    { value: "N" as View, label: "N" },
    { value: "V" as View, label: "V" },
    { value: "M" as View, label: "M" },
  ];
  const removeNode = (id: number) => {
    const idx = m.nodes.findIndex((n) => n.id === id);
    setM((o) => {
      const keep = o.members.map((r, k) => ({ r, k })).filter(({ r }) => r.i !== idx && r.j !== idx);
      const remap = new Map(keep.map(({ k }, nk) => [k, nk]));
      const fix = (v: number) => (v > idx ? v - 1 : v);
      return {
        nodes: o.nodes.filter((n) => n.id !== id),
        members: keep.map(({ r }) => ({ ...r, i: fix(r.i), j: fix(r.j) })),
        nl: o.nl.filter((l) => l.node !== idx).map((l) => ({ ...l, node: fix(l.node) })),
        ml: o.ml.filter((l) => remap.has(l.member)).map((l) => ({ ...l, member: remap.get(l.member)! })),
      };
    });
  };
  const removeMember = (id: number) => {
    const idx = m.members.findIndex((r) => r.id === id);
    setM((o) => ({ ...o, members: o.members.filter((r) => r.id !== id), ml: o.ml.filter((l) => l.member !== idx).map((l) => ({ ...l, member: l.member > idx ? l.member - 1 : l.member })) }));
  };

  const maxM = ok ? Math.max(...ok.members.map((mr) => Math.max(...Array.from({ length: 41 }, (_, k) => Math.abs(mr.station((mr.L * k) / 40).M))))) : 0;
  const maxD = ok ? Math.max(...m.nodes.map((_, k) => Math.hypot(ok.d[k * 3], ok.d[k * 3 + 1]))) : 0;
  const head = (s: string) => <h3 className="text-sm font-semibold text-text-primary">{s}</h3>;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select
            label={t.preset}
            value={preset}
            onChange={(p) => {
              setPreset(p);
              setM(PRESETS[p]());
            }}
            options={Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] }))}
          />
        </div>
        <Segmented value={view} onChange={setView} options={viewOpts} label={t.show} showLabel />
      </Controls>

      <Panel className="space-y-2">
        {diagram}
        <p className="text-xs text-text-tertiary">{t.signs}</p>
      </Panel>
      <ErrorText msg={err} />

      {ok && (
        <Stats>
          <Stat live label={t.maxMoment} value={`${fmtEng(maxM)} kN·m`} />
          <Stat label={t.maxDisp} value={`${fmtEng(maxD * 1000)} mm`} />
          <Stat label={t.sumRx} value={`${fmtEng(ok.reactions.reduce((s, r) => s + r.Rx, 0))} kN`} />
          <Stat label={t.sumRy} value={`${fmtEng(ok.reactions.reduce((s, r) => s + r.Ry, 0))} kN`} />
        </Stats>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {head(t.nodes)}
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, nodes: [...o.nodes, nd((o.nodes.at(-1)?.x ?? 0) + 3, o.nodes.at(-1)?.y ?? 0)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addNode}
            </Button>
          </div>
          {m.nodes.map((n, k) => (
            <div key={n.id} className="flex flex-wrap items-end gap-2">
              <span className="w-8 pb-2 text-xs font-medium text-text-secondary">N{k + 1}</span>
              <NumIn compact className="w-24" label="x (m)" value={n.x} onChange={(v) => upd("nodes", n.id, { x: v })} />
              <NumIn compact className="w-24" label="y (m)" value={n.y} onChange={(v) => upd("nodes", n.id, { y: v })} />
              <Select containerClassName="w-40" size="sm" aria-label={fmt(t.supportOf, { n: k + 1 })} value={n.support} onChange={(v) => upd("nodes", n.id, { support: v as SupportKind })} options={supportOpts} />
              <IconButton label={t.remove} disabled={m.nodes.length <= 2} onClick={() => removeNode(n.id)}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
        </Panel>

        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {head(t.members)}
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, members: [...o.members, { ...mb(0, Math.min(1, o.nodes.length - 1)), ...(o.members.at(-1) ? { E: o.members.at(-1)!.E, A: o.members.at(-1)!.A, I: o.members.at(-1)!.I } : {}) }] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addMember}
            </Button>
          </div>
          {m.members.map((r, k) => (
            <div key={r.id} className="space-y-2 border-b border-border pb-3 last:border-0">
              <div className="flex flex-wrap items-end gap-2">
                <span className="w-8 pb-2 text-xs font-medium text-text-secondary">M{k + 1}</span>
                <Select containerClassName="w-24" size="sm" label={t.start} value={String(r.i)} onChange={(v) => upd("members", r.id, { i: Number(v) })} options={nodeOpts} />
                <Select containerClassName="w-24" size="sm" label={t.end} value={String(r.j)} onChange={(v) => upd("members", r.id, { j: Number(v) })} options={nodeOpts} />
                <IconButton label={t.remove} disabled={m.members.length <= 1} onClick={() => removeMember(r.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
              <div className="flex flex-wrap items-end gap-2 ps-10">
                <NumIn compact className="w-24" label="E" value={r.E} onChange={(v) => upd("members", r.id, { E: v })} unit="GPa" min={0} />
                <NumIn compact className="w-28" label="A" value={r.A} onChange={(v) => upd("members", r.id, { A: v })} unit="cm²" min={0} />
                <NumIn compact className="w-32" label="I" value={r.I} onChange={(v) => upd("members", r.id, { I: v })} unit="cm⁴" min={0} />
                <Check label={t.hingeStart} v={r.hi} set={(b) => upd("members", r.id, { hi: b })} />
                <Check label={t.hingeEnd} v={r.hj} set={(b) => upd("members", r.id, { hj: b })} />
              </div>
            </div>
          ))}
        </Panel>

        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {head(t.nodalLoads)}
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, nl: [...o.nl, nlo(0, 10, 0)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addLoad}
            </Button>
          </div>
          {m.nl.map((l) => (
            <div key={l.id} className="flex flex-wrap items-end gap-2">
              <Select containerClassName="w-24" size="sm" label={t.node} value={String(l.node)} onChange={(v) => upd("nl", l.id, { node: Number(v) })} options={nodeOpts} />
              <NumIn compact className="w-24" label="Fx" value={l.Fx} onChange={(v) => upd("nl", l.id, { Fx: v })} unit="kN" />
              <NumIn compact className="w-24" label="Fy" value={l.Fy} onChange={(v) => upd("nl", l.id, { Fy: v })} unit="kN" />
              <NumIn compact className="w-28" label="M" value={l.M} onChange={(v) => upd("nl", l.id, { M: v })} unit="kN·m" />
              <IconButton label={t.remove} onClick={() => del("nl", l.id)}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.nodalHint}</p>
        </Panel>

        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {head(t.memberLoads)}
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, ml: [...o.ml, mlo(0, "udl", 10)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addLoad}
            </Button>
          </div>
          {m.ml.map((l) => (
            <div key={l.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-2 last:border-0">
              <Select containerClassName="w-24" size="sm" label={t.member} value={String(l.member)} onChange={(v) => upd("ml", l.id, { member: Number(v) })} options={memberOpts} />
              <Select containerClassName="w-32" size="sm" label={t.type} value={l.kind} onChange={(v) => upd("ml", l.id, { kind: v as "udl" | "point" })} options={[{ value: "udl", label: t.udl }, { value: "point", label: t.point }]} />
              <Select containerClassName="w-40" size="sm" label={t.direction} value={l.dir} onChange={(v) => upd("ml", l.id, { dir: v as "gy" | "local" })} options={[{ value: "gy", label: t.dirGravity }, { value: "local", label: t.dirLocal }]} />
              <NumIn compact className="w-28" label={l.kind === "udl" ? "w" : "P"} value={l.w} onChange={(v) => upd("ml", l.id, { w: v })} unit={l.kind === "udl" ? "kN/m" : "kN"} />
              {l.kind === "point" && <NumIn compact className="w-24" label="a" value={l.a} onChange={(v) => upd("ml", l.id, { a: v })} unit="m" min={0} />}
              <IconButton label={t.remove} onClick={() => del("ml", l.id)}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.memberLoadHint}</p>
        </Panel>
      </div>

      {ok && (
        <>
          <Panel className="space-y-3">
            {head(t.reactions)}
            <ResultTable head={[t.node, "Rx (kN)", "Ry (kN)", "M (kN·m)"]} rows={ok.reactions.map((r) => [`N${r.node + 1}`, fmtEng(r.Rx), fmtEng(r.Ry), m.nodes[r.node].support === "fixed" ? fmtEng(r.M) : "-"])} />
            {head(t.displacements)}
            <ResultTable head={[t.node, "u (mm)", "v (mm)", "θ (rad)"]} rows={m.nodes.map((_, k) => [`N${k + 1}`, fmtEng(ok.d[k * 3] * 1000), fmtEng(ok.d[k * 3 + 1] * 1000), fmtEng(ok.d[k * 3 + 2])])} />
            {head(t.endForces)}
            <ResultTable
              head={[t.member, "N_i", "V_i", "M_i", "N_j", "V_j", "M_j"]}
              rows={ok.members.map((mr, k) => {
                const a = mr.station(0), b = mr.station(mr.L);
                return [`M${k + 1}`, fmtEng(a.N), fmtEng(a.V), fmtEng(a.M), fmtEng(b.N), fmtEng(b.V), fmtEng(b.M)];
              })}
            />
            <p className="text-xs text-text-tertiary">{t.endHint}</p>
          </Panel>
          <Working title={t.working} lines={steps} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
