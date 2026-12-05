"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working, parseList } from "./_eng-civil-industrial/ui";
import { type ChartKind, type ChartResult, type ChartSeries, type RuleSet, type Violation, attributeChart, factors, runRules, variablesChart } from "./_eng-civil-industrial/spc";

const EX_VAR = `74.004 74.004 74.010 73.998 73.994
74.009 74.006 73.988 73.998 74.001
74.001 73.995 74.018 74.011 74.008
73.996 74.007 73.984 74.003 73.994
73.980 74.015 74.018 74.017 74.008
74.004 73.987 73.999 74.005 74.003
74.019 74.003 73.973 74.022 73.985
73.986 74.001 74.010 74.019 74.003
74.002 74.008 73.988 73.982 73.999
74.013 74.004 74.013 74.013 73.990
74.001 73.995 74.003 73.998 74.004
74.005 73.990 73.998 73.993 73.993
74.016 74.016 74.001 74.000 73.992
73.988 73.988 73.990 73.996 74.004
74.010 73.975 74.013 73.991 74.005
73.985 74.000 73.999 74.006 73.983
74.036 74.027 74.038 74.030 74.023
73.995 74.006 74.009 74.020 74.024
73.983 74.016 74.011 74.018 73.999
74.001 74.007 73.996 74.016 74.016`;
const EX_IMR = "10.2 9.8 10.1 10.4 9.9 10.0 10.3 9.7 10.1 10.6 10.2 9.9 10.0 10.8 11.4 10.1 9.8 10.2 10.0 10.3";
const EX_P = "8, 100\n8, 100\n10, 120\n4, 80\n5, 100\n8, 100\n9, 100\n9, 120\n6, 80\n5, 100\n8, 100\n5, 100\n23, 120\n7, 80\n10, 100\n9, 100\n10, 100\n9, 120\n12, 80\n10, 100";
const EX_NP = "8 8 9 5 5 8 9 8 7 5 8 5 21 8 10 9 10 8 13 10";
const EX_C = "8 8 4 7 2 4 4 8 5 28 10 8 6 5 2 11 9 12 5 9";
const EX_U = "8, 4\n8, 4\n4, 3\n7, 4\n2, 2\n4, 3\n4, 4\n8, 4\n5, 3\n28, 4\n10, 4\n8, 4\n6, 3\n5, 4\n2, 2\n11, 4\n9, 4\n12, 4\n5, 3\n9, 4";
const EXAMPLES: Record<ChartKind, string> = { "xbar-r": EX_VAR, "xbar-s": EX_VAR, imr: EX_IMR, p: EX_P, np: EX_NP, c: EX_C, u: EX_U };

const RED = "#ef4444";

/** Parse the data box. Variables: one subgroup per line. p/u: "count, size" per line. np/c: list of counts. */
function parse(kind: ChartKind, text: string, npN: number) {
  if (kind === "xbar-r" || kind === "xbar-s") {
    const groups = text
      .split(/\n/)
      .map((l) => parseList(l))
      .filter((g) => g.length);
    return { groups, counts: [] as number[], sizes: [] as number[] };
  }
  if (kind === "imr") return { groups: [parseList(text)], counts: [], sizes: [] };
  if (kind === "np" || kind === "c") {
    const counts = parseList(text);
    return { groups: [], counts, sizes: counts.map(() => npN) };
  }
  const rows = text
    .split(/\n/)
    .map((l) => parseList(l))
    .filter((r) => r.length >= 2);
  return { groups: [], counts: rows.map((r) => r[0]), sizes: rows.map((r) => r[1]) };
}

export default function ControlChart({ t }: ToolProps) {
  const [kind, setKind] = useState<ChartKind>("xbar-r");
  const [text, setText] = useState(EX_VAR);
  const [rules, setRules] = useState<RuleSet>("we");
  const [npN, setNpN] = useState(100);
  const [revise, setRevise] = useState(false);

  const chooseKind = (k: ChartKind) => {
    setKind(k);
    setText(EXAMPLES[k]);
    setRevise(false);
  };

  const parsed = useMemo(() => parse(kind, text, npN), [kind, text, npN]);

  const compute = (keep?: boolean[]): ChartResult | string =>
    kind === "xbar-r" || kind === "xbar-s" || kind === "imr" ? variablesChart(kind, parsed.groups, keep) : attributeChart(kind, parsed.counts, parsed.sizes, keep);

  type Ok = { res: ChartResult; vMain: Violation[]; vDisp: Violation[]; excluded: boolean[] | null };
  const out = useMemo((): Ok | { error: string } => {
    const first = compute();
    if (typeof first === "string") return { error: first };
    let res = first;
    let excluded: boolean[] | null = null;
    if (revise) {
      // Drop points beyond the trial limits (on either chart) and recompute the limits once.
      const beyond = (s?: ChartSeries) => (s ? s.values.map((v, i) => Number.isFinite(v) && (v > s.ucl[i] + 1e-12 || v < s.lcl[i] - 1e-12)) : []);
      const b1 = beyond(first.main), b2 = beyond(first.disp);
      const drop = first.main.values.map((_, i) => b1[i] || (kind !== "imr" && b2[i]) || false);
      if (drop.some(Boolean)) {
        const r2 = compute(drop.map((d) => !d));
        if (typeof r2 !== "string") {
          res = r2;
          excluded = drop;
        }
      }
    }
    const vMain = runRules(res.main, rules);
    const vDisp = res.disp ? runRules(res.disp, "limits") : [];
    return { res, vMain, vDisp, excluded };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, kind, rules, revise]);

  const err = "error" in out ? (t["err_" + out.error] ?? t.err_few) : null;
  const ok: Ok | null = "error" in out ? null : out;

  const kindOpts: { value: ChartKind; label: string }[] = [
    { value: "xbar-r", label: t.kXbarR },
    { value: "xbar-s", label: t.kXbarS },
    { value: "imr", label: t.kImr },
    { value: "p", label: t.kP },
    { value: "np", label: t.kNp },
    { value: "c", label: t.kC },
    { value: "u", label: t.kU },
  ];
  const ruleOpts: { value: RuleSet; label: string }[] = [
    { value: "we", label: t.rulesWE },
    { value: "nelson", label: t.rulesNelson },
    { value: "limits", label: t.rulesLimits },
  ];
  const ruleText = (r: number) => t[(rules === "nelson" ? "nelson" : "we") + r] ?? t.we1;

  const mainLabel: Record<ChartKind, string> = { "xbar-r": "X̄", "xbar-s": "X̄", imr: "X", p: "p", np: "np", c: "c", u: "u" };
  const dispLabel: Record<ChartKind, string> = { "xbar-r": "R", "xbar-s": "S", imr: "MR", p: "", np: "", c: "", u: "" };

  const chart = (s: ChartSeries, label: string, viol: Violation[], name: string, zones: boolean) => {
    const k = s.values.length;
    const xs = s.values.map((_, i) => i + 1);
    const constant = s.ucl.every((v) => Math.abs(v - s.ucl[0]) < 1e-12) && s.lcl.every((v) => Math.abs(v - s.lcl[0]) < 1e-12);
    const step = (arr: number[]): [number, number][] => arr.flatMap((v, i) => [[i + 0.5, v] as [number, number], [i + 1.5, v] as [number, number]]);
    const pts = xs.map((x, i) => [x, s.values[i]] as [number, number]);
    const flagged = new Set(viol.map((v) => v.i));
    const series: Series[] = [
      { points: pts, color: "var(--color-brand-primary)", width: 1.6 },
      { points: pts.filter((_, i) => !flagged.has(i)), dots: true, color: "var(--color-brand-primary)" },
    ];
    if (!constant) {
      series.push({ points: step(s.ucl), color: RED, dashed: true, width: 1.2 }, { points: step(s.lcl), color: RED, dashed: true, width: 1.2 });
    }
    const hLines = [{ value: s.cl, label: `CL ${fmtEng(s.cl)}`, color: "#22c55e", dashed: false }];
    if (constant) hLines.push({ value: s.ucl[0], label: `UCL ${fmtEng(s.ucl[0])}`, color: RED, dashed: true }, { value: s.lcl[0], label: `LCL ${fmtEng(s.lcl[0])}`, color: RED, dashed: true });
    if (constant && zones && s.sigma[0] > 0)
      for (const m of [-2, -1, 1, 2]) {
        const v = s.cl + m * s.sigma[0];
        if (v > s.lcl[0] && v < s.ucl[0]) hLines.push({ value: v, label: "", color: "var(--color-border-hover)", dashed: true });
      }
    return (
      <Plot
        height={260}
        xDomain={[0.5, k + 0.5]}
        series={series}
        hLines={hLines}
        markers={[...flagged].map((i) => ({ x: i + 1, y: s.values[i], color: RED }))}
        xLabel={t.sampleNo}
        yLabel={label}
        exportName={name}
        legend={false}
        xTickFormat={(v) => (Number.isInteger(v) ? String(v) : "")}
      />
    );
  };

  const working = useMemo(() => {
    if (!ok) return [] as string[];
    const r = ok.res, I = r.info, n = (v: number) => fmtEng(v, 5);
    const L: string[] = [];
    if (ok.excluded) L.push(fmt(t.revisedNote, { n: ok.excluded.filter(Boolean).length }));
    if (kind === "xbar-r") {
      L.push(`# ${fmt(t.factorsFor, { n: r.n ?? 0 })}`, `A2 = 3/(d2·√n) = ${n(I.A2)}   D3 = ${n(I.D3)}   D4 = ${n(I.D4)}   d2 = ${n(I.d2)}`);
      L.push("# X̄", `X̿ = ${n(I.xbarbar)}   R̄ = ${n(I.rbar)}`, `UCL = X̿ + A2·R̄ = ${n(I.xbarbar)} + ${n(I.A2)} × ${n(I.rbar)} = ${n(r.main.ucl[0])}`, `LCL = X̿ - A2·R̄ = ${n(r.main.lcl[0])}`);
      L.push("# R", `UCL = D4·R̄ = ${n(r.disp!.ucl[0])}   CL = ${n(I.rbar)}   LCL = D3·R̄ = ${n(r.disp!.lcl[0])}`, `σ̂ = R̄/d2 = ${n(r.sigmaHat!)}`);
    } else if (kind === "xbar-s") {
      L.push(`# ${fmt(t.factorsFor, { n: r.n ?? 0 })}`, `c4 = ${n(I.c4)}   A3 = 3/(c4·√n) = ${n(I.A3)}   B3 = ${n(I.B3)}   B4 = ${n(I.B4)}`);
      L.push("# X̄", `X̿ = ${n(I.xbarbar)}   S̄ = ${n(I.sbar)}`, `UCL = X̿ + A3·S̄ = ${n(r.main.ucl[0])}   LCL = X̿ - A3·S̄ = ${n(r.main.lcl[0])}`);
      L.push("# S", `UCL = B4·S̄ = ${n(r.disp!.ucl[0])}   LCL = B3·S̄ = ${n(r.disp!.lcl[0])}`, `σ̂ = S̄/c4 = ${n(r.sigmaHat!)}`);
    } else if (kind === "imr") {
      L.push("# X", `X̄ = ${n(I.xbar)}   MR̄ = ${n(I.mrbar)}   σ̂ = MR̄/d2 = MR̄/${n(I.d2)} = ${n(r.sigmaHat!)}`, `UCL, LCL = X̄ ± 3σ̂ = ${n(r.main.ucl[0])}, ${n(r.main.lcl[0])}`);
      L.push("# MR", `UCL = D4·MR̄ = ${n(I.D4)} × ${n(I.mrbar)} = ${n(r.disp!.ucl[0])}   LCL = 0`);
    } else if (kind === "p") {
      L.push(`p̄ = Σd / Σn = ${n(I.pbar)}`, `UCLᵢ, LCLᵢ = p̄ ± 3·√(p̄(1 - p̄)/nᵢ)`, fmt(t.firstSample, { u: n(r.main.ucl[0]), l: n(r.main.lcl[0]) }));
    } else if (kind === "np") {
      L.push(`p̄ = Σd / (k·n) = ${n(I.pbar)}   n·p̄ = ${n(I.npbar)}`, `UCL, LCL = n·p̄ ± 3·√(n·p̄(1 - p̄)) = ${n(r.main.ucl[0])}, ${n(r.main.lcl[0])}`);
    } else if (kind === "c") {
      L.push(`c̄ = ${n(I.cbar)}`, `UCL, LCL = c̄ ± 3·√c̄ = ${n(r.main.ucl[0])}, ${n(r.main.lcl[0])}`);
    } else {
      L.push(`ū = Σc / Σn = ${n(I.ubar)}`, `UCLᵢ, LCLᵢ = ū ± 3·√(ū/nᵢ)`, fmt(t.firstSample, { u: n(r.main.ucl[0]), l: n(r.main.lcl[0]) }));
    }
    L.push(t.lclZero);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, kind, t]);

  const isVar = kind === "xbar-r" || kind === "xbar-s" || kind === "imr";
  const hint = kind === "xbar-r" || kind === "xbar-s" ? t.hintGroups : kind === "imr" ? t.hintImr : kind === "p" ? t.hintP : kind === "u" ? t.hintU : t.hintCounts;
  const constFactors = kind === "xbar-r" || kind === "xbar-s" ? (parsed.groups[0]?.length ?? 0) : 0;
  const f = constFactors >= 2 && constFactors <= 25 ? factors(constFactors) : null;

  const allViol = ok ? [...ok.vMain.map((v) => ({ ...v, chart: mainLabel[kind] })), ...ok.vDisp.map((v) => ({ ...v, chart: dispLabel[kind] }))].sort((a, b) => a.i - b.i) : [];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.chartType} value={kind} onChange={(v) => chooseKind(v as ChartKind)} options={kindOpts} />
        </div>
        <Segmented value={rules} onChange={setRules} options={ruleOpts} label={t.rules} showLabel />
        {kind === "np" && <NumIn className="w-36" label={t.sampleSize} value={npN} onChange={setNpN} min={1} />}
        <Check label={t.revise} v={revise} set={setRevise} />
      </Controls>

      <Panel className="space-y-2">
        <label className="text-sm font-medium text-text-primary" htmlFor="cc-data">
          {t.data}
        </label>
        <textarea id="cc-data" className="code-field min-h-48" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        <p className="text-xs text-text-tertiary">{hint}</p>
      </Panel>

      <ErrorText msg={err} />

      {ok && (
        <>
          <Stats>
            <Stat label={`CL (${mainLabel[kind]})`} value={fmtEng(ok.res.main.cl, 5)} />
            <Stat label="UCL" value={ok.res.main.ucl.every((v) => v === ok.res.main.ucl[0]) ? fmtEng(ok.res.main.ucl[0], 5) : t.varies} />
            <Stat label="LCL" value={ok.res.main.lcl.every((v) => v === ok.res.main.lcl[0]) ? fmtEng(ok.res.main.lcl[0], 5) : t.varies} />
            {ok.res.sigmaHat !== undefined && <Stat label={t.sigmaHat} value={fmtEng(ok.res.sigmaHat, 4)} />}
            <Stat label={t.signals} value={String(new Set(allViol.map((v) => v.i)).size)} hint={allViol.length ? t.outOfControl : t.inControl} />
          </Stats>

          <Panel className="space-y-1">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.chartOf, { s: mainLabel[kind] })}</h3>
            {chart(ok.res.main, mainLabel[kind], ok.vMain, `${kind}-chart`, rules !== "limits")}
            {ok.res.disp && (
              <>
                <h3 className="pt-2 text-sm font-semibold text-text-primary">{fmt(t.chartOf, { s: dispLabel[kind] })}</h3>
                {chart(ok.res.disp, dispLabel[kind], ok.vDisp, `${dispLabel[kind].toLowerCase()}-chart`, false)}
              </>
            )}
          </Panel>

          <Panel className="space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.violations}</h3>
            {allViol.length ? (
              <ResultTable head={[t.sampleNo, t.chart, t.value, t.rule]} rows={allViol.map((v) => [String(v.i + 1), v.chart, fmtEng((v.chart === mainLabel[kind] ? ok.res.main : ok.res.disp!).values[v.i], 5), ruleText(v.rule)])} />
            ) : (
              <p className="text-sm text-text-secondary">{t.noViolations}</p>
            )}
            {isVar && kind !== "imr" && <p className="text-xs text-text-tertiary">{t.dispRulesNote}</p>}
          </Panel>

          <Working title={t.working} lines={working} />
          {f && (
            <p className="text-xs text-text-tertiary" dir="auto">
              {fmt(t.factorsNote, { n: f.n })} <span dir="ltr">d2 = {f.d2.toFixed(4)}, d3 = {f.d3.toFixed(4)}, c4 = {f.c4.toFixed(4)}</span>
            </p>
          )}
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
