// Logic circuit model for the gate simulator: component geometry, settling evaluation with feedback
// (asynchronous relaxation, so latches work), edge-triggered flip-flops, and truth table extraction.

export type GType = "INPUT" | "CLOCK" | "HIGH" | "LOW" | "OUTPUT" | "BUF" | "NOT" | "AND" | "OR" | "NAND" | "NOR" | "XOR" | "XNOR" | "DFF" | "TFF";
export type Comp = { id: string; type: GType; x: number; y: number; n?: number; label?: string; on?: boolean };
export type PortRef = { c: string; p: number };
export type Wire = { id: string; from: PortRef; to: PortRef };
export type Circuit = { comps: Comp[]; wires: Wire[] };
export type Sim = { vals: Record<string, number[]>; q: Record<string, number>; prevClk: Record<string, number> };

export const MULTI: GType[] = ["AND", "OR", "NAND", "NOR", "XOR", "XNOR"];
export const GATES: GType[] = ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR", "BUF"];

export function inCount(c: Comp): number {
  switch (c.type) {
    case "INPUT": case "CLOCK": case "HIGH": case "LOW": return 0;
    case "OUTPUT": case "BUF": case "NOT": return 1;
    case "DFF": case "TFF": return 2;
    default: return Math.max(2, Math.min(c.n ?? 2, 8));
  }
}
export function outCount(c: Comp): number {
  if (c.type === "OUTPUT") return 0;
  if (c.type === "DFF" || c.type === "TFF") return 2;
  return 1;
}
export function size(c: Comp): { w: number; h: number } {
  switch (c.type) {
    case "INPUT": case "CLOCK": return { w: 60, h: 36 };
    case "HIGH": case "LOW": return { w: 40, h: 30 };
    case "OUTPUT": return { w: 40, h: 40 };
    case "BUF": case "NOT": return { w: 64, h: 40 };
    case "DFF": case "TFF": return { w: 72, h: 72 };
    default: return { w: 72, h: Math.max(48, inCount(c) * 18 + 12) };
  }
}
export function inPort(c: Comp, i: number): { x: number; y: number } {
  const { h } = size(c);
  const n = inCount(c);
  return { x: c.x, y: c.y + Math.round((h * (i + 1)) / (n + 1)) };
}
export function outPort(c: Comp, i: number): { x: number; y: number } {
  const { w, h } = size(c);
  const n = outCount(c);
  return { x: c.x + w, y: c.y + Math.round((h * (i + 1)) / (n + 1)) };
}

function gate(type: GType, ins: number[]): number {
  const ones = ins.reduce((a, b) => a + b, 0);
  switch (type) {
    case "AND": return ones === ins.length ? 1 : 0;
    case "OR": return ones > 0 ? 1 : 0;
    case "NAND": return ones === ins.length ? 0 : 1;
    case "NOR": return ones > 0 ? 0 : 1;
    case "XOR": return ones % 2;
    case "XNOR": return 1 - (ones % 2);
    case "NOT": return 1 - ins[0];
    case "BUF": return ins[0];
    default: return 0;
  }
}

export function emptySim(): Sim {
  return { vals: {}, q: {}, prevClk: {} };
}

type Ctx = { byId: Map<string, Comp>; drivers: Map<string, PortRef> };
const ctxOf = (circ: Circuit): Ctx => {
  const byId = new Map(circ.comps.map((c) => [c.id, c]));
  const drivers = new Map<string, PortRef>();
  for (const w of circ.wires) if (byId.has(w.from.c) && byId.has(w.to.c)) drivers.set(w.to.c + ":" + w.to.p, w.from);
  return { byId, drivers };
};

/** Value seen at input `i` of component `c` (unconnected inputs read 0). */
export function inputValue(sim: Sim, ctx: Ctx, c: Comp, i: number): number {
  const d = ctx.drivers.get(c.id + ":" + i);
  if (!d) return 0;
  return sim.vals[d.c]?.[d.p] ?? 0;
}

function settle(circ: Circuit, sim: Sim, ctx: Ctx, clock: number): boolean {
  for (let sweep = 0; sweep < 200; sweep++) {
    let changed = false;
    for (const c of circ.comps) {
      let out: number[];
      switch (c.type) {
        case "INPUT": out = [c.on ? 1 : 0]; break;
        case "CLOCK": out = [clock]; break;
        case "HIGH": out = [1]; break;
        case "LOW": out = [0]; break;
        case "OUTPUT": out = []; break;
        case "DFF": case "TFF": {
          const q = sim.q[c.id] ?? 0;
          out = [q, 1 - q];
          break;
        }
        default: {
          const ins = Array.from({ length: inCount(c) }, (_, i) => inputValue(sim, ctx, c, i));
          out = [gate(c.type, ins)];
        }
      }
      const prev = sim.vals[c.id];
      if (!prev || prev.length !== out.length || prev.some((v, i) => v !== out[i])) {
        sim.vals[c.id] = out;
        changed = true;
      }
    }
    if (!changed) return true;
  }
  return false;
}

/** Propagate after any change (switch, clock level). Returns a new Sim and whether it settled. */
export function propagate(circ: Circuit, prev: Sim, clock: number): { sim: Sim; stable: boolean } {
  const sim: Sim = { vals: { ...prev.vals }, q: { ...prev.q }, prevClk: { ...prev.prevClk } };
  const ctx = ctxOf(circ);
  let stable = settle(circ, sim, ctx, clock);
  for (let round = 0; round < 16; round++) {
    let edge = false;
    for (const c of circ.comps) {
      if (c.type !== "DFF" && c.type !== "TFF") continue;
      const clk = inputValue(sim, ctx, c, 1);
      const was = sim.prevClk[c.id] ?? clk; // first sighting is not an edge
      sim.prevClk[c.id] = clk;
      if (!was && clk) {
        const d = inputValue(sim, ctx, c, 0);
        const q = sim.q[c.id] ?? 0;
        const nq = c.type === "DFF" ? d : d ? 1 - q : q;
        if (nq !== q) {
          sim.q[c.id] = nq;
          edge = true;
        }
      }
    }
    if (!edge) break;
    stable = settle(circ, sim, ctx, clock) && stable;
  }
  return { sim, stable };
}

/** True when the circuit has flip-flops or combinational feedback loops. */
export function isSequential(circ: Circuit): boolean {
  if (circ.comps.some((c) => c.type === "DFF" || c.type === "TFF" || c.type === "CLOCK")) return true;
  const adj = new Map<string, string[]>();
  for (const w of circ.wires) adj.set(w.from.c, [...(adj.get(w.from.c) ?? []), w.to.c]);
  const state = new Map<string, number>();
  const dfs = (u: string): boolean => {
    state.set(u, 1);
    for (const v of adj.get(u) ?? []) {
      const s = state.get(v) ?? 0;
      if (s === 1) return true;
      if (s === 0 && dfs(v)) return true;
    }
    state.set(u, 2);
    return false;
  };
  return circ.comps.some((c) => !state.get(c.id) && dfs(c.id));
}

export const labelOf = (c: Comp, i: number) => c.label?.trim() || (c.type === "OUTPUT" ? "Y" + i : "X" + i);

/** Truth table over the INPUT switches (sorted by label) for each OUTPUT (sorted by label), from a reset state. */
export function truthTable(circ: Circuit, maxInputs = 10) {
  const ins = circ.comps.filter((c) => c.type === "INPUT").sort((a, b) => labelOf(a, 0).localeCompare(labelOf(b, 0), "en", { numeric: true }));
  const outs = circ.comps.filter((c) => c.type === "OUTPUT").sort((a, b) => labelOf(a, 0).localeCompare(labelOf(b, 0), "en", { numeric: true }));
  if (ins.length > maxInputs) return null;
  const n = ins.length;
  const rows: { inputs: number[]; outputs: number[]; stable: boolean }[] = [];
  for (let r = 0; r < 1 << n; r++) {
    const inputs = ins.map((_, i) => (r >> (n - 1 - i)) & 1);
    const c2: Circuit = { comps: circ.comps.map((c) => (c.type === "INPUT" ? { ...c, on: !!inputs[ins.indexOf(c)] } : c)), wires: circ.wires };
    const { sim, stable } = propagate(c2, emptySim(), 0);
    const ctx = ctxOf(c2);
    rows.push({ inputs, outputs: outs.map((o) => inputValue(sim, ctx, o, 0)), stable });
  }
  return { ins, outs, rows };
}

export function outputValue(circ: Circuit, sim: Sim, c: Comp) {
  return inputValue(sim, ctxOf(circ), c, 0);
}

// ---------- examples ----------
let uid = 0;
export const newId = (p = "c") => p + Date.now().toString(36) + (uid++).toString(36);

const C = (id: string, type: GType, x: number, y: number, extra: Partial<Comp> = {}): Comp => ({ id, type, x, y, ...extra });
const W = (id: string, fc: string, fp: number, tc: string, tp: number): Wire => ({ id, from: { c: fc, p: fp }, to: { c: tc, p: tp } });

export const EXAMPLES: Record<string, Circuit> = {
  halfAdder: {
    comps: [C("a", "INPUT", 60, 120, { label: "A" }), C("b", "INPUT", 60, 240, { label: "B" }), C("x", "XOR", 260, 110), C("n", "AND", 260, 230), C("s", "OUTPUT", 460, 120, { label: "S" }), C("co", "OUTPUT", 460, 240, { label: "C" })],
    wires: [W("w1", "a", 0, "x", 0), W("w2", "b", 0, "x", 1), W("w3", "a", 0, "n", 0), W("w4", "b", 0, "n", 1), W("w5", "x", 0, "s", 0), W("w6", "n", 0, "co", 0)],
  },
  fullAdder: {
    comps: [
      C("a", "INPUT", 40, 80, { label: "A" }), C("b", "INPUT", 40, 170, { label: "B" }), C("ci", "INPUT", 40, 300, { label: "Cin" }),
      C("x1", "XOR", 200, 90), C("x2", "XOR", 400, 160), C("a1", "AND", 400, 260), C("a2", "AND", 200, 200), C("o1", "OR", 580, 240),
      C("s", "OUTPUT", 620, 150, { label: "S" }), C("co", "OUTPUT", 740, 250, { label: "Cout" }),
    ],
    wires: [
      W("w1", "a", 0, "x1", 0), W("w2", "b", 0, "x1", 1), W("w3", "x1", 0, "x2", 0), W("w4", "ci", 0, "x2", 1), W("w5", "x1", 0, "a1", 0), W("w6", "ci", 0, "a1", 1),
      W("w7", "a", 0, "a2", 0), W("w8", "b", 0, "a2", 1), W("w9", "a1", 0, "o1", 0), W("w10", "a2", 0, "o1", 1), W("w11", "x2", 0, "s", 0), W("w12", "o1", 0, "co", 0),
    ],
  },
  srLatch: {
    comps: [C("s", "INPUT", 60, 100, { label: "S" }), C("r", "INPUT", 60, 260, { label: "R" }), C("n1", "NOR", 260, 100), C("n2", "NOR", 260, 240), C("q", "OUTPUT", 480, 110, { label: "Q" }), C("qn", "OUTPUT", 480, 250, { label: "Qn" })],
    wires: [W("w1", "r", 0, "n1", 0), W("w2", "n2", 0, "n1", 1), W("w3", "s", 0, "n2", 1), W("w4", "n1", 0, "n2", 0), W("w5", "n1", 0, "q", 0), W("w6", "n2", 0, "qn", 0)],
  },
  mux: {
    comps: [
      C("i0", "INPUT", 40, 80, { label: "I0" }), C("i1", "INPUT", 40, 300, { label: "I1" }), C("s", "INPUT", 40, 190, { label: "S" }),
      C("ns", "NOT", 180, 160), C("a0", "AND", 330, 90), C("a1", "AND", 330, 260), C("o", "OR", 500, 170), C("y", "OUTPUT", 660, 180, { label: "Y" }),
    ],
    wires: [W("w1", "s", 0, "ns", 0), W("w2", "i0", 0, "a0", 0), W("w3", "ns", 0, "a0", 1), W("w4", "s", 0, "a1", 0), W("w5", "i1", 0, "a1", 1), W("w6", "a0", 0, "o", 0), W("w7", "a1", 0, "o", 1), W("w8", "o", 0, "y", 0)],
  },
  counter: {
    comps: [C("clk", "CLOCK", 40, 200, { label: "CLK" }), C("one", "HIGH", 60, 90), C("t0", "TFF", 220, 120), C("t1", "TFF", 420, 120), C("q0", "OUTPUT", 360, 300, { label: "Q0" }), C("q1", "OUTPUT", 560, 300, { label: "Q1" })],
    wires: [W("w1", "one", 0, "t0", 0), W("w2", "clk", 0, "t0", 1), W("w3", "one", 0, "t1", 0), W("w4", "t0", 1, "t1", 1), W("w5", "t0", 0, "q0", 0), W("w6", "t1", 0, "q1", 0)],
  },
};
