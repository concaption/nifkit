"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ChipGroup, Controls, CopyButton, ErrorText, KeyValue, MoreOptions, Panel, PaneHeader, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { SHAPES, UNITS, capacity, convert, inputKeys, nt, shapeById, solveShape, type P, type Shape, type Unit } from "./_kit-calc/geometry";
import { ShapeSvg } from "./_kit-calc/ShapeSvg";
import { Tex } from "./_kit-calc/Tex";
import { SeeAlso } from "./_kit-calc/ui";
import { props as triProps, solveTriangle, type Tri } from "./_math-2/triangle";

type Tab = "2d" | "3d" | "triangle";

/** Parse "1,5" or "1.5" or "1 234.5". */
function num(s: string): number {
  let x = s.trim().replace(/[\s_]/g, "");
  x = x.includes(".") ? x.replace(/,/g, "") : x.replace(",", ".");
  return x ? Number(x) : NaN;
}
const show = (x: number, digits: number) => (Number.isFinite(x) ? String(Number(x.toPrecision(digits))) : "-");

export default function GeometryCalculator({ t, c }: ToolProps) {
  const [tab, setTab] = useState<Tab>("2d");
  const [shapeId, setShapeId] = useState("rectangle");
  const [vals, setVals] = useState<Record<string, string>>({ l: "6", w: "4" });
  const [unit, setUnit] = useState<Unit>("cm");
  const [outUnit, setOutUnit] = useState<Unit | "same">("same");
  const [digits, setDigits] = useState("6");
  const [pick, setPick] = useState(0);

  useUrlState({
    tab: { value: tab, set: (v) => ["2d", "3d", "triangle"].includes(v) && setTab(v as Tab), default: "2d" },
    shape: { value: shapeId, set: (v) => SHAPES.some((s) => s.id === v) && setShapeId(v), default: "rectangle" },
    u: { value: unit, set: (v) => (UNITS as readonly string[]).includes(v) && setUnit(v as Unit), default: "cm" },
    v: {
      value: vals,
      set: setVals,
      format: (o) => Object.entries(o).filter(([, x]) => x.trim()).map(([k, x]) => `${k}:${x.trim()}`).join(",") || null,
      parse: (raw) => Object.fromEntries(raw.split(",").map((p) => p.split(":")).filter((p) => p.length === 2 && /^[\w]+$/.test(p[0]) && p[1].length < 30)),
    },
  });

  const chooseTab = (v: Tab) => {
    setTab(v);
    setPick(0);
    if (v === "triangle") {
      setVals({ a: "5", b: "7", C: "60" });
      return;
    }
    const first = SHAPES.find((s) => s.dim === (v === "2d" ? 2 : 3))!;
    chooseShape(first.id);
  };
  const chooseShape = (id: string) => {
    const s = shapeById(id);
    setShapeId(id);
    setPick(0);
    setVals(Object.fromEntries(s.params.map((p) => [p.key, String(p.def)])));
  };

  const dim = tab === "3d" ? 3 : 2;
  const options = SHAPES.filter((s) => s.dim === dim).map((s) => ({ value: s.id, label: t[`s_${s.id}`] ?? s.id }));
  const shape = shapeById(shapeId);

  return (
    <div className="space-y-4">
      <Segmented
        value={tab}
        onChange={chooseTab}
        label={t.mode}
        options={[
          { value: "2d", label: t.tab2d },
          { value: "3d", label: t.tab3d },
          { value: "triangle", label: t.tabTri },
        ]}
      />
      {tab === "triangle" ? (
        <TriangleSolver t={t} c={c} vals={vals} setVals={setVals} pick={pick} setPick={setPick} digits={Number(digits)} />
      ) : (
        <>
          <ChipGroup label={t.shape} options={options} value={shape.dim === dim ? shapeId : null} onChange={chooseShape} />
          <ShapeSolver t={t} c={c} shape={shape} vals={vals} setVals={setVals} unit={unit} setUnit={setUnit} outUnit={outUnit} setOutUnit={setOutUnit} digits={Number(digits)} setDigits={setDigits} pick={pick} setPick={setPick} />
        </>
      )}
      <SeeAlso label={t.seeAlso} items={[["triangle-calculator", t.l_tri], ["area-calculator", t.l_area], ["volume-calculator", t.l_vol], ["surface-area-calculator", t.l_surf], ["circle-calculator", t.l_circle]]} />
    </div>
  );
}

/* ------------------------------------------------------------- shapes and solids */

function ShapeSolver(props: {
  t: Record<string, string>;
  c: ToolProps["c"];
  shape: Shape;
  vals: Record<string, string>;
  setVals: (f: (o: Record<string, string>) => Record<string, string>) => void;
  unit: Unit;
  setUnit: (u: Unit) => void;
  outUnit: Unit | "same";
  setOutUnit: (u: Unit | "same") => void;
  digits: number;
  setDigits: (d: string) => void;
  pick: number;
  setPick: (n: number) => void;
}) {
  const { t, c, shape, vals, setVals, unit, setUnit, outUnit, setOutUnit, digits, setDigits, pick, setPick } = props;
  const keys = inputKeys(shape);
  const need = shape.params.length;
  const given = keys.filter((k) => (vals[k] ?? "").trim() !== "");
  const bad = given.filter((k) => !Number.isFinite(num(vals[k])));
  const label = (k: string) => t[`p_${shape.id}_${k}`] ?? t[`p_${k}`] ?? t[`m_${k}`] ?? k;
  const sym = (k: string) => shape.params.find((p) => p.key === k)?.sym.replace(/_(\d)/, "$1").replace("\\theta", "θ") ?? k;
  const degOf = (k: string) => shape.params.find((p) => p.key === k)?.deg ?? shape.measures.find((m) => m.key === k)?.deg ?? 1;

  const res = useMemo(() => {
    if (bad.length || given.length !== need) return null;
    const known: Record<string, number> = {};
    for (const k of given) known[k] = num(vals[k]);
    return solveShape(shape, known);
  }, [shape, vals, bad.length, given.length, need]); // eslint-disable-line react-hooks/exhaustive-deps

  const sol = res?.sols[Math.min(pick, (res?.sols.length ?? 1) - 1)];
  const p: P | null = sol?.params ?? null;
  const ou: Unit = outUnit === "same" ? unit : outUnit;
  const unitLabel = (deg: number, u: Unit) => (deg === 0 ? "°" : deg === 1 ? ` ${u}` : ` ${u}${deg === 2 ? "²" : "³"}`);
  const val = (k: string, x: number) => {
    const d = degOf(k);
    return `${show(d === 0 ? x : convert(x, d, unit, ou), digits)}${unitLabel(d, ou)}`;
  };
  const main = shape.measures[0];

  const errMsg =
    bad.length > 0
      ? t.e_number
      : given.length > need
        ? fmt(t.e_tooMany, { n: need, k: given.length })
        : given.length < need
          ? fmt(t.e_tooFew, { n: need, k: given.length })
          : res?.error
            ? (t[`e_${res.error}`] ?? t.e_none)
            : null;

  const allRows = p
    ? [
        ...shape.params.map((q) => ({ k: q.key, v: p[q.key], given: given.includes(q.key), approx: false })),
        ...shape.measures.map((m) => ({ k: m.key, v: m.f(p), given: given.includes(m.key), approx: m.approx })),
      ]
    : [];
  const copyText = allRows.map((r) => `${label(r.k)}: ${val(r.k, r.v)}`).join("\n");

  return (
    <>
      <Controls>
        <Select label={t.unit} value={unit} onChange={(v) => setUnit(v as Unit)} options={UNITS.map((u) => ({ value: u, label: u }))} containerClassName="w-28" />
        <Button variant="ghost" size="sm" onClick={() => setVals(() => ({}))}>
          {t.clearAll}
        </Button>
      </Controls>
      <Panel className="space-y-3">
        <p className="text-sm text-text-secondary">{fmt(need === 1 ? t.enterOne : t.enterN, { n: need })}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {keys.map((k) => {
            const isGiven = given.includes(k);
            const computed = p && !isGiven ? (shape.params.some((q) => q.key === k) ? p[k] : shape.measures.find((m) => m.key === k)!.f(p)) : null;
            const d = degOf(k);
            return (
              <div key={k} className="relative">
                <Input
                  label={label(k)}
                  value={vals[k] ?? ""}
                  onChange={(e) => {
                    setPick(0);
                    setVals((o) => ({ ...o, [k]: e.target.value }));
                  }}
                  inputMode="decimal"
                  dir="ltr"
                  placeholder={computed != null ? show(computed, digits) : ""}
                  className={cn(isGiven && "border-brand-primary", bad.includes(k) && "border-semantic-error")}
                  aria-describedby={`u-${k}`}
                />
                <span id={`u-${k}`} className="pointer-events-none absolute end-3 bottom-2.5 text-xs text-text-tertiary">
                  {d === 0 ? "°" : d === 1 ? unit : `${unit}${d === 2 ? "²" : "³"}`}
                </span>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-text-tertiary">{t.inputHint}</p>
      </Panel>
      <ErrorText msg={errMsg} />
      {res && res.sols.length > 1 && (
        <div className="space-y-2">
          <p className="text-sm text-text-secondary">{t.twoFit}</p>
          <Segmented value={String(pick)} onChange={(x) => setPick(Number(x))} label={t.solution} options={res.sols.map((_, i) => ({ value: String(i), label: fmt(t.solutionN, { n: i + 1 }) }))} />
        </div>
      )}
      {p && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <ResultHero label={t[`m_${main.key}`]} value={val(main.key, main.f(p))} live action={<CopyButton text={show(convert(main.f(p), main.deg, unit, ou), digits)} c={c} />} sub={shape.dim === 3 && main.key === "volume" ? capacityLine(t, main.f(p), unit, digits) : undefined} />
              <Panel>
                <PaneHeader label={t.allValues}>
                  <CopyButton text={copyText} c={c} label={t.copyAll} />
                </PaneHeader>
                <KeyValue
                  items={allRows.map((r) => ({
                    label: (
                      <span>
                        {label(r.k)}
                        {r.given && <span className="ms-1.5 rounded bg-brand-primary-light px-1.5 text-[11px] text-brand-primary">{t.given}</span>}
                        {!!r.approx && <span className="ms-1.5 text-[11px] text-text-tertiary">{t.approx}</span>}
                      </span>
                    ),
                    value: val(r.k, r.v),
                    mono: true,
                  }))}
                />
              </Panel>
            </div>
            <Panel className="flex items-center justify-center">
              <ShapeSvg id={shape.id} params={p} sym={sym} label={fmt(t.diagram, { shape: t[`s_${shape.id}`] ?? shape.id })} />
            </Panel>
          </div>
          <MoreOptions c={c} more={t.moreUnits} fewer={t.fewerUnits}>
            <Select label={t.showIn} value={outUnit} onChange={(v) => setOutUnit(v as Unit | "same")} options={[{ value: "same", label: t.sameUnit }, ...UNITS.map((u) => ({ value: u, label: u }))]} containerClassName="w-40" />
            <Select label={t.precision} value={String(digits)} onChange={setDigits} options={["4", "6", "8", "10", "12"].map((d) => ({ value: d, label: fmt(t.sig, { n: d }) }))} containerClassName="w-44" />
          </MoreOptions>
          <ShapeSteps t={t} shape={shape} p={p} given={given} vals={vals} numeric={!!sol?.numeric} label={label} />
        </>
      )}
    </>
  );
}

function capacityLine(t: Record<string, string>, v: number, unit: Unit, digits: number) {
  const { litres, usGallons } = capacity(v, unit);
  return fmt(t.capacity, { l: show(litres, digits), g: show(usGallons, digits) });
}

function ShapeSteps({ t, shape, p, given, vals, numeric, label }: { t: Record<string, string>; shape: Shape; p: P; given: string[]; vals: Record<string, string>; numeric: boolean; label: (k: string) => string }) {
  const givenMeasures = shape.measures.filter((m) => given.includes(m.key));
  const freeParams = shape.params.filter((q) => !given.includes(q.key));
  const lhs = (tex: string) => tex.split("=")[0].replace("\\approx", "").trim();
  return (
    <Panel className="space-y-3">
      <PaneHeader label={t.steps} />
      <ol className="space-y-3 text-sm text-text-primary">
        {given.length > 0 && (
          <li className="space-y-1">
            <p className="text-text-secondary">{t.stepGiven}</p>
            <Tex
              display
              tex={given
                .map((k) => {
                  const q = shape.params.find((x) => x.key === k);
                  const m = shape.measures.find((x) => x.key === k);
                  return `${q ? q.sym : lhs(m!.tex)} = ${nt(num(vals[k]))}`;
                })
                .join(",\\quad ")}
            />
          </li>
        )}
        {givenMeasures.length > 0 && freeParams.length > 0 && (
          <li className="space-y-1">
            <p className="text-text-secondary">{numeric ? fmt(t.stepSolveN, { list: freeParams.map((q) => label(q.key).toLowerCase()).join(", ") }) : t.stepSolve1}</p>
            {givenMeasures.map((m) => (
              <Tex key={m.key} display tex={`${m.tex.split(",")[0]} = ${nt(num(vals[m.key]))}`} />
            ))}
            <Tex display tex={`\\Rightarrow\\ ${freeParams.map((q) => `${q.sym} = ${nt(p[q.key])}`).join(",\\ ")}`} />
          </li>
        )}
        {shape.measures
          .filter((m) => !given.includes(m.key))
          .map((m) => (
            <li key={m.key} className="space-y-1">
              <p className="text-text-secondary">{label(m.key)}</p>
              <Tex display tex={m.tex} />
              <Tex display tex={`${lhs(m.tex)} ${m.approx ? "\\approx" : "="} ${m.sub(p).includes("=") ? `\\ldots\\ (${m.sub(p)})` : m.sub(p)} ${m.approx ? "\\approx" : "="} ${nt(m.f(p))}`} />
            </li>
          ))}
      </ol>
    </Panel>
  );
}

/* ------------------------------------------------------------- triangle */

const TKEYS = ["a", "b", "c", "A", "B", "C"] as const;

function triTex(sol: Tri, given: string[]): string[] {
  const s = sol.s,
    A = sol.A.map((r) => (r * 180) / Math.PI);
  const N = ["a", "b", "c"],
    AN = ["A", "B", "C"];
  const d = (x: number) => `${nt(x)}^\\circ`;
  const out: string[] = [];
  const gs = [0, 1, 2].filter((i) => given.includes(N[i]));
  const ga = [0, 1, 2].filter((i) => given.includes(AN[i]));
  if (sol.method === "SSS") {
    for (const i of [0, 1]) {
      const [j, k] = [(i + 1) % 3, (i + 2) % 3];
      out.push(`\\cos ${AN[i]} = \\frac{${N[j]}^2 + ${N[k]}^2 - ${N[i]}^2}{2${N[j]}${N[k]}} = \\frac{${nt(s[j])}^2 + ${nt(s[k])}^2 - ${nt(s[i])}^2}{2 \\times ${nt(s[j])} \\times ${nt(s[k])}} \\Rightarrow ${AN[i]} = ${d(A[i])}`);
    }
    out.push(`C = 180^\\circ - A - B = ${d(A[2])}`);
  } else if (sol.method === "SAS") {
    const k = ga[0];
    const [i, j] = gs;
    out.push(`${N[k]}^2 = ${N[i]}^2 + ${N[j]}^2 - 2${N[i]}${N[j]}\\cos ${AN[k]} \\Rightarrow ${N[k]} = \\sqrt{${nt(s[i])}^2 + ${nt(s[j])}^2 - 2 \\times ${nt(s[i])} \\times ${nt(s[j])} \\cos ${d(A[k])}} = ${nt(s[k])}`);
    out.push(`\\cos ${AN[i]} = \\frac{${N[j]}^2 + ${N[k]}^2 - ${N[i]}^2}{2${N[j]}${N[k]}} \\Rightarrow ${AN[i]} = ${d(A[i])}`);
    out.push(`${AN[j]} = 180^\\circ - ${AN[i]} - ${AN[k]} = ${d(A[j])}`);
  } else if (sol.method === "ASA" || sol.method === "AAS") {
    const m = [0, 1, 2].find((x) => !ga.includes(x))!;
    const i = gs[0];
    out.push(`${AN[m]} = 180^\\circ - ${AN[ga[0]]} - ${AN[ga[1]]} = ${d(A[m])}`);
    for (const j of [0, 1, 2].filter((x) => x !== i)) out.push(`${N[j]} = \\frac{${N[i]} \\sin ${AN[j]}}{\\sin ${AN[i]}} = \\frac{${nt(s[i])} \\sin ${d(A[j])}}{\\sin ${d(A[i])}} = ${nt(s[j])}`);
  } else {
    const known = ga[0];
    const other = gs.find((x) => x !== known)!;
    const third = 3 - known - other;
    out.push(`\\sin ${AN[other]} = \\frac{${N[other]} \\sin ${AN[known]}}{${N[known]}} = \\frac{${nt(s[other])} \\sin ${d(A[known])}}{${nt(s[known])}} \\Rightarrow ${AN[other]} = ${d(A[other])}`);
    out.push(`${AN[third]} = 180^\\circ - ${AN[known]} - ${AN[other]} = ${d(A[third])}`);
    out.push(`${N[third]} = \\frac{${N[known]} \\sin ${AN[third]}}{\\sin ${AN[known]}} = ${nt(s[third])}`);
  }
  return out;
}

function TriangleSolver({ t, c, vals, setVals, pick, setPick, digits }: { t: Record<string, string>; c: ToolProps["c"]; vals: Record<string, string>; setVals: (f: (o: Record<string, string>) => Record<string, string>) => void; pick: number; setPick: (n: number) => void; digits: number }) {
  const v = (k: string) => {
    const s = (vals[k] ?? "").trim();
    return s ? num(s) : null;
  };
  const given = TKEYS.filter((k) => v(k) != null);
  const bad = given.filter((k) => !Number.isFinite(v(k)!));
  const sides = (["a", "b", "c"] as const).map((k) => v(k));
  const angles = (["A", "B", "C"] as const).map((k) => {
    const x = v(k);
    return x == null ? null : (x * Math.PI) / 180;
  });
  const res = bad.length ? { sols: [] as Tri[], error: "number" } : solveTriangle(sides, angles);
  const sol = res.sols[Math.min(pick, res.sols.length - 1)];
  const P = sol ? triProps(sol) : null;
  const presets: [string, Record<string, string>][] = [
    [t.tp_sss, { a: "3", b: "4", c: "5" }],
    [t.tp_sas, { a: "5", b: "7", C: "60" }],
    [t.tp_asa, { A: "40", c: "10", B: "65" }],
    [t.tp_aas, { A: "30", B: "70", a: "8" }],
    [t.tp_ssa, { a: "6", b: "8", A: "35" }],
  ];
  const deg = (r: number) => `${show((r * 180) / Math.PI, digits)}°`;
  return (
    <>
      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TKEYS.map((k) => (
            <Input
              key={k}
              label={k === k.toLowerCase() ? fmt(t.side, { s: k }) : fmt(t.angle, { s: k })}
              value={vals[k] ?? ""}
              onChange={(e) => {
                setPick(0);
                setVals((o) => ({ ...o, [k]: e.target.value }));
              }}
              inputMode="decimal"
              dir="ltr"
              placeholder={sol ? (k === k.toLowerCase() ? show(sol.s["abc".indexOf(k)], digits) : deg(sol.A["ABC".indexOf(k)])) : ""}
              className={cn(given.includes(k) && "border-brand-primary")}
            />
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.triHint}</p>
        <ChipGroup
          label={t.examples}
          onPick={(i) => {
            setPick(0);
            setVals(() => presets[i][1]);
          }}
          options={presets.map(([name], i) => ({ value: i, label: name }))}
          size="sm"
        />
      </Panel>
      <ErrorText msg={res.error ? (t[`te_${res.error}`] ?? t.e_none) : null} />
      {res.sols.length > 1 && (
        <div className="space-y-2">
          <p className="text-sm text-text-secondary">{t.ambiguous}</p>
          <Segmented value={String(pick)} onChange={(x) => setPick(Number(x))} label={t.solution} options={res.sols.map((_, i) => ({ value: String(i), label: fmt(t.solutionN, { n: i + 1 }) }))} />
        </div>
      )}
      {sol && P && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <ResultHero label={t.m_area} value={show(P.area, digits)} sub={`${fmt(t.method, { m: sol.method })} · ${t[`tt_${P.sideType}`]}, ${t[`tt_${P.angleType}`]}`} live action={<CopyButton text={show(P.area, digits)} c={c} />} />
              <KeyValue
                framed
                mono
                items={[
                  ["a, b, c", sol.s.map((x) => show(x, digits)).join(", ")],
                  ["A, B, C", sol.A.map(deg).join(", ")],
                  [t.m_perimeter, show(P.p, digits)],
                  [t.heights, P.h.map((x) => show(x, digits)).join(", ")],
                  [t.medians, P.m.map((x) => show(x, digits)).join(", ")],
                  [t.inradius, show(P.r, digits)],
                  [t.circumradius, show(P.R, digits)],
                ]}
              />
            </div>
            <Panel className="flex items-center justify-center">
              <TriangleSvg tri={sol} label={t.triDiagram} digits={digits} />
            </Panel>
          </div>
          <Panel className="space-y-3">
            <PaneHeader label={fmt(t.stepsMethod, { m: sol.method })} />
            <ol className="space-y-2">
              {triTex(sol, given).map((s, i) => (
                <li key={i}>
                  <Tex display tex={s} />
                </li>
              ))}
              <li>
                <p className="text-sm text-text-secondary">{t.heron}</p>
                <Tex display tex={`s = \\frac{a + b + c}{2} = ${nt(P.sp)},\\quad \\text{Area} = \\sqrt{s(s-a)(s-b)(s-c)} = ${nt(P.area)}`} />
              </li>
            </ol>
          </Panel>
        </>
      )}
    </>
  );
}

function TriangleSvg({ tri, label, digits }: { tri: Tri; label: string; digits: number }) {
  const [, b, cc] = tri.s;
  const A = tri.A[0];
  const pts: [number, number][] = [
    [0, 0],
    [cc, 0],
    [b * Math.cos(A), b * Math.sin(A)],
  ];
  const W = 360,
    H = 240,
    pad = 36;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const s = Math.min((W - 2 * pad) / (Math.max(...xs) - Math.min(...xs) || 1), (H - 2 * pad) / (Math.max(...ys) - Math.min(...ys) || 1));
  const ox = (W - (Math.max(...xs) - Math.min(...xs)) * s) / 2 - Math.min(...xs) * s;
  const oy = (H - (Math.max(...ys) - Math.min(...ys)) * s) / 2;
  const P = pts.map(([x, y]) => [ox + x * s, H - oy - y * s] as [number, number]);
  const cen = [(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3];
  const away = (p: [number, number], d: number) => {
    const vx = p[0] - cen[0],
      vy = p[1] - cen[1];
    const l = Math.hypot(vx, vy) || 1;
    return [p[0] + (vx / l) * d, p[1] + (vy / l) * d];
  };
  const mid = (i: number, j: number): [number, number] => [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2];
  const side = [mid(1, 2), mid(0, 2), mid(0, 1)];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[440px]" role="img" aria-label={label} style={{ direction: "ltr" }}>
      <polygon points={P.map((p) => p.join(",")).join(" ")} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={2} strokeLinejoin="round" />
      {P.map((p, i) => {
        const q = away(p, 16);
        return (
          <g key={i}>
            <text x={q[0]} y={q[1] + 4} textAnchor="middle" className="fill-text-primary text-[13px] font-semibold">
              {"ABC"[i]}
            </text>
            <text x={p[0] + (cen[0] - p[0]) * 0.3} y={p[1] + (cen[1] - p[1]) * 0.3 + 4} textAnchor="middle" className="fill-text-secondary text-[11px]">
              {show((tri.A[i] * 180) / Math.PI, 4)}°
            </text>
          </g>
        );
      })}
      {side.map((m, i) => {
        const q = away(m, 14);
        return (
          <text key={i} x={q[0]} y={q[1] + 4} textAnchor="middle" className="fill-text-primary text-[12px]">
            {"abc"[i]} = {show(tri.s[i], Math.min(digits, 5))}
          </text>
        );
      })}
    </svg>
  );
}
