"use client";
// Statistics: descriptive stats with a histogram and box plot, plus regression on x,y pairs.
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { CopyButton, fmt, Segmented, Stat, Stats } from "../kit";
import { useCalc } from "./ctx";
import { fmtNum } from "./format";
import { parseNumbers, parsePairs, polyEval, polyFit, rSquared, summarize, type Summary } from "./numeric";
import { loadPart, savePart } from "./store";
import { Tex } from "./Tex";

type Model = "linear" | "poly" | "exp" | "log" | "power";
type SState = { tab: "describe" | "regress"; data: string; pairs: string; model: Model; degree: number; bins: number; predict: string };
const DEFAULT: SState = {
  tab: "describe",
  data: "12, 15, 17, 18, 18, 19, 21, 22, 22, 22, 24, 25, 27, 29, 31, 45",
  pairs: "1, 2.1\n2, 3.9\n3, 6.2\n4, 7.8\n5, 10.1\n6, 12.2\n7, 13.8",
  model: "linear",
  degree: 2,
  bins: 0,
  predict: "",
};

export function StatsPanel({ intake }: { intake?: { text: string; n: number } }) {
  const { t } = useCalc();
  const [st, setSt] = useState<SState>(DEFAULT);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setSt(loadPart("stats", DEFAULT));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) savePart("stats", st);
  }, [st, loaded]);
  // Text handed over from elsewhere (paste on the home page).
  useEffect(() => {
    if (intake?.text) setSt((s) => ({ ...s, tab: "describe", data: intake.text }));
  }, [intake]);
  const set = (p: Partial<SState>) => setSt((s) => ({ ...s, ...p }));

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
      <Segmented
        value={st.tab}
        onChange={(tab) => set({ tab })}
        label={t.statsTab}
        options={[
          { value: "describe", label: t.statsDescribe },
          { value: "regress", label: t.statsRegress },
        ]}
      />
      {st.tab === "describe" ? <Describe st={st} set={set} /> : <Regress st={st} set={set} />}
      <p className="text-[11.5px] text-text-tertiary">{t.statsNote}</p>
    </div>
  );
}

function Describe({ st, set }: { st: SState; set: (p: Partial<SState>) => void }) {
  const { t, c } = useCalc();
  const parsed = useMemo(() => parseNumbers(st.data), [st.data]);
  const s = useMemo(() => summarize(parsed.values), [parsed]);
  const f = (x: number) => fmtNum(x, 8);
  const report = s
    ? [
        [t.st_n, String(s.n)],
        [t.st_sum, f(s.sum)],
        [t.st_mean, f(s.mean)],
        [t.st_median, f(s.median)],
        [t.st_mode, s.modes.length ? s.modes.map(f).join(", ") : t.noMode],
        [t.st_min, f(s.min)],
        [t.st_max, f(s.max)],
        [t.st_range, f(s.range)],
        [t.st_q1, f(s.q1)],
        [t.st_q3, f(s.q3)],
        [t.st_iqr, f(s.iqr)],
        [t.st_sdS, f(s.sdS)],
        [t.st_sdP, f(s.sdP)],
        [t.st_varS, f(s.varS)],
        [t.st_varP, f(s.varP)],
        [t.st_sem, f(s.sem)],
        [t.st_geo, isNaN(s.geo) ? "-" : f(s.geo)],
        [t.st_harm, isNaN(s.harm) ? "-" : f(s.harm)],
        [t.st_skew, isNaN(s.skew) ? "-" : f(s.skew)],
        [t.st_outliers, s.outliers.length ? s.outliers.map(f).join(", ") : t.none],
      ]
    : [];
  return (
    <div className="space-y-4">
      <Textarea label={t.dataLabel} value={st.data} onChange={(e) => set({ data: e.target.value })} rows={4} className="font-mono" dir="ltr" placeholder={t.dataPlaceholder} spellCheck={false} />
      {parsed.bad.length > 0 && <p className="text-[12px] text-semantic-warning">{fmt(t.ignoredTokens, { n: parsed.bad.length, list: parsed.bad.slice(0, 5).join(" ") })}</p>}
      {s ? (
        <>
          <Stats>
            <Stat label={t.st_n} value={s.n} />
            <Stat label={t.st_mean} value={f(s.mean)} />
            <Stat label={t.st_median} value={f(s.median)} />
            <Stat label={t.st_sdS} value={f(s.sdS)} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-border bg-surface-card">
              <table className="w-full text-[13px]">
                <tbody>
                  {report.map(([k, v]) => (
                    <tr key={k} className="border-b border-border/60 last:border-0">
                      <th scope="row" className="px-3 py-1.5 text-start font-normal text-text-secondary">
                        {k}
                      </th>
                      <td className="px-3 py-1.5 text-end font-mono text-text-primary" dir="ltr">
                        {v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-border p-2">
                <CopyButton text={report.map(([k, v]) => `${k}: ${v}`).join("\n")} c={c} />
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface-card p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold text-text-secondary">{t.histogram}</h3>
                </div>
                <Histogram data={parsed.values} bins={st.bins} />
                <Slider label={t.bins} value={st.bins} min={0} max={50} step={1} onChange={(v) => set({ bins: v })} showValue formatValue={(v) => (v === 0 ? t.auto : String(v))} thumbLabel={t.bins} />
              </div>
              <div className="rounded-xl border border-border bg-surface-card p-3">
                <h3 className="mb-2 text-[13px] font-semibold text-text-secondary">{t.boxPlot}</h3>
                <BoxPlot s={s} data={parsed.values} />
              </div>
            </div>
          </div>
        </>
      ) : (
        <p className="text-[13px] text-text-tertiary">{t.noData}</p>
      )}
    </div>
  );
}

function Histogram({ data, bins }: { data: number[]; bins: number }) {
  const { t } = useCalc();
  const W = 420;
  const H = 180;
  const n = data.length;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const k = bins || Math.max(1, Math.ceil(Math.log2(n) + 1));
  const width = max === min ? 1 : (max - min) / k;
  const counts = new Array(k).fill(0);
  for (const x of data) counts[Math.min(k - 1, Math.floor((x - min) / width))]++;
  const top = Math.max(...counts, 1);
  const bw = (W - 30) / k;
  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full" role="img" aria-label={t.histogram} direction="ltr">
      <line x1={28} y1={H} x2={W} y2={H} className="stroke-border" />
      {counts.map((cnt, i) => {
        const h = (cnt / top) * (H - 12);
        return (
          <g key={i}>
            <rect x={30 + i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} className="fill-brand-primary/80" rx={2}>
              <title>{`${fmtNum(min + i * width, 5)} - ${fmtNum(min + (i + 1) * width, 5)}: ${cnt}`}</title>
            </rect>
          </g>
        );
      })}
      <text x={26} y={14} textAnchor="end" className="fill-text-tertiary text-[10px]">
        {top}
      </text>
      <text x={30} y={H + 16} className="fill-text-tertiary text-[10px]">
        {fmtNum(min, 5)}
      </text>
      <text x={W} y={H + 16} textAnchor="end" className="fill-text-tertiary text-[10px]">
        {fmtNum(max, 5)}
      </text>
    </svg>
  );
}

function BoxPlot({ s, data }: { s: Summary; data: number[] }) {
  const { t } = useCalc();
  const W = 420;
  const lo = Math.min(s.min, s.lowFence);
  const hi = Math.max(s.max, s.highFence);
  const pad = (hi - lo) * 0.05 || 1;
  const a = lo - pad;
  const b = hi + pad;
  const X = (x: number) => 10 + ((x - a) / (b - a)) * (W - 20);
  const inside = data.filter((x) => x >= s.lowFence && x <= s.highFence);
  const wl = Math.min(...inside);
  const wh = Math.max(...inside);
  return (
    <svg viewBox={`0 0 ${W} 90`} className="h-auto w-full" role="img" aria-label={t.boxPlot} direction="ltr">
      <line x1={X(wl)} y1={35} x2={X(s.q1)} y2={35} className="stroke-text-secondary" strokeWidth={1.5} />
      <line x1={X(s.q3)} y1={35} x2={X(wh)} y2={35} className="stroke-text-secondary" strokeWidth={1.5} />
      <line x1={X(wl)} y1={25} x2={X(wl)} y2={45} className="stroke-text-secondary" strokeWidth={1.5} />
      <line x1={X(wh)} y1={25} x2={X(wh)} y2={45} className="stroke-text-secondary" strokeWidth={1.5} />
      <rect x={X(s.q1)} y={18} width={Math.max(1, X(s.q3) - X(s.q1))} height={34} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={1.5} rx={3} />
      <line x1={X(s.median)} y1={18} x2={X(s.median)} y2={52} className="stroke-brand-primary" strokeWidth={2.5} />
      <circle cx={X(s.mean)} cy={35} r={3} className="fill-text-primary">
        <title>{`${t.st_mean}: ${fmtNum(s.mean)}`}</title>
      </circle>
      {s.outliers.map((x, i) => (
        <circle key={i} cx={X(x)} cy={35} r={3.5} className="fill-none stroke-semantic-error" strokeWidth={1.5}>
          <title>{fmtNum(x)}</title>
        </circle>
      ))}
      {[
        [wl, t.st_min],
        [s.q1, "Q1"],
        [s.median, t.st_median],
        [s.q3, "Q3"],
        [wh, t.st_max],
      ].map(([x, l], i) => (
        <text key={i} x={X(x as number)} y={i % 2 ? 80 : 68} textAnchor="middle" className="fill-text-tertiary text-[10px]">
          {fmtNum(x as number, 5)}
        </text>
      ))}
    </svg>
  );
}

function Regress({ st, set }: { st: SState; set: (p: Partial<SState>) => void }) {
  const { t, c } = useCalc();
  const pairs = useMemo(() => parsePairs(st.pairs), [st.pairs]);
  const fit = useMemo(() => {
    const { xs, ys } = pairs;
    if (xs.length < 2) return { error: t.needTwoPoints };
    try {
      let f: (x: number) => number;
      let tex: string;
      let text: string;
      const n4 = (x: number) => fmtNum(x, 6);
      const sgn = (x: number) => (x < 0 ? ` - ${n4(-x)}` : ` + ${n4(x)}`);
      if (st.model === "linear" || st.model === "poly") {
        const deg = st.model === "linear" ? 1 : Math.max(2, Math.min(8, st.degree));
        if (xs.length <= deg) return { error: fmt(t.needMorePoints, { n: deg + 1 }) };
        const co = polyFit(xs, ys, deg);
        f = (x) => polyEval(co, x);
        const terms = co.map((a, k) => ({ a, k })).reverse();
        text = "y = " + terms.map(({ a, k }, i) => `${i ? sgn(a) : n4(a)}${k ? (k === 1 ? "x" : `x^${k}`) : ""}`).join("");
        tex = text.replace(/\^(\d+)/g, "^{$1}");
      } else if (st.model === "exp") {
        if (ys.some((y) => y <= 0)) return { error: t.needPositiveY };
        const co = polyFit(xs, ys.map(Math.log), 1);
        const A = Math.exp(co[0]);
        const B = co[1];
        f = (x) => A * Math.exp(B * x);
        text = `y = ${n4(A)} e^(${n4(B)}x)`;
        tex = `y = ${n4(A)}\\,e^{${n4(B)}x}`;
      } else if (st.model === "log") {
        if (xs.some((x) => x <= 0)) return { error: t.needPositiveX };
        const co = polyFit(xs.map(Math.log), ys, 1);
        f = (x) => co[0] + co[1] * Math.log(x);
        text = `y = ${n4(co[0])}${sgn(co[1])} ln(x)`;
        tex = `y = ${n4(co[0])}${sgn(co[1])}\\ln x`;
      } else {
        if (xs.some((x) => x <= 0) || ys.some((y) => y <= 0)) return { error: t.needPositiveXY };
        const co = polyFit(xs.map(Math.log), ys.map(Math.log), 1);
        const A = Math.exp(co[0]);
        f = (x) => A * Math.pow(x, co[1]);
        text = `y = ${n4(A)} x^${n4(co[1])}`;
        tex = `y = ${n4(A)}\\,x^{${n4(co[1])}}`;
      }
      const r2 = rSquared(ys, xs.map(f));
      const mx = xs.reduce((a, x) => a + x, 0) / xs.length;
      const my = ys.reduce((a, y) => a + y, 0) / ys.length;
      let sxy = 0,
        sxx = 0,
        syy = 0;
      xs.forEach((x, i) => {
        sxy += (x - mx) * (ys[i] - my);
        sxx += (x - mx) ** 2;
        syy += (ys[i] - my) ** 2;
      });
      const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
      return { f, tex, text, r2, r };
    } catch {
      return { error: t.fitFailed };
    }
  }, [pairs, st.model, st.degree, t]);
  const px = Number(st.predict);
  return (
    <div className="space-y-4">
      <Textarea label={t.pairsLabel} value={st.pairs} onChange={(e) => set({ pairs: e.target.value })} rows={6} className="font-mono" dir="ltr" placeholder="1, 2.5" spellCheck={false} />
      {pairs.bad > 0 && <p className="text-[12px] text-semantic-warning">{fmt(t.ignoredLines, { n: pairs.bad })}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t.model}
          value={st.model}
          onChange={(v) => set({ model: v as Model })}
          options={(["linear", "poly", "exp", "log", "power"] as Model[]).map((v) => ({ value: v, label: t["model_" + v] }))}
          containerClassName="w-full sm:w-56"
        />
        {st.model === "poly" && <Slider label={t.degree} value={st.degree} min={2} max={8} step={1} onChange={(v) => set({ degree: v })} showValue className="w-48" thumbLabel={t.degree} />}
      </div>
      {"error" in fit ? (
        <p className="text-[13px] text-semantic-error">{fit.error}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-border bg-surface-card p-3 text-[16px]" dir="ltr">
              <Tex tex={fit.tex} fallback={fit.text} />
            </div>
            <Stats>
              <Stat label="R²" value={fmtNum(fit.r2, 6)} />
              <Stat label={t.correlation} value={isNaN(fit.r) ? "-" : fmtNum(fit.r, 6)} />
              <Stat label={t.points} value={pairs.xs.length} />
            </Stats>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                <span className="label">{t.predictAt}</span>
                <input value={st.predict} onChange={(e) => set({ predict: e.target.value })} className="field h-9 w-32 font-mono" dir="ltr" inputMode="decimal" />
              </label>
              {st.predict.trim() !== "" && isFinite(px) && <span className="pb-2 font-mono text-[14px]">y ≈ {fmtNum(fit.f(px), 8)}</span>}
            </div>
            <CopyButton text={`${fit.text}\nR² = ${fit.r2}`} c={c} />
          </div>
          <div className="rounded-xl border border-border bg-surface-card p-3">
            <Scatter xs={pairs.xs} ys={pairs.ys} f={fit.f} />
          </div>
        </div>
      )}
    </div>
  );
}

function Scatter({ xs, ys, f }: { xs: number[]; ys: number[]; f: (x: number) => number }) {
  const { t } = useCalc();
  const W = 420;
  const H = 260;
  const P = 30;
  let x0 = Math.min(...xs),
    x1 = Math.max(...xs);
  const px = (x1 - x0) * 0.08 || 1;
  x0 -= px;
  x1 += px;
  const curve: [number, number][] = [];
  for (let i = 0; i <= 120; i++) {
    const x = x0 + ((x1 - x0) * i) / 120;
    const y = f(x);
    if (isFinite(y)) curve.push([x, y]);
  }
  const allY = [...ys, ...curve.map((p) => p[1])];
  let y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const py = (y1 - y0) * 0.15 || 1;
  y0 = Math.max(Math.min(...allY), y0 - 3 * py) - py;
  y1 = Math.min(Math.max(...allY), y1 + 3 * py) + py;
  const X = (x: number) => P + ((x - x0) / (x1 - x0)) * (W - P - 8);
  const Y = (y: number) => H - P - ((y - y0) / (y1 - y0)) * (H - P - 8);
  const d = curve
    .filter(([, y]) => y >= y0 && y <= y1)
    .map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`)
    .join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t.scatterPlot} direction="ltr">
      <line x1={P} y1={H - P} x2={W} y2={H - P} className="stroke-border" />
      <line x1={P} y1={0} x2={P} y2={H - P} className="stroke-border" />
      <path d={d} className="fill-none stroke-brand-primary" strokeWidth={2} />
      {xs.map((x, i) => (
        <circle key={i} cx={X(x)} cy={Y(ys[i])} r={3.5} className="fill-text-primary/80">
          <title>{`(${fmtNum(x)}, ${fmtNum(ys[i])})`}</title>
        </circle>
      ))}
      <text x={P} y={H - 10} className="fill-text-tertiary text-[10px]">
        {fmtNum(x0, 4)}
      </text>
      <text x={W - 4} y={H - 10} textAnchor="end" className="fill-text-tertiary text-[10px]">
        {fmtNum(x1, 4)}
      </text>
      <text x={P - 4} y={12} textAnchor="end" className="fill-text-tertiary text-[10px]">
        {fmtNum(y1, 4)}
      </text>
      <text x={P - 4} y={H - P} textAnchor="end" className="fill-text-tertiary text-[10px]">
        {fmtNum(y0, 4)}
      </text>
    </svg>
  );
}
