"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Plot, type Series, type Marker } from "./eng-plot";
import { Controls, CopyButton, DownloadButton, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as W from "./_eng-thermofluids/if97";
import { DataTable, fmtEng, NumField, QtyField, showQ, SysToggle, useNum, useQty, Working, type Qty } from "./_eng-thermofluids/ui";
import { fromSI, type GroupKey, type Sys } from "./_eng-thermofluids/units";

type Mode = "sat" | "two" | "table";
type K = "T" | "p" | "h" | "s" | "v" | "u" | "x";
const KEYS: K[] = ["T", "p", "h", "s", "v", "u", "x"];
const GROUP: Record<Exclude<K, "x">, GroupKey> = { T: "T", p: "P", h: "e", s: "s", v: "v", u: "e" };

/** Convert a tool-side SI value (Pa, K, kJ/kg...) to the IF97 unit (MPa for pressure). */
const toIF = (k: K, si: number) => (k === "p" ? si / 1e6 : si);

function domeCurves() {
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= 90; i++) {
    const T = 273.16 + (W.TC - 1e-3 - 273.16) * (1 - (1 - i / 90) ** 1.6);
    const s = W.satT(T);
    left.push([s.f.s, T]);
    right.push([s.g.s, T]);
  }
  return { left, right: right.reverse() };
}

function isobar(p: number): [number, number][] {
  const pts: [number, number][] = [];
  const Tmax = 1073.15;
  const Ts = p < W.PC ? W.tsat(p) : NaN;
  for (let i = 0; i <= 70; i++) {
    const T = 273.16 + ((Tmax - 273.16) * i) / 70;
    if (Number.isFinite(Ts) && Math.abs(T - Ts) < 1e-6) continue;
    try {
      pts.push([W.propsTP(T, p).s, T]);
    } catch {
      /* out of range */
    }
  }
  if (Number.isFinite(Ts)) {
    const sat = W.satT(Ts);
    pts.push([sat.f.s, Ts], [sat.g.s, Ts]);
  }
  return pts.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

export default function SteamTables({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [mode, setMode] = useState<Mode>("two");
  const [satBy, setSatBy] = useState<"T" | "p">("T");
  const [k1, setK1] = useState<K>("p");
  const [k2, setK2] = useState<K>("T");
  const q: Record<Exclude<K, "x">, Qty> = {
    T: useQty("T", 673.15, sys),
    p: useQty("P", 1e6, sys, ["MPa", "psi"]),
    h: useQty("e", 2800, sys),
    s: useQty("s", 6.5, sys),
    v: useQty("v", 0.2, sys),
    u: useQty("e", 2600, sys),
  };
  const xq = useNum(0.9);
  const satT = useQty("T", 373.15, sys);
  const satP = useQty("P", 101325, sys, ["kPa", "psi"]);
  // Table mode
  const [tableKind, setTableKind] = useState<"satT" | "satP" | "sup">("satT");
  const tFrom = useQty("T", 273.15, sys);
  const tTo = useQty("T", 647.096, sys);
  const tStep = useNum(25);
  const supP = useQty("P", 1e6, sys, ["MPa", "psi"]);
  const [pListText, setPListText] = useState("0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 20, 22");

  const kLabel = (k: K) => t["prop_" + k];
  const val = (k: K) => (k === "x" ? xq.v : toIF(k, q[k].si));

  // ----- Any two properties -----
  const two = useMemo(() => {
    if (mode !== "two") return null;
    if (k1 === k2) return { err: t.errSame };
    const a = val(k1), b = val(k2);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { err: t.errNumber };
    try {
      return { st: W.stateFrom(k1, a, k2, b) };
    } catch {
      return { err: t.errRange };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, k1, k2, q.T.si, q.p.si, q.h.si, q.s.si, q.v.si, q.u.si, xq.v, t]);

  // ----- Saturation -----
  const sat = useMemo(() => {
    if (mode !== "sat") return null;
    try {
      if (satBy === "T") {
        const T = satT.si;
        if (!(T >= W.T_MIN && T <= W.TC)) return { err: fmt(t.errSatT, { min: showQ("T", W.T_MIN, sys), max: showQ("T", W.TC, sys) }) };
        return W.satT(T);
      }
      const p = satP.si / 1e6;
      if (!(p >= 611.213e-6 && p <= W.PC)) return { err: fmt(t.errSatP, { min: showQ("P", 611.213, sys, ["Pa", "psi"]), max: showQ("P", W.PC * 1e6, sys, ["MPa", "psi"]) }) };
      return W.satP(p);
    } catch {
      return { err: t.errRange };
    }
  }, [mode, satBy, satT.si, satP.si, sys, t]);

  // ----- Diagram -----
  const dome = useMemo(domeCurves, []);
  const bars = useMemo(() => [0.001, 0.01, 0.1, 1, 10, W.PC, 50].map((p) => ({ p, pts: isobar(p) })), []);
  const state = mode === "two" && two && "st" in two ? two.st : null;
  const statePts = useMemo(() => (state && state.p < 100 ? isobar(state.p) : null), [state]);

  const disp = (g: GroupKey, si: number, pref?: [string, string]) => showQ(g, si, sys, pref);
  const sUnit = sys === "si" ? "kJ/(kg·K)" : "BTU/(lb·°R)";
  const tUnit = sys === "si" ? "°C" : "°F";
  const cs = (s: number) => fromSI("s", s, sUnit);
  const ct = (T: number) => fromSI("T", T, tUnit);
  const conv = (pts: [number, number][]) => pts.map(([s, T]) => [cs(s), ct(T)] as [number, number]);
  const pLabel = (p: number) => showQ("P", p * 1e6, sys, ["MPa", "psi"], 3);
  const series: Series[] = [
    { points: conv(dome.left), label: t.satLiquid, color: "var(--color-text-primary)", width: 2 },
    { points: conv(dome.right), label: t.satVapor, color: "var(--color-text-primary)", width: 2 },
    ...bars.map((b, i) => ({ points: conv(b.pts), label: i === 0 ? t.isobars : undefined, color: "#0ea5e9", width: 1, dashed: true })),
  ];
  if (statePts) series.push({ points: conv(statePts), label: fmt(t.isobarAt, { p: pLabel(state!.p) }), color: "var(--color-brand-primary)", width: 2 });
  const markers: Marker[] = state ? [{ x: cs(state.s), y: ct(state.T), label: t.state }] : [];
  if (mode === "sat" && sat && "f" in sat) {
    markers.push({ x: cs(sat.f.s), y: ct(sat.f.T), label: "f" }, { x: cs(sat.g.s), y: ct(sat.g.T), label: "g" });
  }

  // ----- Tables -----
  const table = useMemo(() => {
    if (mode !== "table") return null;
    const rows: { cells: number[]; label: string }[] = [];
    const step = tStep.v;
    try {
      if (tableKind === "satT" || tableKind === "sup") {
        const a = tFrom.si, b = tTo.si;
        const stepK = (step * (sys === "si" ? 1 : 5 / 9));
        if (!(stepK > 0) || !Number.isFinite(a) || !Number.isFinite(b) || (b - a) / stepK > 500) return { err: t.errTable };
        const temps: number[] = [];
        for (let T = a; T <= b + 1e-9; T += stepK) temps.push(T);
        if (temps[temps.length - 1] < b - 1e-6) temps.push(b);
        if (tableKind === "satT") {
          for (const T of temps) {
            if (T < W.T_MIN || T > W.TC) continue;
            const s = W.satT(Math.min(T, W.TC - 1e-9));
            rows.push({ label: "", cells: [T, s.p, s.f.v, s.g.v, s.f.h, s.g.h, s.f.s, s.g.s, s.f.u, s.g.u] });
          }
          return { kind: "sat" as const, rows };
        }
        const p = supP.si / 1e6;
        for (const T of temps) {
          try {
            const r = W.propsTP(T, p);
            rows.push({ label: r.phase, cells: [T, r.v, r.h, r.s, r.u, r.cp, r.rho] });
          } catch {
            /* skip */
          }
        }
        return { kind: "sup" as const, rows, p };
      }
      const ps = pListText
        .split(/[\s,;]+/)
        .map(Number)
        .filter((x) => Number.isFinite(x) && x > 0);
      for (const pv of ps) {
        const p = sys === "si" ? pv : pv * 6894.757293168e-6;
        if (p < 611.213e-6 || p > W.PC) continue;
        const s = W.satP(p);
        rows.push({ label: "", cells: [s.f.T, p, s.f.v, s.g.v, s.f.h, s.g.h, s.f.s, s.g.s, s.f.u, s.g.u] });
      }
      return { kind: "sat" as const, rows };
    } catch {
      return { err: t.errRange };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, tableKind, tFrom.si, tTo.si, tStep.v, supP.si, pListText, sys, t]);

  const U = {
    T: tUnit,
    p: sys === "si" ? "kPa" : "psi",
    v: sys === "si" ? "m³/kg" : "ft³/lb",
    e: sys === "si" ? "kJ/kg" : "BTU/lb",
    s: sUnit,
    cp: sys === "si" ? "kJ/(kg·K)" : "BTU/(lb·°R)",
    rho: sys === "si" ? "kg/m³" : "lb/ft³",
  };
  const f = (g: GroupKey, si: number, u: string) => fmtEng(fromSI(g, si, u), 5);
  const csv = useMemo(() => {
    if (!table || "err" in table) return "";
    if (table.kind === "sat") {
      const h = [`T (${U.T})`, `p (${U.p})`, `vf (${U.v})`, `vg (${U.v})`, `hf (${U.e})`, `hg (${U.e})`, `sf (${U.s})`, `sg (${U.s})`, `uf (${U.e})`, `ug (${U.e})`];
      const lines = table.rows.map((r) => {
        const [T, p, vf, vg, hf, hg, sf, sg, uf, ug] = r.cells;
        return [f("T", T, U.T), f("P", p * 1e6, U.p), f("v", vf, U.v), f("v", vg, U.v), f("e", hf, U.e), f("e", hg, U.e), f("s", sf, U.s), f("s", sg, U.s), f("e", uf, U.e), f("e", ug, U.e)].join(",");
      });
      return [h.join(","), ...lines].join("\n");
    }
    const h = [`T (${U.T})`, "phase", `v (${U.v})`, `h (${U.e})`, `s (${U.s})`, `u (${U.e})`, `cp (${U.cp})`, `rho (${U.rho})`];
    const lines = table.rows.map((r) => {
      const [T, v, hh, s, u, cp, rho] = r.cells;
      return [f("T", T, U.T), t["phase_" + r.label] ?? r.label, f("v", v, U.v), f("e", hh, U.e), f("s", s, U.s), f("e", u, U.e), f("cp", cp, U.cp), f("rho", rho, U.rho)].join(",");
    });
    return [h.join(","), ...lines].join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, sys, t]);

  const keyOpts = KEYS.map((k) => ({ value: k, label: kLabel(k) }));
  const field = (k: K) =>
    k === "x" ? <NumField key="x" n={xq} label={kLabel("x")} hint={t.qualityHint} /> : <QtyField key={k} q={q[k]} label={kLabel(k)} />;

  const st = state;
  const subLine = (() => {
    if (!st || st.region === 4 || st.p >= W.PC) return null;
    const Ts = W.tsat(st.p);
    const d = st.T - Ts;
    if (Math.abs(d) < 1e-6) return null;
    return fmt(d > 0 ? t.superheat : t.subcool, { d: showQ("dT", Math.abs(d), sys), ts: disp("T", Ts) });
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          showLabel
          options={[
            { value: "two", label: t.modeTwo },
            { value: "sat", label: t.modeSat },
            { value: "table", label: t.modeTable },
          ]}
        />
        <SysToggle sys={sys} set={setSys} t={t} />
      </Controls>

      {mode === "two" && (
        <Panel className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <Select label={t.property1} value={k1} onChange={(v) => setK1(v as K)} options={keyOpts} searchable={false} />
              {field(k1)}
            </div>
            <div className="space-y-3">
              <Select label={t.property2} value={k2} onChange={(v) => setK2(v as K)} options={keyOpts} searchable={false} />
              {field(k2)}
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.twoHint}</p>
        </Panel>
      )}

      {mode === "sat" && (
        <Controls>
          <Segmented
            value={satBy}
            onChange={setSatBy}
            label={t.satBy}
            showLabel
            options={[
              { value: "T", label: kLabel("T") },
              { value: "p", label: kLabel("p") },
            ]}
          />
          {satBy === "T" ? <QtyField q={satT} label={t.satTemp} /> : <QtyField q={satP} label={t.satPress} />}
        </Controls>
      )}

      {mode === "two" && two && "err" in two && <ErrorText msg={two.err} />}
      {mode === "two" && st && (
        <>
          <Stats>
            <Stat label={t.phase} value={t["phase_" + st.phase]} hint={fmt(t.regionN, { n: st.region })} live />
            <Stat label={kLabel("T")} value={disp("T", st.T)} />
            <Stat label={kLabel("p")} value={disp("P", st.p * 1e6, ["kPa", "psi"])} />
            <Stat label={kLabel("x")} value={Number.isFinite(st.x) ? fmtEng(st.x) : t.na} />
            <Stat label={kLabel("v")} value={disp("v", st.v)} />
            <Stat label={t.prop_rho} value={disp("rho", st.rho)} />
            <Stat label={kLabel("h")} value={disp("e", st.h)} />
            <Stat label={kLabel("u")} value={disp("e", st.u)} />
            <Stat label={kLabel("s")} value={disp("s", st.s)} />
            <Stat label="cp" value={Number.isFinite(st.cp) ? disp("cp", st.cp) : t.na} />
            <Stat label="cv" value={Number.isFinite(st.cv) ? disp("cp", st.cv) : t.na} />
            <Stat label={t.prop_w} value={Number.isFinite(st.w) ? disp("V", st.w) : t.na} />
          </Stats>
          {subLine && <p className="text-sm text-text-secondary">{subLine}</p>}
        </>
      )}

      {mode === "sat" && sat && "err" in sat && <ErrorText msg={sat.err} />}
      {mode === "sat" && sat && "f" in sat && (
        <Panel className="space-y-3">
          <p className="text-sm text-text-secondary" dir="auto">
            {fmt(t.satAt, { T: disp("T", sat.f.T), p: disp("P", sat.p * 1e6, ["kPa", "psi"]) })}
          </p>
          <DataTable
            caption={t.modeSat}
            head={["", t.satLiquid + " (f)", t.evap + " (fg)", t.satVapor + " (g)"]}
            rows={[
              [kLabel("v"), disp("v", sat.f.v), disp("v", sat.g.v - sat.f.v), disp("v", sat.g.v)],
              [t.prop_rho, disp("rho", sat.f.rho), "", disp("rho", sat.g.rho)],
              [kLabel("u"), disp("e", sat.f.u), disp("e", sat.g.u - sat.f.u), disp("e", sat.g.u)],
              [kLabel("h"), disp("e", sat.f.h), disp("e", sat.g.h - sat.f.h), disp("e", sat.g.h)],
              [kLabel("s"), disp("s", sat.f.s), disp("s", sat.g.s - sat.f.s), disp("s", sat.g.s)],
              ["cp", disp("cp", sat.f.cp), "", disp("cp", sat.g.cp)],
              [t.prop_w, disp("V", sat.f.w), "", disp("V", sat.g.w)],
            ]}
          />
        </Panel>
      )}

      {mode === "table" && (
        <>
          <Controls>
            <Segmented
              value={tableKind}
              onChange={setTableKind}
              label={t.tableKind}
              showLabel
              options={[
                { value: "satT", label: t.tableSatT },
                { value: "satP", label: t.tableSatP },
                { value: "sup", label: t.tableSup },
              ]}
            />
            {tableKind === "sup" && <QtyField q={supP} label={t.pressure} />}
            {tableKind !== "satP" ? (
              <>
                <QtyField q={tFrom} label={t.from} />
                <QtyField q={tTo} label={t.to} />
                <NumField n={tStep} label={t.step} suffix={tUnit === "°C" ? "K" : "°F"} />
              </>
            ) : (
              <label className="block w-full">
                <span className="label">{fmt(t.pressureList, { u: sys === "si" ? "MPa" : "psi" })}</span>
                <input className="field" dir="ltr" value={pListText} onChange={(e) => setPListText(e.target.value)} />
              </label>
            )}
          </Controls>
          {table && "err" in table && <ErrorText msg={table.err} />}
          {table && !("err" in table) && (
            <Panel className="space-y-3">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <CopyButton text={csv} c={c} />
                <DownloadButton data={csv} filename={tableKind === "sup" ? "steam-superheated.csv" : "steam-saturated.csv"} type="text/csv" c={c} />
              </div>
              <div className="max-h-[28rem] overflow-auto">
                {table.kind === "sat" ? (
                  <DataTable
                    caption={t.modeTable}
                    head={[`T (${U.T})`, `p (${U.p})`, `vf`, `vg (${U.v})`, `hf`, `hg (${U.e})`, `sf`, `sg (${U.s})`]}
                    rows={table.rows.map((r) => {
                      const [T, p, vf, vg, hf, hg, sf, sg] = r.cells;
                      return [f("T", T, U.T), f("P", p * 1e6, U.p), f("v", vf, U.v), f("v", vg, U.v), f("e", hf, U.e), f("e", hg, U.e), f("s", sf, U.s), f("s", sg, U.s)];
                    })}
                  />
                ) : (
                  <DataTable
                    caption={t.modeTable}
                    head={[`T (${U.T})`, t.phase, `v (${U.v})`, `h (${U.e})`, `s (${U.s})`, `u (${U.e})`]}
                    rows={table.rows.map((r) => {
                      const [T, v, hh, s, u] = r.cells;
                      return [f("T", T, U.T), t["phase_" + r.label] ?? r.label, f("v", v, U.v), f("e", hh, U.e), f("s", s, U.s), f("e", u, U.e)];
                    })}
                  />
                )}
              </div>
            </Panel>
          )}
        </>
      )}

      {mode !== "table" && (
        <Panel>
          <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.tsDiagram}</h2>
          <Plot
            series={series}
            markers={markers}
            xLabel={`s (${sUnit})`}
            yLabel={`T (${tUnit})`}
            xDomain={[cs(0), cs(10)]}
            yDomain={[ct(273.15), ct(1073.15)]}
            exportName="steam-ts-diagram"
            height={380}
          />
          <p className="mt-2 text-xs text-text-tertiary">{fmt(t.isobarList, { list: bars.map((b) => pLabel(b.p)).join(", ") })}</p>
        </Panel>
      )}

      {mode === "two" && st && (
        <Working
          title={t.working}
          lines={
            st.region === 4
              ? (() => {
                  const sat = W.satT(st.T);
                  const key: "h" | "s" | "v" | "u" = k1 === "h" || k1 === "s" || k1 === "v" || k1 === "u" ? k1 : k2 === "h" || k2 === "s" || k2 === "v" || k2 === "u" ? k2 : "h";
                  return [
                    t.workMix,
                    { eq: `Tsat = ${fmtEng(st.T, 6)} K,  psat = ${fmtEng(st.p, 6)} MPa` },
                    { eq: `${key}f = ${fmtEng(sat.f[key], 6)},  ${key}g = ${fmtEng(sat.g[key], 6)}` },
                    { eq: `x = (${key} - ${key}f) / (${key}g - ${key}f) = ${fmtEng(st.x, 6)}` },
                    { eq: `h = hf + x·hfg = ${fmtEng(sat.f.h, 6)} + ${fmtEng(st.x, 4)} × ${fmtEng(sat.g.h - sat.f.h, 6)} = ${fmtEng(st.h, 6)} kJ/kg` },
                  ];
                })()
              : [
                  fmt(t["workRegion" + st.region], {}),
                  st.region === 3
                    ? { eq: `δ = ρ/322 = ${fmtEng(st.rho / 322, 6)},  τ = 647.096/T = ${fmtEng(647.096 / st.T, 6)}` }
                    : { eq: `π = ${st.region === 1 ? `p/16.53 = ${fmtEng(st.p / 16.53, 6)}` : `p/1 MPa = ${fmtEng(st.p, 6)}`},  τ = ${st.region === 1 ? `1386/T = ${fmtEng(1386 / st.T, 6)}` : st.region === 2 ? `540/T = ${fmtEng(540 / st.T, 6)}` : `1000/T = ${fmtEng(1000 / st.T, 6)}`}` },
                  st.region === 3
                    ? { eq: `p = ρRT·δ·φδ = ${fmtEng(st.p, 6)} MPa` }
                    : { eq: `v = (RT/p)·π·γπ = ${fmtEng(st.v, 6)} m³/kg` },
                  { eq: `h = RT·τ·${st.region === 3 ? "φτ + RT·δ·φδ" : "γτ"} = ${fmtEng(st.h, 6)} kJ/kg` },
                  { eq: `s = R·(τ·${st.region === 3 ? "φτ - φ" : "γτ - γ"}) = ${fmtEng(st.s, 6)} kJ/(kg·K)` },
                  { eq: `R = 0.461526 kJ/(kg·K)` },
                  ...(k1 !== "T" && k2 !== "T" ? [t.workSolve] : []),
                ]
          }
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
