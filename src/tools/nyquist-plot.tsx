"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Marker, type Pt, type Scales } from "./eng-plot";
import { type C, cabs, cadd, cpolar, cx, fmtC, num } from "./_eng-control-signals/complex";
import { makeG, nyquistCriterion } from "./_eng-control-signals/nyquist";
import { autoRange, isProper, logspace, margins, tfFromState, tfState, type TfState } from "./_eng-control-signals/tf";
import { DataTable, Frac, TfInput, attempt, tfText, type TfExample } from "./_eng-control-signals/ui";

const EXAMPLES: TfExample[] = [
  { key: "type1", state: { expr: "10/(s(s+1)(s+2))" } },
  { key: "stable3", state: { expr: "1/(s(s+1)(s+2))" } },
  { key: "openUnstable", state: { expr: "2/(s-1)" } },
  { key: "third", state: { expr: "100/((s+1)(s+2)(s+3))" } },
  { key: "type2", state: { expr: "(s+1)/(s^2(s+10))" } },
  { key: "lag", state: { expr: "1/(s+1)^2" } },
];

const compress = (g: C): C => {
  const m = cabs(g);
  if (!Number.isFinite(m) || m === 0) return Number.isFinite(m) ? g : cx(NaN, NaN);
  const r = Math.log10(1 + m);
  return cx((g.re / m) * r, (g.im / m) * r);
};

function Arrows({ s, pts, color }: { s: Scales; pts: Pt[]; color: string }) {
  const out = [];
  const idx = [0.25, 0.55].map((f) => Math.floor(f * (pts.length - 1)));
  for (const i of idx) {
    const a = pts[i], b = pts[Math.min(pts.length - 1, i + 3)];
    if (!a || !b || !a.every(Number.isFinite) || !b.every(Number.isFinite)) continue;
    const x1 = s.x(a[0]), y1 = s.y(a[1]), x2 = s.x(b[0]), y2 = s.y(b[1]);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    if (!Number.isFinite(ang) || Math.hypot(x2 - x1, y2 - y1) < 0.5) continue;
    const L = 9;
    const p = (da: number) => `${x2 - L * Math.cos(ang + da)},${y2 - L * Math.sin(ang + da)}`;
    out.push(<polygon key={i} points={`${x2},${y2} ${p(0.45)} ${p(-0.45)}`} fill={color} />);
  }
  return <g>{out}</g>;
}

export default function NyquistPlot({ t, c }: ToolProps) {
  const [st, setSt] = useState<TfState>(tfState("10/(s(s+1)(s+2))", "10", "1 3 2 0", "", "0, -1, -2", "10"));
  const [K, setK] = useState<number | null>(1);
  const [delay, setDelay] = useState<number | null>(0);
  const [comp, setComp] = useState(false);
  const [neg, setNeg] = useState(true);

  const [tf, err] = useMemo(() => attempt(() => tfFromState(st), t), [st, t]);
  const kv = K ?? 1;
  const T = Math.max(0, delay ?? 0);

  const data = useMemo(() => {
    if (!tf) return null;
    if (!isProper(tf)) return { kind: "err" as const, error: t.improper };
    if (T > 0 && tf.num.length >= tf.den.length) return { kind: "err" as const, error: t.delayProper };
    const res = nyquistCriterion(tf, kv, T);
    const G = makeG(tf, kv, T);
    const [lo, hi] = autoRange(tf);
    const ws = logspace(lo / 100, hi * 100, 1500);
    const map = comp ? compress : (g: C) => g;
    const pos: Pt[] = ws.map((w) => {
      const g = map(G(cx(0, w)));
      return [g.re, g.im];
    });
    const negPts: Pt[] = pos.map(([x, y]) => [x, -y] as Pt).reverse();
    // Images of the indentations (only meaningful in the compressed view, where infinity is finite).
    const arcs: Pt[][] = [];
    if (comp)
      for (const w of res.jwPoles) {
        const eps = 1e-3 * Math.max(1, Math.abs(w));
        const a: Pt[] = [];
        for (let i = 0; i <= 60; i++) {
          const th = -Math.PI / 2 + (Math.PI * i) / 60;
          const g = compress(G(cadd(cx(0, w), cpolar(eps, th))));
          a.push([g.re, g.im]);
        }
        arcs.push(a);
      }
    // View box.
    let xDomain: [number, number] | undefined, yDomain: [number, number] | undefined;
    if (!comp) {
      const mags = pos.map(([x, y]) => Math.hypot(x, y)).filter(Number.isFinite).sort((a, b) => a - b);
      const lim = res.jwPoles.length ? Math.max(2, 2 * (mags[Math.floor(mags.length * 0.75)] ?? 1)) : Infinity;
      const inside = [...pos, ...negPts].filter(([x, y]) => Math.hypot(x, y) <= lim);
      const xs = [-1, 0, ...inside.map((p) => p[0])], ys = [0, ...inside.map((p) => p[1])];
      const pad = 0.08 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 0.5);
      xDomain = [Math.min(...xs) - pad, Math.max(...xs) + pad];
      yDomain = [Math.min(...ys) - pad, Math.max(...ys) + pad];
    }
    const mg = T > 0 ? null : margins({ num: tf.num.map((x) => x * kv), den: tf.den });
    const crossings: { w: number; g: C }[] = [];
    for (let i = 1; i < ws.length; i++) {
      const a = G(cx(0, ws[i - 1])), b = G(cx(0, ws[i]));
      if (Number.isFinite(a.im) && Number.isFinite(b.im) && (a.im > 0) !== (b.im > 0) && Math.abs(a.im) + Math.abs(b.im) > 0) {
        let x0 = Math.log10(ws[i - 1]), x1 = Math.log10(ws[i]), fa = a.im;
        for (let k = 0; k < 50; k++) {
          const m = (x0 + x1) / 2, fm = G(cx(0, 10 ** m)).im;
          if ((fm > 0) === (fa > 0)) {
            x0 = m;
            fa = fm;
          } else x1 = m;
        }
        const w = 10 ** ((x0 + x1) / 2), g = G(cx(0, w));
        if (cabs(g) < 1e6 && Math.abs(g.im) < 1e-6 * Math.max(1, Math.abs(g.re))) crossings.push({ w, g });
      }
    }
    return { kind: "ok" as const, res, pos, negPts, arcs, xDomain, yDomain, mg, crossings };
  }, [tf, kv, T, comp, t]);

  const ok = data && data.kind === "ok" ? data : null;
  const through = ok ? ok.res.minDist < 1e-6 : false;
  const summary =
    tf && ok
      ? [
          `G(s) = ${kv !== 1 ? `${num(kv)} · ` : ""}${tfText(tf.num, tf.den)}${T ? ` · e^(-${T}s)` : ""}`,
          `P = ${ok.res.P}, N = ${through ? "-" : ok.res.N}, Z = N + P = ${through ? "-" : ok.res.Z}`,
          `${t.verdict}: ${through ? t.marginal : ok.res.Z === 0 ? t.stable : t.unstable}`,
          `${t.minDist}: ${num(ok.res.minDist)}`,
        ].join("\n")
      : "";

  const critical: Marker = comp ? { x: -Math.log10(2), y: 0, label: "-1", color: "#ef4444" } : { x: -1, y: 0, label: "-1", color: "#ef4444" };

  return (
    <div className="space-y-4">
      <TfInput t={t} value={st} onChange={setSt} examples={EXAMPLES} error={err} />
      <Controls>
        <div className="w-36">
          <NumberField label={t.gainK} value={K} onChange={setK} step={0.5} />
        </div>
        <div className="w-36">
          <NumberField label={t.delay} value={delay} onChange={setDelay} min={0} step={0.1} suffix="s" />
        </div>
        <Check label={t.negFreq} v={neg} set={setNeg} />
        <Check label={t.compressed} v={comp} set={setComp} />
      </Controls>
      {data && data.kind === "err" && <ErrorText msg={data.error} />}
      {tf && ok && (
        <>
          <Stats>
            <Stat label={t.P} value={<span dir="ltr">{ok.res.P}</span>} hint={t.pHint} />
            <Stat label={t.N} value={<span dir="ltr">{through ? "-" : ok.res.N}</span>} hint={t.nHint} />
            <Stat label={t.Z} value={<span dir="ltr">{through ? "-" : ok.res.Z}</span>} hint={t.zHint} />
            <Stat
              label={t.verdict}
              value={<span className={through ? "text-semantic-warning" : ok.res.Z === 0 ? "text-semantic-success" : "text-semantic-error"}>{through ? t.marginal : ok.res.Z === 0 ? t.stable : t.unstable}</span>}
              hint={ok.res.closedRhp !== null && !through ? fmt(t.checkHint, { n: ok.res.closedRhp }) : undefined}
            />
          </Stats>
          <Panel className="space-y-3">
            <Frac num={tf.num.map((x) => x * kv)} den={tf.den} lhs="K·G(s)" />
            <Plot
              equalAspect
              height={440}
              xDomain={ok.xDomain}
              yDomain={ok.yDomain}
              xLabel={comp ? t.reComp : t.re}
              yLabel={comp ? t.imComp : t.im}
              series={[
                { points: ok.pos, label: t.posFreq },
                ...(neg ? [{ points: ok.negPts, label: t.negLabel, dashed: true, color: "#0ea5e9" }] : []),
                ...ok.arcs.map((a, i) => ({ points: a, label: i === 0 ? t.indent : undefined, color: "#a855f7", dashed: true, width: 1.5 })),
                ...(comp ? [{ points: Array.from({ length: 121 }, (_, i) => [Math.log10(2) * Math.cos((i * Math.PI) / 60), Math.log10(2) * Math.sin((i * Math.PI) / 60)] as Pt), label: t.unitCircle, color: "#64748b", dashed: true, width: 1 }] : []),
              ]}
              hLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
              vLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
              markers={[critical, ...(!comp ? ok.crossings.map((x) => ({ x: x.g.re, y: 0, color: "#22c55e", label: num(x.g.re, 3) })) : [])]}
              overlay={(s) => (
                <>
                  <Arrows s={s} pts={ok.pos} color="var(--color-brand-primary)" />
                  {neg && <Arrows s={s} pts={ok.negPts} color="#0ea5e9" />}
                </>
              )}
              exportName="nyquist"
              ariaLabel={t.plot}
            />
            <p className="text-xs text-text-tertiary">{comp ? t.compNote : ok.res.jwPoles.length ? t.jwNote : t.arrowNote}</p>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.realCross}</h2>
              {ok.crossings.length ? (
                <DataTable head={["ω (rad/s)", "K·G(jω)", t.gmCol]} rows={ok.crossings.map((x) => [num(x.w), fmtC(x.g), x.g.re < 0 ? num(-1 / x.g.re) : "-"])} />
              ) : (
                <p className="text-sm text-text-secondary">{t.noCross}</p>
              )}
              {ok.mg && (
                <p className="text-sm text-text-secondary" dir="ltr">
                  GM = {Number.isFinite(ok.mg.gm) ? `${num(ok.mg.gm)} dB` : "∞"} · PM = {Number.isFinite(ok.mg.pm) ? `${num(ok.mg.pm)}°` : "∞"}
                </p>
              )}
            </Panel>
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.how}</h2>
              <p className="text-sm text-text-secondary">{t.howText}</p>
              <p className="text-sm text-text-secondary" dir="ltr">
                {t.minDist}: {num(ok.res.minDist)} (ω = {num(Math.abs(ok.res.minDistW))} rad/s)
              </p>
              {ok.res.jwPoles.length > 0 && (
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {t.jwPoles}: {ok.res.jwPoles.map((w) => (w === 0 ? "0" : `${num(w)}j`)).join(", ")}
                </p>
              )}
              <CopyButton text={summary} c={c} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
