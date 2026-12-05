"use client";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { ExportButtons } from "./eng-plot";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { HUES, H, Mono } from "./_eng-computer/ui";
import { bits, covers, literalCount, minimize, parseList, pattern, posStr, sopStr, termStr, clauseStr, type Imp, type Notation } from "./_eng-computer/boolean";

type Cell = 0 | 1 | 2; // 2 = don't care
const GRAY: Record<number, number[]> = { 0: [0], 1: [0, 1], 2: [0, 1, 3, 2] };
const CS = 48; // cell size
const HEAD = 34; // header band

function fromLists(n: number, ones: number[], dcs: number[]): Cell[] {
  const c: Cell[] = Array(1 << n).fill(0);
  for (const x of ones) c[x] = 1;
  for (const x of dcs) c[x] = 2;
  return c;
}

/** Runs of selected positions on a cyclic axis of length L; wrap = the run continues across the edge. */
function runs(sel: boolean[]): { a: number; b: number; wrapStart: boolean; wrapEnd: boolean }[] {
  const L = sel.length;
  if (sel.every(Boolean)) return [{ a: 0, b: L - 1, wrapStart: false, wrapEnd: false }];
  const out: { a: number; b: number; wrapStart: boolean; wrapEnd: boolean }[] = [];
  let i = 0;
  while (i < L) {
    if (!sel[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < L && sel[j + 1]) j++;
    out.push({ a: i, b: j, wrapStart: false, wrapEnd: false });
    i = j + 1;
  }
  if (out.length === 2 && out[0].a === 0 && out[1].b === L - 1) {
    out[0].wrapStart = true;
    out[1].wrapEnd = true;
  }
  return out;
}

const EXAMPLES: { n: number; m: string; d: string }[] = [
  { n: 4, m: "0, 1, 2, 5, 6, 7, 8, 9, 10, 14", d: "" },
  { n: 4, m: "4, 8, 10, 11, 12, 15", d: "9, 14" },
  { n: 3, m: "0, 1, 2, 5, 6, 7", d: "" },
  { n: 4, m: "0, 2, 8, 10", d: "" },
  { n: 5, m: "0, 2, 4, 6, 9, 13, 21, 23, 25, 29, 31", d: "" },
  { n: 6, m: "0, 2, 8, 10, 32, 34, 40, 42, 5, 7, 13, 15, 37, 39, 45, 47", d: "" },
];

export default function KarnaughMapSolver({ t, c }: ToolProps) {
  const [n, setN] = useState(4);
  const [cells, setCells] = useState<Cell[]>(() => fromLists(4, [0, 1, 2, 5, 6, 7, 8, 9, 10, 14], []));
  const [mText, setMText] = useState("0, 1, 2, 5, 6, 7, 8, 9, 10, 14");
  const [dText, setDText] = useState("");
  const [listErr, setListErr] = useState<string | null>(null);
  const [varText, setVarText] = useState("A B C D E F");
  const [mode, setMode] = useState<"sop" | "pos">("sop");
  const [nt, setNt] = useState<Notation>("prime");
  const [sol, setSol] = useState(0);
  const [showIdx, setShowIdx] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);

  const vars = useMemo(() => {
    const v = varText.split(/[\s,]+/).filter(Boolean);
    const def = "ABCDEF".split("");
    return Array.from({ length: n }, (_, i) => v[i] || def[i]);
  }, [varText, n]);

  const syncText = (cs: Cell[]) => {
    setMText(cs.flatMap((v, i) => (v === 1 ? [i] : [])).join(", "));
    setDText(cs.flatMap((v, i) => (v === 2 ? [i] : [])).join(", "));
    setListErr(null);
  };
  const setAll = (cs: Cell[]) => {
    setCells(cs);
    setSol(0);
  };
  const changeN = (k: number) => {
    setN(k);
    const cs = cells.slice(0, 1 << k).concat(Array(Math.max(0, (1 << k) - cells.length)).fill(0)) as Cell[];
    setAll(cs);
    syncText(cs);
  };
  const applyLists = (m: string, d: string) => {
    try {
      const ones = parseList(m, 1 << n);
      const dcs = parseList(d, 1 << n);
      if (ones.some((x) => dcs.includes(x))) throw new Error("overlap");
      setAll(fromLists(n, ones, dcs));
      setListErr(null);
    } catch (e) {
      setListErr(e instanceof Error && e.message === "overlap" ? t.errOverlap : fmt(t.errList, { max: (1 << n) - 1 }));
    }
  };
  const cycle = (i: number) => {
    const cs = cells.slice() as Cell[];
    cs[i] = ((cs[i] + 1) % 3) as Cell;
    setAll(cs);
    syncText(cs);
  };
  const fill = (v: Cell) => {
    const cs = Array(1 << n).fill(v) as Cell[];
    setAll(cs);
    syncText(cs);
  };
  const loadExample = (k: number) => {
    const e = EXAMPLES[k];
    setN(e.n);
    setMText(e.m);
    setDText(e.d);
    setListErr(null);
    setAll(fromLists(e.n, parseList(e.m, 1 << e.n), parseList(e.d, 1 << e.n)));
  };

  const ones = useMemo(() => cells.flatMap((v, i) => (v === 1 ? [i] : [])), [cells]);
  const dcs = useMemo(() => cells.flatMap((v, i) => (v === 2 ? [i] : [])), [cells]);
  const res = useMemo(() => minimize(n, ones, dcs), [n, ones, dcs]);
  const q = mode === "sop" ? res.sop : res.pos;
  const solIdx = Math.min(sol, q.solutions.length - 1);
  const groups: Imp[] = q.solutions[solIdx].map((i) => q.primes[i]);
  const sopTexts = res.sop.solutions.map((s) => sopStr(s.map((i) => res.sop.primes[i]), vars, nt));
  const posTexts = res.pos.solutions.map((s) => posStr(s.map((i) => res.pos.primes[i]), vars, nt));

  // ---------- geometry ----------
  const sub = n >= 5 ? n - 4 : 0;
  const base = n - sub;
  const rb = Math.floor(base / 2), cb = Math.ceil(base / 2);
  const rows = GRAY[rb], cols = GRAY[cb];
  const mapW = HEAD + cols.length * CS, mapH = HEAD + rows.length * CS;
  const subCount = 1 << sub;
  const gridCols = sub === 2 ? 2 : subCount;
  const gap = 28, title = sub ? 22 : 0;
  const W = gridCols * mapW + (gridCols - 1) * gap + 8;
  const SH = Math.ceil(subCount / gridCols) * (mapH + title) + (Math.ceil(subCount / gridCols) - 1) * gap + 8;
  const subVars = vars.slice(0, sub), rowVars = vars.slice(sub, sub + rb), colVars = vars.slice(sub + rb);
  const subOrder = sub === 2 ? [0, 1, 2, 3] : sub === 1 ? [0, 1] : [0];

  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      cycle(i);
    }
  };

  const maps = subOrder.map((sv, si) => {
    const gx = 4 + (si % gridCols) * (mapW + gap);
    const gy = 4 + Math.floor(si / gridCols) * (mapH + title + gap);
    const ox = gx + HEAD, oy = gy + title + HEAD;
    const idx = (r: number, col: number) => (sv << base) | (rows[r] << cb) | cols[col];
    const shift = base;
    const subMask = ((1 << sub) - 1) << shift;
    return (
      <g key={sv}>
        {sub > 0 && (
          <text x={gx + mapW / 2} y={gy + 14} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--color-text-primary)">
            {subVars.join("")} = {bits(sv, sub)}
          </text>
        )}
        {/* corner */}
        <line x1={gx} y1={gy + title} x2={ox} y2={oy} stroke="var(--color-border)" />
        <text x={gx + HEAD - 3} y={gy + title + 12} textAnchor="end" fontSize="11" fill="var(--color-text-secondary)">
          {colVars.join("")}
        </text>
        <text x={gx + 3} y={oy - 4} fontSize="11" fill="var(--color-text-secondary)">
          {rowVars.join("")}
        </text>
        {cols.map((cv, ci) => (
          <text key={"c" + ci} x={ox + ci * CS + CS / 2} y={oy - 8} textAnchor="middle" fontSize="12" fontFamily="ui-monospace, monospace" fill="var(--color-text-secondary)">
            {cb ? bits(cv, cb) : ""}
          </text>
        ))}
        {rows.map((rv, ri) => (
          <text key={"r" + ri} x={ox - 8} y={oy + ri * CS + CS / 2 + 4} textAnchor="end" fontSize="12" fontFamily="ui-monospace, monospace" fill="var(--color-text-secondary)">
            {rb ? bits(rv, rb) : ""}
          </text>
        ))}
        {rows.map((_, ri) =>
          cols.map((_, ci) => {
            const i = idx(ri, ci);
            const v = cells[i];
            return (
              <g key={ri + "-" + ci} role="button" tabIndex={0} aria-label={fmt(t.cellLabel, { i, v: v === 2 ? "X" : v })} onClick={() => cycle(i)} onKeyDown={(e) => onKey(e, i)} className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--color-brand-primary)] [&:focus-visible>rect]:stroke-2">
                <rect x={ox + ci * CS} y={oy + ri * CS} width={CS} height={CS} fill={v === 1 ? "var(--color-surface-section)" : "var(--color-surface-card)"} stroke="var(--color-border)" />
                <text x={ox + ci * CS + CS / 2} y={oy + ri * CS + CS / 2 + 6} textAnchor="middle" fontSize="17" fontWeight={v === 1 ? 700 : 400} fill={v === 0 ? "var(--color-text-tertiary)" : "var(--color-text-primary)"}>
                  {v === 2 ? "X" : v}
                </text>
                {showIdx && (
                  <text x={ox + ci * CS + 4} y={oy + ri * CS + 11} fontSize="9" fill="var(--color-text-tertiary)">
                    {i}
                  </text>
                )}
              </g>
            );
          }),
        )}
        <clipPath id={`km-clip-${sv}`}>
          <rect x={ox - 1} y={oy - 1} width={cols.length * CS + 2} height={rows.length * CS + 2} />
        </clipPath>
        <g clipPath={`url(#km-clip-${sv})`} pointerEvents="none">
          {groups.map((g, gi) => {
            // Is this submap inside the group?
            if (sub && ((sv << shift) & ~g.m & subMask) !== (g.v & subMask & ~g.m)) return null;
            const rowSel = rows.map((rv) => covers({ v: (g.v >> cb) & ((1 << rb) - 1), m: (g.m >> cb) & ((1 << rb) - 1) }, rv));
            const colSel = cols.map((cv) => covers({ v: g.v & ((1 << cb) - 1), m: g.m & ((1 << cb) - 1) }, cv));
            const color = HUES[gi % HUES.length];
            const inset = 4 + (gi % 4) * 3;
            const out = [];
            for (const r of runs(rowSel))
              for (const cr of runs(colSel)) {
                let x = ox + cr.a * CS + inset, y = oy + r.a * CS + inset;
                let w = (cr.b - cr.a + 1) * CS - 2 * inset, h = (r.b - r.a + 1) * CS - 2 * inset;
                // Wrapped pieces run past the map edge so they read as open-ended.
                if (cr.wrapStart) (x -= CS / 2), (w += CS / 2);
                if (cr.wrapEnd) w += CS / 2;
                if (r.wrapStart) (y -= CS / 2), (h += CS / 2);
                if (r.wrapEnd) h += CS / 2;
                out.push(<rect key={`${r.a}-${cr.a}`} x={x} y={y} width={w} height={h} rx={12} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={2.5} />);
              }
            return <g key={gi}>{out}</g>;
          })}
        </g>
      </g>
    );
  });

  const canonical = `F(${vars.join(", ")}) = Σm(${ones.join(", ")})${dcs.length ? ` + d(${dcs.join(", ")})` : ""}`;
  const canonicalPos = `F(${vars.join(", ")}) = ΠM(${res.zeros.join(", ")})${dcs.length ? ` + d(${dcs.join(", ")})` : ""}`;
  const groupsText = (mode === "sop" ? sopTexts : posTexts)[solIdx];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.vars} showLabel value={String(n)} options={[2, 3, 4, 5, 6].map((k) => ({ value: String(k), label: String(k) }))} onChange={(v) => changeN(+v)} />
        <Segmented label={t.form} showLabel value={mode} options={[{ value: "sop", label: "SOP" }, { value: "pos", label: "POS" }]} onChange={(v) => { setMode(v); setSol(0); }} />
        <Select label={t.notation} size="sm" value={nt} onChange={(v) => setNt(v as Notation)} options={[{ value: "prime", label: "A'B + C" }, { value: "math", label: "¬A∧B ∨ C" }, { value: "code", label: "!A & B | C" }]} containerClassName="w-40" />
        <Select label={t.example} size="sm" value="" placeholder={t.pickExample} onChange={(v) => loadExample(+v)} options={EXAMPLES.map((e, i) => ({ value: String(i), label: `${e.n} ${t.varsShort}: Σm(${e.m.length > 22 ? e.m.slice(0, 22) + "..." : e.m})` }))} containerClassName="w-56" />
      </Controls>

      <Panel className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={t.minterms} hint={fmt(t.listHint, { max: (1 << n) - 1 })}>
            <Input value={mText} dir="ltr" aria-label={t.minterms} onChange={(e) => { setMText(e.target.value); applyLists(e.target.value, dText); }} />
          </Field>
          <Field label={t.dontCares}>
            <Input value={dText} dir="ltr" aria-label={t.dontCares} onChange={(e) => { setDText(e.target.value); applyLists(mText, e.target.value); }} />
          </Field>
          <Field label={t.varNames} hint={t.varNamesHint}>
            <Input value={varText} dir="ltr" aria-label={t.varNames} onChange={(e) => setVarText(e.target.value)} />
          </Field>
        </div>
        <ErrorText msg={listErr} />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => fill(0)}>{t.all0}</Button>
          <Button size="sm" variant="secondary" onClick={() => fill(1)}>{t.all1}</Button>
          <Button size="sm" variant="secondary" onClick={() => { const cs = cells.map((v) => (v === 2 ? 2 : 1 - v)) as Cell[]; setAll(cs); syncText(cs); }}>{t.invert}</Button>
          <Check label={t.showIdx} v={showIdx} set={setShowIdx} />
          <span className="text-xs text-text-tertiary">{t.clickHint}</span>
        </div>
      </Panel>

      <Panel>
        <H end={<ExportButtons target={svgRef} name={`kmap-${n}var`} />}>{t.map}</H>
        <div className="mx-auto" style={{ maxWidth: W * 1.25 }} dir="ltr">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${SH}`} className="block h-auto w-full select-none" aria-label={t.map}>
            {maps}
          </svg>
        </div>
        {q.solutions.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{fmt(t.nSolutions, { n: q.solutions.length })}</span>
            {q.solutions.map((_, i) => (
              <Button key={i} size="sm" variant={i === solIdx ? "primary" : "secondary"} onClick={() => setSol(i)}>
                {i + 1}
              </Button>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-1.5">
          {groups.map((g, gi) => (
            <div key={gi} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: HUES[gi % HUES.length] }} aria-hidden="true" />
              <Mono>{mode === "sop" ? termStr(g, vars, nt) : clauseStr(g, vars, nt)}</Mono>
              <span className="font-mono text-xs text-text-tertiary" dir="ltr">{pattern(g, n)}</span>
              <span className="text-xs text-text-tertiary" dir="ltr">
                {mode === "sop" ? "m" : "M"}({(mode === "sop" ? ones : res.zeros).filter((x) => covers(g, x)).join(", ")})
              </span>
              <span className="text-xs text-text-tertiary">{fmt(t.literals, { n: literalCount(g, n) })}</span>
              {q.essential.includes(q.primes.indexOf(g)) && <Badge variant="brand">{t.essential}</Badge>}
            </div>
          ))}
        </div>
      </Panel>

      <Panel className="space-y-4">
        <div>
          <H end={<CopyButton text={groupsText} c={c} />}>{mode === "sop" ? t.minSop : t.minPos}</H>
          <p className="rounded-xl bg-surface-section px-3 py-2 text-lg">
            <Mono className="text-base">F = {groupsText}</Mono>
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="label">{fmt(t.allSop, { n: sopTexts.length })}</p>
            <ul className="space-y-1">
              {sopTexts.map((s, i) => (
                <li key={i}><Mono>F = {s}</Mono></li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label">{fmt(t.allPos, { n: posTexts.length })}</p>
            <ul className="space-y-1">
              {posTexts.map((s, i) => (
                <li key={i}><Mono>F = {s}</Mono></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="space-y-1">
          <p className="label">{t.canonical}</p>
          <div><Mono>{canonical}</Mono></div>
          <div><Mono>{canonicalPos}</Mono></div>
        </div>
        {q.truncated && <p className="text-sm text-semantic-warning">{t.truncated}</p>}
      </Panel>
    </div>
  );
}
