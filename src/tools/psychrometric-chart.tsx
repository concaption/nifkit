"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plot, type Series, type Marker } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as P from "./_eng-thermofluids/psychro";
import { DataTable, fmtEng, QtyField, showQ, SysInput, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, toSI, type GroupKey, type Sys } from "./_eng-thermofluids/units";

type PK = P.PKey;
const KEYS: PK[] = ["t", "twb", "rh", "tdp", "W", "h"];
// Values are stored in the tool's SI base: temperatures in K, RH as a fraction, W in kg/kg, h in kJ/kg.
const GROUP: Record<PK, GroupKey> = { t: "T", twb: "T", tdp: "T", rh: "pct", W: "W", h: "hAir" };
const toPsy = (k: PK, v: number) => (k === "t" || k === "twb" || k === "tdp" ? v - 273.15 : v);

type St = { k1: PK; v1: number; k2: PK; v2: number };
const NAMES = "ABCDEF";

export default function PsychrometricChart({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [pMode, setPMode] = useState<"alt" | "p">("alt");
  const alt = useQty("alt", 0, sys);
  const pres = useQty("P", 101325, sys, ["kPa", "psi"]);
  const flow = useQty("Q", 1, sys, ["m³/s", "cfm"]);
  const [states, setStates] = useState<St[]>([
    { k1: "t", v1: 273.15 + 32, k2: "rh", v2: 0.5 },
    { k1: "t", v1: 273.15 + 13, k2: "rh", v2: 0.95 },
    { k1: "t", v1: 273.15 + 20, k2: "W", v2: P.wFromPw(0.95 * P.pws(13), 101.325) },
  ]);
  const [sel, setSel] = useState(0);
  const [hover, setHover] = useState<{ t: number; W: number } | null>(null);

  const p = pMode === "alt" ? P.pAtAltitude(alt.si) : pres.si / 1000; // kPa
  const pOk = Number.isFinite(p) && p > 10 && p < 200;

  const airs = useMemo(
    () =>
      states.map((s) => {
        if (!pOk) return { err: t.errPressure };
        if (!Number.isFinite(s.v1) || !Number.isFinite(s.v2)) return { err: t.errNumber };
        try {
          return { a: P.airFrom(s.k1, toPsy(s.k1, s.v1), s.k2, toPsy(s.k2, s.v2), p) };
        } catch (e) {
          const m = e instanceof Error ? e.message : "";
          return { err: m === "dependent" || m === "same" ? t.errDependent : m === "supersat" ? t.errSupersat : t.errNone };
        }
      }),
    [states, p, pOk, t],
  );

  const tU = sys === "si" ? "°C" : "°F";
  const wU = sys === "si" ? "g/kg" : "gr/lb";
  const ct = (c: number) => fromSI("T", c + 273.15, tU);
  const cw = (w: number) => fromSI("W", w, wU);
  const tMin = sys === "si" ? -10 : ct(-10), tMax = sys === "si" ? 50 : ct(50);
  const wMax = sys === "si" ? 30 : cw(0.03);

  // Chart background lines (in display units).
  const bg = useMemo(() => {
    if (!pOk) return { series: [] as Series[], labels: [] as { x: number; y: number; s: string }[] };
    const tc: number[] = [];
    for (let i = 0; i <= 120; i++) tc.push(-10 + (60 * i) / 120);
    const series: Series[] = [];
    const labels: { x: number; y: number; s: string }[] = [];
    for (const r of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) {
      const pts = tc.map((c) => [ct(c), cw(P.wFromPw(r * P.pws(c), p))] as [number, number]);
      series.push({ points: pts, color: r === 1 ? "var(--color-text-primary)" : "#0ea5e9", width: r === 1 ? 2 : 0.8, label: r === 1 ? t.saturation : r === 0.5 ? t.rhLines : undefined });
      const lp = pts.filter((q) => q[1] <= wMax * 0.97).pop();
      if (lp && r < 1) labels.push({ x: lp[0], y: lp[1], s: `${Math.round(r * 100)}%` });
    }
    // Enthalpy lines (kJ/kg every 10, or BTU/lb every 5)
    const hs: number[] = [];
    if (sys === "si") for (let h = -10; h <= 130; h += 10) hs.push(h);
    else for (let h = 0; h <= 60; h += 5) hs.push(toSI("hAir", h, "BTU/lb"));
    hs.forEach((h, i) => {
      const pts: [number, number][] = [];
      for (const c of tc) {
        const w = P.wFromH(c, h);
        if (w < 0 || w > P.wsat(c, p)) continue;
        pts.push([ct(c), cw(w)]);
      }
      if (pts.length > 1) {
        series.push({ points: pts, color: "#a855f7", width: 0.8, dashed: true, label: i === 0 ? t.hLines : undefined });
        const top = pts[0];
        labels.push({ x: top[0], y: top[1], s: fmtEng(fromSI("hAir", h, sys === "si" ? "kJ/kg" : "BTU/lb"), 3) });
      }
    });
    // Specific volume lines
    const vAt = (c: number, w: number) => (0.287042 * (c + 273.15) * (1 + 1.607858 * w)) / p;
    const vLo = vAt(-10, 0), vHi = vAt(50, P.wsat(50, p));
    const vStep = sys === "si" ? 0.02 : 0.5 * 0.0624279606;
    const vs: number[] = [];
    for (let v = Math.ceil(vLo / vStep) * vStep; v <= vHi && vs.length < 40; v += vStep) vs.push(v);
    vs.forEach((v, i) => {
      const pts: [number, number][] = [];
      for (const c of tc) {
        const w = ((v * p) / (0.287042 * (c + 273.15)) - 1) / 1.607858;
        if (w < 0 || w > P.wsat(c, p)) continue;
        pts.push([ct(c), cw(w)]);
      }
      if (pts.length > 1) series.push({ points: pts, color: "#22c55e", width: 0.7, dashed: true, label: i === 0 ? t.vLines : undefined });
    });
    return { series, labels };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, pOk, sys, t]);

  const good = airs.map((a) => ("a" in a ? a.a : null));
  const procSeries: Series[] = [];
  for (let i = 0; i + 1 < good.length; i++) {
    const a = good[i], b = good[i + 1];
    if (a && b) procSeries.push({ points: [[ct(a.t), cw(a.W)], [ct(b.t), cw(b.W)]], color: "var(--color-brand-primary)", width: 2.5 });
  }
  const markers: Marker[] = good.flatMap((a, i) => (a ? [{ x: ct(a.t), y: cw(a.W), label: NAMES[i], color: i === sel ? "var(--color-brand-primary)" : "#f59e0b" }] : []));

  const update = (i: number, patch: Partial<St>) => setStates((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const setPair = (i: number, slot: 1 | 2, k: PK) => {
    const a = good[i];
    const cur = states[i];
    const valueFor = (key: PK) => {
      if (!a) return key === "rh" ? 0.5 : key === "W" ? 0.01 : key === "h" ? 50 : 293.15;
      return { t: a.t + 273.15, twb: a.twb + 273.15, tdp: a.tdp + 273.15, rh: a.rh, W: a.W, h: a.h }[key];
    };
    if (slot === 1) update(i, { k1: k, v1: valueFor(k), ...(k === cur.k2 ? { k2: cur.k1, v2: valueFor(cur.k1) } : {}) });
    else update(i, { k2: k, v2: valueFor(k), ...(k === cur.k1 ? { k1: cur.k2, v1: valueFor(cur.k2) } : {}) });
  };
  // Click on the chart: move the selected state to that dry bulb and humidity ratio.
  const placeAt = (td: number, wd: number) => {
    const tc = fromSI("T", toSI("T", td, tU), "°C");
    const w = toSI("W", wd, wU);
    if (!Number.isFinite(tc) || w < 0) return;
    update(sel, { k1: "t", v1: tc + 273.15, k2: "W", v2: Math.min(w, P.wsat(tc, p)) });
  };

  const opts = KEYS.map((k) => ({ value: k, label: t["k_" + k] }));
  const dispGroup = (k: PK) => (k === "t" || k === "twb" || k === "tdp" ? "T" : GROUP[k]);
  const unitFor = (k: PK) => (k === "W" ? wU : k === "rh" ? "%" : undefined);

  // Process summary
  const mdotOf = (a: P.Air) => flow.si / a.v; // kg dry air / s
  const procs = good.slice(0, -1).map((a, i) => {
    const b = good[i + 1];
    if (!a || !b) return null;
    const m = mdotOf(good[0] ?? a);
    const dh = b.h - a.h, dW = b.W - a.W;
    const cpm = 1.006 + 1.86 * (a.W + b.W) / 2;
    const qs = m * cpm * (b.t - a.t);
    const qt = m * dh;
    const ql = qt - qs;
    return { i, dh, dW, dt: b.t - a.t, qs, ql, qt, shr: Math.abs(qt) > 1e-12 ? qs / qt : NaN, water: m * dW, m };
  });

  const hU = sys === "si" ? "kJ/kg" : "BTU/lb";
  const selA = good[sel];

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented
          value={pMode}
          onChange={setPMode}
          label={t.pressureBy}
          showLabel
          options={[
            { value: "alt", label: t.altitude },
            { value: "p", label: t.pressure },
          ]}
        />
        {pMode === "alt" ? <QtyField q={alt} label={t.altitude} hint={fmt(t.pIs, { p: showQ("P", p * 1000, sys, ["kPa", "psi"]) })} /> : <QtyField q={pres} label={t.pressure} />}
        <QtyField q={flow} label={t.airflow} hint={t.airflowHint} />
      </Controls>
      {!pOk && <ErrorText msg={t.errPressure} />}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.states}</h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={states.length >= NAMES.length}
            onClick={() => {
              const last = good[good.length - 1];
              setStates((s) => [...s, last ? { k1: "t", v1: last.t + 273.15 + 5, k2: "W", v2: last.W } : { k1: "t", v1: 298.15, k2: "rh", v2: 0.5 }]);
              setSel(states.length);
            }}
          >
            <Plus size={14} aria-hidden="true" />
            {t.addState}
          </Button>
        </div>
        {states.map((s, i) => (
          <div key={i} className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end ${i === sel ? "border-brand-primary" : "border-border"}`}>
            <button type="button" onClick={() => setSel(i)} className="h-10 min-w-10 rounded-lg bg-surface-section px-3 text-sm font-semibold text-text-primary" aria-pressed={i === sel} aria-label={fmt(t.selectState, { n: NAMES[i] })}>
              {NAMES[i]}
            </button>
            {([1, 2] as const).map((slot) => {
              const k = slot === 1 ? s.k1 : s.k2;
              const v = slot === 1 ? s.v1 : s.v2;
              return (
                <div key={slot} className="grid grid-cols-[minmax(0,9rem)_1fr] items-end gap-2">
                  <Select size="md" value={k} onChange={(nk) => setPair(i, slot, nk as PK)} options={opts} aria-label={fmt(t.propOf, { n: NAMES[i], slot })} searchable={false} />
                  <SysInput group={dispGroup(k)} unit={unitFor(k)} si={v} onSI={(nv) => update(i, slot === 1 ? { v1: nv } : { v2: nv })} sys={sys} label={`${NAMES[i]}: ${t["k_" + k]}`} hideLabel />
                </div>
              );
            })}
            <IconButton label={fmt(t.removeState, { n: NAMES[i] })} disabled={states.length <= 1} onClick={() => { setStates((x) => x.filter((_, j) => j !== i)); setSel(0); }}>
              <Trash2 size={16} />
            </IconButton>
            {"err" in airs[i] && <div className="sm:col-span-4"><ErrorText msg={(airs[i] as { err: string }).err} /></div>}
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{t.clickHint}</p>
      </Panel>

      <Panel>
        <Plot
          series={[...bg.series, ...procSeries]}
          markers={markers}
          xLabel={`${t.k_t} (${tU})`}
          yLabel={`${t.k_W} (${wU})`}
          xDomain={[tMin, tMax]}
          yDomain={[0, wMax]}
          height={420}
          exportName="psychrometric-chart"
          overlay={(s) => {
            const inv = (px: number, py: number) => ({
              x: tMin + ((px - s.inner.left) / s.inner.width) * (tMax - tMin),
              y: wMax * (1 - (py - s.inner.top) / s.inner.height),
            });
            const toLocal = (e: React.PointerEvent<SVGRectElement>) => {
              const svg = e.currentTarget.ownerSVGElement!;
              const m = svg.getScreenCTM();
              if (!m) return null;
              const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
              return inv(pt.x, pt.y);
            };
            return (
              <g>
                {bg.labels.map((l, i) => (
                  <text key={i} x={s.x(l.x) + 2} y={s.y(l.y) - 3} fontSize="9" fill="var(--color-text-tertiary)">
                    {l.s}
                  </text>
                ))}
                {hover && (
                  <g pointerEvents="none">
                    <line x1={s.x(hover.t)} x2={s.x(hover.t)} y1={s.inner.top} y2={s.inner.top + s.inner.height} stroke="var(--color-text-tertiary)" strokeDasharray="2 3" />
                    <line x1={s.inner.left} x2={s.inner.left + s.inner.width} y1={s.y(hover.W)} y2={s.y(hover.W)} stroke="var(--color-text-tertiary)" strokeDasharray="2 3" />
                  </g>
                )}
                <rect
                  x={s.inner.left}
                  y={s.inner.top}
                  width={s.inner.width}
                  height={s.inner.height}
                  fill="transparent"
                  style={{ cursor: "crosshair" }}
                  onPointerMove={(e) => {
                    const q = toLocal(e);
                    if (q) setHover({ t: q.x, W: q.y });
                  }}
                  onPointerLeave={() => setHover(null)}
                  onClick={(e) => {
                    const q = toLocal(e as unknown as React.PointerEvent<SVGRectElement>);
                    if (q) placeAt(q.x, q.y);
                  }}
                />
              </g>
            );
          }}
        />
        <p className="mt-1 min-h-5 text-xs text-text-secondary" dir="ltr" aria-live="polite">
          {hover && pOk
            ? (() => {
                const tc = fromSI("T", toSI("T", hover.t, tU), "°C");
                const w = toSI("W", hover.W, wU);
                const rh = P.pwFromW(w, p) / P.pws(tc);
                return rh <= 1 && w >= 0
                  ? `${fmtEng(hover.t, 3)} ${tU}, ${fmtEng(hover.W, 3)} ${wU}, RH ${fmtEng(rh * 100, 3)}%, h ${showQ("hAir", P.enthalpy(tc, w), sys)}`
                  : t.beyondSat;
              })()
            : ""}
        </p>
      </Panel>

      {selA && (
        <>
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.stateProps, { n: NAMES[sel] })}</h2>
          <Stats>
            <Stat label={t.k_t} value={showQ("T", selA.t + 273.15, sys)} live />
            <Stat label={t.k_twb} value={showQ("T", selA.twb + 273.15, sys)} />
            <Stat label={t.k_tdp} value={showQ("T", selA.tdp + 273.15, sys)} />
            <Stat label={t.k_rh} value={`${fmtEng(selA.rh * 100)} %`} />
            <Stat label={t.k_W} value={showQ("W", selA.W, sys, ["g/kg", "gr/lb"])} />
            <Stat label={t.k_h} value={showQ("hAir", selA.h, sys)} />
            <Stat label={t.specVol} value={showQ("v", selA.v, sys)} />
            <Stat label={t.density} value={showQ("rho", selA.rho, sys)} />
            <Stat label={t.pw} value={showQ("P", selA.pw * 1000, sys, ["kPa", "psi"])} />
            <Stat label={t.degSat} value={`${fmtEng(selA.mu * 100)} %`} />
          </Stats>
        </>
      )}

      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.allStates}</h2>
        <DataTable
          caption={t.allStates}
          head={["", `${t.k_t}`, t.k_twb, t.k_tdp, "RH", `W (${wU})`, `h (${hU})`, `v`]}
          rows={good.map((a, i) =>
            a
              ? [NAMES[i], showQ("T", a.t + 273.15, sys), showQ("T", a.twb + 273.15, sys), showQ("T", a.tdp + 273.15, sys), `${fmtEng(a.rh * 100, 3)}%`, fmtEng(cw(a.W)), fmtEng(fromSI("hAir", a.h, hU)), showQ("v", a.v, sys)]
              : [NAMES[i], "-", "-", "-", "-", "-", "-", "-"],
          )}
        />
        {procs.some(Boolean) && (
          <DataTable
            caption={t.processes}
            head={[t.process, `Δt`, `ΔW (${wU})`, `Δh (${hU})`, t.qSens, t.qLat, t.qTot, "SHR", t.water]}
            rows={procs.flatMap((r) =>
              r
                ? [[
                    `${NAMES[r.i]} → ${NAMES[r.i + 1]}`,
                    showQ("dT", r.dt, sys),
                    fmtEng(cw(r.dW)),
                    fmtEng(sys === "si" ? r.dh : r.dh / 2.326),
                    showQ("heat", r.qs * 1000, sys),
                    showQ("heat", r.ql * 1000, sys),
                    showQ("heat", r.qt * 1000, sys),
                    fmtEng(r.shr, 3),
                    showQ("mdot", r.water, sys, ["kg/h", "lb/h"]),
                  ]]
                : [],
            )}
          />
        )}
        <p className="text-xs text-text-tertiary">{t.processHint}</p>
      </Panel>

      {selA && (
        <Working
          title={t.working}
          lines={[
            { eq: `p = ${fmtEng(p, 6)} kPa${pMode === "alt" ? ` = 101.325·(1 - 2.25577e-5·${fmtEng(alt.si, 5)})^5.2559` : ""}` },
            { eq: `pws(${fmtEng(selA.t, 4)} °C) = ${fmtEng(P.pws(selA.t), 5)} kPa   (Hyland-Wexler)` },
            { eq: `pw = p·W/(0.621945 + W) = ${fmtEng(selA.pw, 5)} kPa` },
            { eq: `W = 0.621945·pw/(p - pw) = ${fmtEng(selA.W, 5)} kg/kg` },
            { eq: `RH = pw/pws = ${fmtEng(selA.rh, 4)}` },
            { eq: `h = 1.006·t + W·(2501 + 1.86·t) = 1.006·${fmtEng(selA.t, 4)} + ${fmtEng(selA.W, 4)}·(2501 + 1.86·${fmtEng(selA.t, 4)}) = ${fmtEng(selA.h, 5)} kJ/kg` },
            { eq: `v = 0.287042·(t + 273.15)·(1 + 1.607858·W)/p = ${fmtEng(selA.v, 5)} m³/kg` },
            ...(procs[0] ? [{ eq: `ṁ = Q/v_A = ${fmtEng(flow.si, 4)}/${fmtEng(good[0]!.v, 4)} = ${fmtEng(procs[0].m, 4)} kg/s,  Q_total = ṁ·Δh` }] : []),
          ]}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
