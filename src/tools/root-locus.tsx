"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Marker, type Series } from "./eng-plot";
import { cabs, fmtC, num } from "./_eng-control-signals/complex";
import { computeLocus, gainForZeta } from "./_eng-control-signals/locus";
import { closedLoopPoles, tfFromState, tfState, wnZeta, type TfState } from "./_eng-control-signals/tf";
import { ClickLayer, DataTable, Frac, PoleZeroMarks, TfInput, attempt, tfText, type TfExample } from "./_eng-control-signals/ui";

const EXAMPLES: TfExample[] = [
  { key: "three", state: { expr: "1/(s(s+1)(s+2))" } },
  { key: "two", state: { expr: "1/(s(s+2))" } },
  { key: "zero", state: { expr: "(s+2)/(s^2+2s+2)" } },
  { key: "four", state: { expr: "(s+3)/(s(s+1)(s^2+4s+8))" } },
  { key: "pid", state: { expr: "(s+1)^2/(s(s-1)(s+5))" } },
];

export default function RootLocus({ t, c }: ToolProps) {
  const [st, setSt] = useState<TfState>(tfState("1/(s(s+1)(s+2))", "1", "1 3 2 0", "", "0, -1, -2", "1"));
  const [K, setK] = useState<number | null>(1);
  const [zeta, setZeta] = useState<number | null>(null);
  const [showAsym, setShowAsym] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);

  const [tf, err] = useMemo(() => attempt(() => tfFromState(st), t), [st, t]);
  const [L, lErr] = useMemo(() => {
    if (!tf) return [null, null];
    if (tf.num.length > tf.den.length) return [null, t.moreZeros];
    if (tf.den.length < 2) return [null, t.noPoles];
    return attempt(() => computeLocus(tf), t);
  }, [tf, t]);

  const kv = Math.max(0, K ?? 0);
  const cl = useMemo(() => (tf ? closedLoopPoles(tf, kv) : []), [tf, kv]);
  const R = useMemo(() => (L ? Math.max(1, ...L.poles.map(cabs), ...L.zeros.map(cabs)) : 1), [L]);
  const zPts = useMemo(() => (tf && zeta !== null && zeta > 0 && zeta < 1 ? gainForZeta(tf, zeta, R) : []), [tf, zeta, R]);

  const stableRanges = useMemo(() => {
    if (!L) return [] as [number, number][];
    const out: [number, number][] = [];
    let start: number | null = null;
    for (const s of L.samples) {
      const ok = s.roots.every((r) => r.re < -1e-9 * R);
      if (ok && start === null) start = s.K;
      if (!ok && start !== null) {
        out.push([start, s.K]);
        start = null;
      }
    }
    if (start !== null) out.push([start, Infinity]);
    const snap = (k: number) => {
      if (!Number.isFinite(k)) return k;
      const near = L.jw.find((j) => Math.abs(j.K - k) < 0.05 * Math.max(k, 1e-9));
      return near ? near.K : k;
    };
    return out.map(([a, b]) => [snap(a), snap(b)] as [number, number]);
  }, [L, R]);

  if (!tf || !L) {
    return (
      <div className="space-y-4">
        <TfInput t={t} value={st} onChange={setSt} examples={EXAMPLES} error={err ?? lErr} />
      </div>
    );
  }

  const [vx, vy] = [L.view.x, L.view.y];
  const far = 50 * Math.max(vx[1] - vx[0], vy[1] - vy[0]);
  const series: Series[] = L.branches.map((b, i) => ({ points: b, label: i === 0 ? t.locus : undefined, color: "var(--color-brand-primary)", width: 2 }));
  if (showAsym && L.centroid !== null)
    for (const a of L.angles) {
      const r = (a * Math.PI) / 180;
      series.push({ points: [[L.centroid, 0], [L.centroid + far * Math.cos(r), far * Math.sin(r)]], color: "#64748b", dashed: true, width: 1, label: a === L.angles[0] ? t.asymptotes : undefined });
    }
  if (zeta !== null && zeta > 0 && zeta < 1) {
    const th = Math.acos(zeta);
    for (const sg of [1, -1]) series.push({ points: [[0, 0], [-far * Math.cos(th), sg * far * Math.sin(th)]], color: "#a855f7", dashed: true, width: 1, label: sg === 1 ? fmt(t.zetaLine, { z: num(zeta) }) : undefined });
  }
  const markers: Marker[] = [
    ...cl.map((p) => ({ x: p.re, y: p.im, color: "#ef4444" })),
    ...L.breakaway.map((b) => ({ x: b.s.re, y: b.s.im, color: "#22c55e", label: fmt(t.breakLabel, { s: num(b.s.re, 3) }) })),
    ...L.jw.filter((j) => j.w > 0).flatMap((j) => [{ x: 0, y: j.w, color: "#0ea5e9", label: `K=${num(j.K, 3)}` }, { x: 0, y: -j.w, color: "#0ea5e9" }]),
  ];

  const pick = (x: number, y: number) => {
    let best = Infinity, bk = kv, bs = "";
    for (const s of L.samples)
      for (const r of s.roots) {
        const d = Math.hypot(r.re - x, r.im - y);
        if (d < best) {
          best = d;
          bk = s.K;
          bs = fmtC(r);
        }
      }
    setK(+bk.toPrecision(5));
    setPicked(fmt(t.pickedAt, { s: bs, k: num(bk, 5) }));
  };

  const fmtRange = ([a, b]: [number, number]) => `${num(a, 5)} < K < ${Number.isFinite(b) ? num(b, 5) : "∞"}`;
  const stableNow = cl.every((p) => p.re < -1e-9 * R);
  const summary = [
    `G(s) = ${tfText(tf.num, tf.den)}`,
    `${t.poles}: ${L.poles.map((p) => fmtC(p)).join(", ") || "-"}`,
    `${t.zeros}: ${L.zeros.map((p) => fmtC(p)).join(", ") || "-"}`,
    L.centroid !== null ? `${t.centroid}: ${num(L.centroid)}; ${t.angles}: ${L.angles.map((a) => num(a) + "°").join(", ")}` : "",
    ...L.breakaway.map((b) => `${t.breakaway}: s = ${fmtC(b.s)}, K = ${num(b.K)}`),
    ...L.jw.map((j) => `${t.jwCross}: ω = ${num(j.w)}, K = ${num(j.K)}`),
    `${t.stableFor}: ${stableRanges.map(fmtRange).join("; ") || t.never}`,
    `K = ${num(kv)}: ${cl.map((p) => fmtC(p)).join(", ")}`,
  ].filter(Boolean).join("\n");

  const logK = Math.log10(Math.max(kv, 1e-4));

  return (
    <div className="space-y-4">
      <TfInput t={t} value={st} onChange={setSt} examples={EXAMPLES} error={err} />
      <Controls>
        <div className="w-40">
          <NumberField label={t.gainK} value={K} onChange={(v) => { setK(v); setPicked(null); }} min={0} step={0.1} />
        </div>
        <div className="min-w-56 flex-1">
          <Slider label={t.gainLog} min={-3} max={5} step={0.01} value={Math.min(5, Math.max(-3, logK))} onChange={(v) => { setK(+(10 ** v).toPrecision(4)); setPicked(null); }} formatValue={(v) => num(10 ** v, 3)} thumbLabel={t.gainK} />
        </div>
        <div className="w-40">
          <NumberField label={t.zeta} value={zeta} onChange={setZeta} min={0.01} max={0.99} step={0.05} allowEmpty placeholder="0.5" />
        </div>
        <Check label={t.asymptotes} v={showAsym} set={setShowAsym} />
      </Controls>

      <Panel className="space-y-3">
        <Frac num={tf.num} den={tf.den} lhs="G(s)" />
        <p className="text-xs text-text-tertiary">{t.clickHint}</p>
        <Plot
          equalAspect
          height={440}
          xDomain={vx}
          yDomain={vy}
          xLabel={t.real}
          yLabel={t.imag}
          series={series}
          markers={markers}
          hLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
          vLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
          overlay={(s) => (
            <>
              <ClickLayer s={s} onPick={pick} />
              <PoleZeroMarks s={s} poles={L.poles} zeros={L.zeros} />
            </>
          )}
          exportName="root-locus"
          ariaLabel={t.locus}
        />
        {picked && <p className="text-sm text-text-primary" dir="ltr" aria-live="polite">{picked}</p>}
      </Panel>

      <Stats>
        <Stat label={t.gainK} value={<span dir="ltr">{num(kv)}</span>} hint={stableNow ? t.stableHere : t.unstableHere} />
        <Stat label={t.stableFor} value={<span dir="ltr" className="text-base">{stableRanges.map(fmtRange).join("; ") || t.never}</span>} />
        <Stat label={t.centroid} value={<span dir="ltr">{L.centroid !== null ? num(L.centroid) : "-"}</span>} hint={L.angles.length ? <span dir="ltr">{L.angles.map((a) => num(a) + "°").join(", ")}</span> : t.noAsym} />
        <Stat label={t.branches} value={<span dir="ltr">{L.n}</span>} hint={fmt(t.branchHint, { m: L.m, inf: L.n - L.m })} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{fmt(t.clPoles, { k: num(kv) })}</h2>
          <DataTable
            head={["s", "ζ", "ωn", t.stability]}
            rows={cl.map((p) => {
              const { wn, zeta: z } = wnZeta(p);
              return [fmtC(p), num(z), num(wn), p.re < -1e-9 * R ? t.lhp : p.re > 1e-9 * R ? t.rhp : t.axis];
            })}
          />
          {zPts.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">{fmt(t.zetaHits, { z: num(zeta ?? 0) })}</p>
              <div className="flex flex-wrap gap-2">
                {zPts.map((p, i) => (
                  <Button key={i} size="sm" variant="secondary" onClick={() => { setK(+p.K.toPrecision(5)); setPicked(null); }}>
                    <span dir="ltr">s = {fmtC(p.s)}, K = {num(p.K)}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          {zeta !== null && zPts.length === 0 && <p className="text-sm text-text-secondary">{t.zetaNone}</p>}
        </Panel>
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.features}</h2>
          <DataTable
            head={[t.feature, t.where, "K"]}
            rows={[
              ...L.breakaway.map((b) => [t.breakaway, `s = ${fmtC(b.s)}`, num(b.K)]),
              ...L.jw.map((j) => [t.jwCross, j.w === 0 ? "s = 0" : `s = ±${num(j.w)}j`, num(j.K)]),
              ...L.departure.map((d) => [t.departure, `${fmtC(d.at)}: ${num(d.angle)}°`, "0"]),
              ...L.arrival.map((d) => [t.arrival, `${fmtC(d.at)}: ${num(d.angle)}°`, "∞"]),
            ]}
          />
          {L.breakaway.length + L.jw.length + L.departure.length + L.arrival.length === 0 && <p className="text-sm text-text-secondary">{t.noFeatures}</p>}
          <p className="text-xs text-text-tertiary">{t.featureNote}</p>
          <CopyButton text={summary} c={c} />
        </Panel>
      </div>
    </div>
  );
}
