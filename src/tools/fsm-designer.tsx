"use client";
import { useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ExportButtons } from "./eng-plot";
import { Check, Controls, CopyButton, DownloadButton, Segmented, fmt, type ToolProps } from "./kit";
import { Note, Table } from "./_eng-systems/ui";

type St = { id: number; name: string; x: number; y: number; out: string };
type Tr = { id: number; from: number; to: number; input: string; out: string };
type Fsm = { kind: "mealy" | "moore"; states: St[]; trans: Tr[]; initial: number };

const R = 28;
const W = 640,
  H = 400;

const PRESETS: Record<string, Fsm> = {
  det101: {
    kind: "mealy",
    initial: 1,
    states: [
      { id: 1, name: "S0", x: 120, y: 220, out: "" },
      { id: 2, name: "S1", x: 320, y: 120, out: "" },
      { id: 3, name: "S2", x: 520, y: 220, out: "" },
    ],
    trans: [
      { id: 1, from: 1, to: 1, input: "0", out: "0" },
      { id: 2, from: 1, to: 2, input: "1", out: "0" },
      { id: 3, from: 2, to: 2, input: "1", out: "0" },
      { id: 4, from: 2, to: 3, input: "0", out: "0" },
      { id: 5, from: 3, to: 2, input: "1", out: "1" },
      { id: 6, from: 3, to: 1, input: "0", out: "0" },
    ],
  },
  parity: {
    kind: "moore",
    initial: 1,
    states: [
      { id: 1, name: "Even", x: 200, y: 200, out: "0" },
      { id: 2, name: "Odd", x: 440, y: 200, out: "1" },
    ],
    trans: [
      { id: 1, from: 1, to: 1, input: "0", out: "" },
      { id: 2, from: 1, to: 2, input: "1", out: "" },
      { id: 3, from: 2, to: 2, input: "0", out: "" },
      { id: 4, from: 2, to: 1, input: "1", out: "" },
    ],
  },
  edge: {
    kind: "moore",
    initial: 1,
    states: [
      { id: 1, name: "Zero", x: 120, y: 200, out: "0" },
      { id: 2, name: "Edge", x: 320, y: 110, out: "1" },
      { id: 3, name: "One", x: 520, y: 200, out: "0" },
    ],
    trans: [
      { id: 1, from: 1, to: 1, input: "0", out: "" },
      { id: 2, from: 1, to: 2, input: "1", out: "" },
      { id: 3, from: 2, to: 3, input: "1", out: "" },
      { id: 4, from: 2, to: 1, input: "0", out: "" },
      { id: 5, from: 3, to: 3, input: "1", out: "" },
      { id: 6, from: 3, to: 1, input: "0", out: "" },
    ],
  },
};

/** Inputs of a transition label: "0,1" or "a | b" -> ["0", "1"]. */
const symbols = (s: string) =>
  s
    .split(/[,|]/)
    .map((x) => x.trim())
    .filter(Boolean);
/** Tokenise a simulation string: space separated when it has spaces, else per character. */
const tokens = (s: string) => (s.trim().includes(" ") ? s.trim().split(/\s+/) : [...s.replace(/\s+/g, "")]);

function step(m: Fsm, state: number, sym: string) {
  const tr = m.trans.find((x) => x.from === state && symbols(x.input).includes(sym));
  return tr ?? null;
}

export default function FsmDesigner({ t, c }: ToolProps) {
  const [m, setM] = useState<Fsm>(PRESETS.det101);
  const [tool, setTool] = useState<"move" | "state" | "link">("move");
  const [sel, setSel] = useState<{ type: "s" | "t"; id: number } | null>(null);
  const [linkFrom, setLinkFrom] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ id: number; dx: number; dy: number } | null>(null);
  const [inputStr, setInputStr] = useState("110101101");
  const [pos, setPos] = useState(0);
  const [preset, setPreset] = useState("det101");
  const [form, setForm] = useState({ from: "", to: "", input: "", out: "" });
  const svgRef = useRef<SVGSVGElement>(null);

  const nextId = (arr: { id: number }[]) => arr.reduce((a, x) => Math.max(a, x.id), 0) + 1;
  const byId = (id: number) => m.states.find((s) => s.id === id);

  const pt = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const r = p.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: r.x, y: r.y };
  };

  const onCanvasDown = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget) return;
    const p = pt(e);
    if (tool === "state") {
      const id = nextId(m.states);
      const name = `S${m.states.length}`;
      setM({ ...m, states: [...m.states, { id, name, x: Math.min(W - R, Math.max(R, p.x)), y: Math.min(H - R, Math.max(R, p.y)), out: m.kind === "moore" ? "0" : "" }], initial: m.states.length ? m.initial : id });
      setSel({ type: "s", id });
    } else {
      setSel(null);
      setLinkFrom(null);
    }
  };
  const onStateDown = (e: React.PointerEvent, s: St) => {
    e.stopPropagation();
    if (tool === "link") {
      if (linkFrom === null) setLinkFrom(s.id);
      else {
        const id = nextId(m.trans);
        setM({ ...m, trans: [...m.trans, { id, from: linkFrom, to: s.id, input: "0", out: m.kind === "mealy" ? "0" : "" }] });
        setSel({ type: "t", id });
        setLinkFrom(null);
      }
      return;
    }
    setSel({ type: "s", id: s.id });
    const p = pt(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ id: s.id, dx: s.x - p.x, dy: s.y - p.y });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = pt(e);
    setM((mm) => ({ ...mm, states: mm.states.map((s) => (s.id === drag.id ? { ...s, x: Math.min(W - R, Math.max(R, p.x + drag.dx)), y: Math.min(H - R, Math.max(R, p.y + drag.dy)) } : s)) }));
  };

  const updS = (id: number, patch: Partial<St>) => setM({ ...m, states: m.states.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const updT = (id: number, patch: Partial<Tr>) => setM({ ...m, trans: m.trans.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const delS = (id: number) => {
    const rest = m.states.filter((s) => s.id !== id);
    setM({ ...m, states: rest, trans: m.trans.filter((x) => x.from !== id && x.to !== id), initial: m.initial === id ? rest[0]?.id ?? 0 : m.initial });
    setSel(null);
  };
  const delT = (id: number) => {
    setM({ ...m, trans: m.trans.filter((x) => x.id !== id) });
    setSel(null);
  };

  // simulation trace
  const toks = tokens(inputStr);
  const trace = useMemo(() => {
    const rows: { i: number; from: string; sym: string; to: string; out: string; toId: number; trId: number }[] = [];
    let cur = m.initial;
    let stuck = false;
    for (let i = 0; i < toks.length; i++) {
      const s = byId(cur);
      const tr = step(m, cur, toks[i]);
      if (!s || !tr) {
        rows.push({ i: i + 1, from: s?.name ?? "-", sym: toks[i], to: "-", out: "", toId: -1, trId: -1 });
        stuck = true;
        break;
      }
      const nx = byId(tr.to)!;
      rows.push({ i: i + 1, from: s.name, sym: toks[i], to: nx.name, out: m.kind === "mealy" ? tr.out : nx.out, toId: tr.to, trId: tr.id });
      cur = tr.to;
    }
    return { rows, stuck };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, inputStr]);
  const shown = trace.rows.slice(0, pos);
  const curState = pos === 0 ? m.initial : (shown[pos - 1]?.toId ?? -1);
  const activeTr = pos > 0 ? m.trans.find((x) => x.id === shown[pos - 1]?.trId) : undefined;
  const outStr = (m.kind === "moore" ? (byId(m.initial)?.out ?? "") + " " : "") + shown.map((r) => r.out).join(" ");

  // transition table
  const alphabet = Array.from(new Set(m.trans.flatMap((x) => symbols(x.input)))).sort();
  const conflicts: string[] = [];
  const tableRows = m.states.map((s) => {
    const cells = alphabet.map((a) => {
      const all = m.trans.filter((x) => x.from === s.id && symbols(x.input).includes(a));
      if (all.length > 1) conflicts.push(`${s.name} / ${a}`);
      const tr = all[0];
      if (!tr) return "-";
      const nx = byId(tr.to)?.name ?? "?";
      return m.kind === "mealy" ? `${nx} / ${tr.out}` : nx;
    });
    return [(s.id === m.initial ? "→ " : "") + s.name, ...cells, ...(m.kind === "moore" ? [s.out] : [])];
  });
  const tableHead = [t.state, ...alphabet.map((a) => fmt(t.onInput, { a })), ...(m.kind === "moore" ? [t.output] : [])];
  const tableText = [tableHead.join("\t"), ...tableRows.map((r) => r.join("\t"))].join("\n");

  // geometry helpers
  const edge = (tr: Tr) => {
    const a = byId(tr.from),
      b = byId(tr.to);
    if (!a || !b) return null;
    if (a.id === b.id) {
      const d = `M${a.x - 12},${a.y - R + 3} C${a.x - 40},${a.y - R - 50} ${a.x + 40},${a.y - R - 50} ${a.x + 12},${a.y - R + 3}`;
      return { d, lx: a.x, ly: a.y - R - 44 };
    }
    const both = m.trans.some((x) => x.from === tr.to && x.to === tr.from);
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len,
      uy = dy / len;
    const bend = both ? 34 : 0;
    const mx = (a.x + b.x) / 2 - uy * bend,
      my = (a.y + b.y) / 2 + ux * bend;
    // trim to circle edges toward the control point
    const sa = Math.atan2(my - a.y, mx - a.x),
      sb = Math.atan2(my - b.y, mx - b.x);
    const x1 = a.x + R * Math.cos(sa),
      y1 = a.y + R * Math.sin(sa);
    const x2 = b.x + (R + 2) * Math.cos(sb),
      y2 = b.y + (R + 2) * Math.sin(sb);
    const d = `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
    return { d, lx: (x1 + 2 * mx + x2) / 4 - uy * 12, ly: (y1 + 2 * my + y2) / 4 + ux * 12 };
  };

  const selS = sel?.type === "s" ? byId(sel.id) : undefined;
  const selT = sel?.type === "t" ? m.trans.find((x) => x.id === sel.id) : undefined;
  const stateOpts = m.states.map((s) => ({ value: String(s.id), label: s.name }));
  const json = JSON.stringify(m, null, 2);

  return (
    <div className="space-y-4">
      <Controls className="items-end">
        <Select
          label={t.preset}
          value={preset}
          onChange={(v) => {
            setPreset(v);
            if (v === "empty") setM({ kind: m.kind, states: [], trans: [], initial: 0 });
            else setM(PRESETS[v]);
            setSel(null);
            setPos(0);
          }}
          options={[
            { value: "det101", label: t.p_det101 },
            { value: "parity", label: t.p_parity },
            { value: "edge", label: t.p_edge },
            { value: "empty", label: t.p_empty },
          ]}
          containerClassName="w-full sm:w-64"
        />
        <Segmented value={m.kind} onChange={(v) => setM({ ...m, kind: v })} label={t.machine} options={[{ value: "mealy", label: t.mealy }, { value: "moore", label: t.moore }]} />
        <Segmented
          value={tool}
          onChange={(v) => {
            setTool(v);
            setLinkFrom(null);
          }}
          label={t.tool}
          options={[
            { value: "move", label: t.toolMove },
            { value: "state", label: t.toolState },
            { value: "link", label: t.toolLink },
          ]}
        />
      </Controls>
      <p className="text-sm text-text-secondary">{tool === "state" ? t.hintState : tool === "link" ? (linkFrom === null ? t.hintLink1 : t.hintLink2) : t.hintMove}</p>
      <div className="panel min-w-0 space-y-2 p-2" dir="ltr">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-none select-none rounded-xl bg-surface-section"
          role="img"
          aria-label={t.canvas}
          onPointerDown={onCanvasDown}
          onPointerMove={onMove}
          onPointerUp={() => setDrag(null)}
          onPointerLeave={() => setDrag(null)}
        >
          <defs>
            <marker id="fsm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--color-text-primary)" />
            </marker>
            <marker id="fsm-arrow-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--color-brand-primary)" />
            </marker>
          </defs>
          {m.trans.map((tr) => {
            const g = edge(tr);
            if (!g) return null;
            const on = sel?.type === "t" && sel.id === tr.id;
            const act = activeTr?.id === tr.id;
            const color = on || act ? "var(--color-brand-primary)" : "var(--color-text-primary)";
            return (
              <g
                key={tr.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSel({ type: "t", id: tr.id });
                }}
                className="cursor-pointer"
              >
                <path d={g.d} fill="none" stroke="transparent" strokeWidth={14} />
                <path d={g.d} fill="none" stroke={color} strokeWidth={on || act ? 2.6 : 1.6} markerEnd={`url(#${on || act ? "fsm-arrow-a" : "fsm-arrow"})`} />
                <text x={g.lx} y={g.ly} textAnchor="middle" dominantBaseline="middle" fontSize={13} fill={color} stroke="var(--color-surface-section)" strokeWidth={4} paintOrder="stroke">
                  {m.kind === "mealy" ? `${tr.input}/${tr.out}` : tr.input}
                </text>
              </g>
            );
          })}
          {m.states.map((s) => {
            const on = sel?.type === "s" && sel.id === s.id;
            const cur = s.id === curState;
            return (
              <g key={s.id} onPointerDown={(e) => onStateDown(e, s)} className={tool === "move" ? "cursor-grab" : "cursor-pointer"}>
                {s.id === m.initial && <line x1={s.x - R - 34} y1={s.y} x2={s.x - R - 2} y2={s.y} stroke="var(--color-text-primary)" strokeWidth={1.6} markerEnd="url(#fsm-arrow)" />}
                <circle cx={s.x} cy={s.y} r={R} fill={cur ? "var(--color-brand-primary)" : "var(--color-surface-card)"} stroke={on || linkFrom === s.id ? "var(--color-brand-primary)" : "var(--color-text-primary)"} strokeWidth={on || linkFrom === s.id ? 3 : 1.8} />
                <text x={s.x} y={m.kind === "moore" ? s.y - 6 : s.y} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={600} fill={cur ? "var(--color-surface-card)" : "var(--color-text-primary)"}>
                  {s.name}
                </text>
                {m.kind === "moore" && (
                  <text x={s.x} y={s.y + 10} textAnchor="middle" dominantBaseline="middle" fontSize={11} fill={cur ? "var(--color-surface-card)" : "var(--color-text-secondary)"}>
                    {`/${s.out}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <DownloadButton data={json} filename="fsm.json" type="application/json" c={c} label="JSON" />
          <ExportButtons target={svgRef} name="fsm-diagram" />
        </div>
      </div>

      {selS && (
        <Controls className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto_auto]">
          <div className="min-w-0">
            <label className="label" htmlFor="fsm-sname">
              {t.stateName}
            </label>
            <input id="fsm-sname" dir="auto" className="field" value={selS.name} onChange={(e) => updS(selS.id, { name: e.target.value })} />
          </div>
          {m.kind === "moore" ? (
            <div className="min-w-0">
              <label className="label" htmlFor="fsm-sout">
                {t.output}
              </label>
              <input id="fsm-sout" dir="ltr" className="field font-mono" value={selS.out} onChange={(e) => updS(selS.id, { out: e.target.value })} />
            </div>
          ) : (
            <div />
          )}
          <Check label={t.initial} v={m.initial === selS.id} set={(b) => b && setM({ ...m, initial: selS.id })} />
          <Button variant="danger" size="sm" onClick={() => delS(selS.id)}>
            <Trash2 size={14} aria-hidden="true" />
            {t.deleteState}
          </Button>
        </Controls>
      )}
      {selT && (
        <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <Select label={t.from} value={String(selT.from)} onChange={(v) => updT(selT.id, { from: Number(v) })} options={stateOpts} />
          <Select label={t.to} value={String(selT.to)} onChange={(v) => updT(selT.id, { to: Number(v) })} options={stateOpts} />
          <div className="min-w-0">
            <label className="label" htmlFor="fsm-tin">
              {t.inputSym}
            </label>
            <input id="fsm-tin" dir="ltr" className="field font-mono" value={selT.input} onChange={(e) => updT(selT.id, { input: e.target.value })} />
          </div>
          {m.kind === "mealy" ? (
            <div className="min-w-0">
              <label className="label" htmlFor="fsm-tout">
                {t.output}
              </label>
              <input id="fsm-tout" dir="ltr" className="field font-mono" value={selT.out} onChange={(e) => updT(selT.id, { out: e.target.value })} />
            </div>
          ) : (
            <div />
          )}
          <Button variant="danger" size="sm" onClick={() => delT(selT.id)}>
            <Trash2 size={14} aria-hidden="true" />
            {t.deleteTrans}
          </Button>
        </Controls>
      )}

      {m.states.length > 0 && (
        <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <Select label={t.from} value={form.from || String(m.states[0].id)} onChange={(v) => setForm({ ...form, from: v })} options={stateOpts} />
          <Select label={t.to} value={form.to || String(m.states[0].id)} onChange={(v) => setForm({ ...form, to: v })} options={stateOpts} />
          <div className="min-w-0">
            <label className="label" htmlFor="fsm-fin">
              {t.inputSym}
            </label>
            <input id="fsm-fin" dir="ltr" className="field font-mono" placeholder="0" value={form.input} onChange={(e) => setForm({ ...form, input: e.target.value })} />
          </div>
          {m.kind === "mealy" ? (
            <div className="min-w-0">
              <label className="label" htmlFor="fsm-fout">
                {t.output}
              </label>
              <input id="fsm-fout" dir="ltr" className="field font-mono" placeholder="0" value={form.out} onChange={(e) => setForm({ ...form, out: e.target.value })} />
            </div>
          ) : (
            <div />
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={!form.input.trim()}
            onClick={() => {
              const id = nextId(m.trans);
              setM({ ...m, trans: [...m.trans, { id, from: Number(form.from || m.states[0].id), to: Number(form.to || m.states[0].id), input: form.input.trim(), out: form.out.trim() }] });
              setForm({ ...form, input: "", out: "" });
            }}
          >
            <Plus size={14} aria-hidden="true" />
            {t.addTrans}
          </Button>
        </Controls>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-text-primary">{t.table}</div>
            <CopyButton text={tableText} c={c} />
          </div>
          {m.states.length ? <Table head={tableHead} rows={tableRows} /> : <p className="text-sm text-text-tertiary">{t.noStates}</p>}
          {conflicts.length > 0 && <Note tone="warn">{fmt(t.conflict, { list: conflicts.join(", ") })}</Note>}
          {alphabet.length > 0 && tableRows.some((r) => r.includes("-")) && <p className="text-xs text-text-tertiary">{t.missing}</p>}
        </div>
        <div className="panel min-w-0 space-y-3">
          <div className="text-sm font-medium text-text-primary">{t.simulate}</div>
          <div className="min-w-0">
            <label className="label" htmlFor="fsm-input">
              {t.inputString}
            </label>
            <input
              id="fsm-input"
              dir="ltr"
              className="field font-mono"
              value={inputStr}
              onChange={(e) => {
                setInputStr(e.target.value);
                setPos(0);
              }}
            />
            <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setPos(0)} disabled={pos === 0}>
              {t.reset}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPos((p) => Math.max(0, p - 1))} disabled={pos === 0}>
              {t.back}
            </Button>
            <Button size="sm" onClick={() => setPos((p) => Math.min(trace.rows.length, p + 1))} disabled={pos >= trace.rows.length}>
              {t.step}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPos(trace.rows.length)} disabled={pos >= trace.rows.length}>
              {t.runAll}
            </Button>
          </div>
          <div className="flex flex-wrap gap-1 font-mono text-sm" dir="ltr" aria-label={t.inputString}>
            {toks.map((tk, i) => (
              <span key={i} className={`rounded-md px-1.5 py-0.5 ${i < pos ? "bg-brand-primary-light text-text-primary" : i === pos ? "border border-brand-primary text-text-primary" : "text-text-tertiary"}`}>
                {tk}
              </span>
            ))}
          </div>
          <div className="text-sm text-text-secondary">
            {t.current}: <span className="font-medium text-text-primary">{curState > 0 ? byId(curState)?.name : t.stuck}</span>
            {" · "}
            {t.outputSeq}: <span className="font-mono text-text-primary" dir="ltr">{outStr.trim() || "-"}</span>
          </div>
          {shown.length > 0 && <Table head={["#", t.state, t.inputSym, t.next, t.output]} rows={shown.map((r) => [String(r.i), r.from, r.sym, r.to, r.out])} />}
          {trace.stuck && pos >= trace.rows.length && <Note tone="warn">{t.stuckNote}</Note>}
        </div>
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
