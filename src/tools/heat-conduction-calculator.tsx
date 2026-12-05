"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot, SERIES_COLORS } from "./eng-plot";
import { Check, Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { DataTable, fmtEng, QtyField, showQ, SysInput, SysToggle, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, type Sys } from "./_eng-thermofluids/units";

type Geo = "wall" | "cyl" | "sph";
const MATS: { id: string; k: number }[] = [
  { id: "copper", k: 401 },
  { id: "aluminum", k: 237 },
  { id: "steel", k: 50 },
  { id: "stainless", k: 16 },
  { id: "concrete", k: 1.4 },
  { id: "brick", k: 0.72 },
  { id: "glass", k: 0.96 },
  { id: "gypsum", k: 0.17 },
  { id: "pvc", k: 0.19 },
  { id: "wood", k: 0.12 },
  { id: "fiberglass", k: 0.04 },
  { id: "mineralWool", k: 0.038 },
  { id: "eps", k: 0.035 },
  { id: "pu", k: 0.025 },
  { id: "custom", k: 1 },
];
type Layer = { mat: string; k: number; th: number };

export default function HeatConduction({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [geo, setGeo] = useState<Geo>("wall");
  const [layers, setLayers] = useState<Layer[]>([
    { mat: "brick", k: 0.72, th: 0.1 },
    { mat: "mineralWool", k: 0.038, th: 0.08 },
    { mat: "gypsum", k: 0.17, th: 0.013 },
  ]);
  const Tin = useQty("T", 273.15 + 21, sys);
  const Tout = useQty("T", 273.15 - 5, sys);
  const hin = useQty("hconv", 8, sys);
  const hout = useQty("hconv", 25, sys);
  const [useConv, setUseConv] = useState(true);
  const area = useQty("A", 10, sys);
  const len = useQty("L", 1, sys);
  const r1 = useQty("L", 0.025, sys, ["mm", "in"]);

  // Geometry convention: "in" side is the first layer (inside of a pipe or sphere), "out" side the last.
  const r = useMemo(() => {
    if (!layers.length) return { err: t.errLayers };
    if (layers.some((l) => !(l.k > 0) || !(l.th > 0))) return { err: t.errLayers };
    if (!Number.isFinite(Tin.si) || !Number.isFinite(Tout.si)) return { err: t.errInput };
    if (useConv && !(hin.si > 0 && hout.si > 0)) return { err: t.errH };
    const A = area.si, L = len.si, ri = r1.si;
    if (geo === "wall" && !(A > 0)) return { err: t.errInput };
    if (geo !== "wall" && !(ri > 0)) return { err: t.errInput };
    if (geo === "cyl" && !(L > 0)) return { err: t.errInput };
    const radii = [ri];
    for (const l of layers) radii.push(radii[radii.length - 1] + l.th);
    const Rlay = layers.map((l, i) => {
      if (geo === "wall") return l.th / (l.k * A);
      if (geo === "cyl") return Math.log(radii[i + 1] / radii[i]) / (2 * Math.PI * l.k * L);
      return (1 / radii[i] - 1 / radii[i + 1]) / (4 * Math.PI * l.k);
    });
    const areaAt = (rr: number) => (geo === "wall" ? A : geo === "cyl" ? 2 * Math.PI * rr * L : 4 * Math.PI * rr * rr);
    const Ri = useConv ? 1 / (hin.si * areaAt(radii[0])) : 0;
    const Ro = useConv ? 1 / (hout.si * areaAt(radii[radii.length - 1])) : 0;
    const Rtot = Ri + Ro + Rlay.reduce((a, b) => a + b, 0);
    const q = (Tin.si - Tout.si) / Rtot;
    // Node temperatures: surface in, interfaces, surface out
    const temps = [Tin.si - q * Ri];
    Rlay.forEach((R) => temps.push(temps[temps.length - 1] - q * R));
    // Temperature profile within layers
    const prof: [number, number][] = [];
    if (useConv) prof.push([geo === "wall" ? -0.15 * radii[radii.length - 1] : radii[0] * 0.85 - 0.0001, Tin.si]);
    const x0 = geo === "wall" ? 0 : radii[0];
    layers.forEach((l, i) => {
      for (let k = 0; k <= 30; k++) {
        const f = k / 30;
        const a = radii[i], b = radii[i + 1];
        const rr = a + (b - a) * f;
        let T: number;
        if (geo === "wall") T = temps[i] + (temps[i + 1] - temps[i]) * f;
        else if (geo === "cyl") T = temps[i] + ((temps[i + 1] - temps[i]) * Math.log(rr / a)) / Math.log(b / a);
        else T = temps[i] + ((temps[i + 1] - temps[i]) * (1 / a - 1 / rr)) / (1 / a - 1 / b);
        prof.push([geo === "wall" ? rr - x0 : rr, T]);
      }
    });
    const xEnd = geo === "wall" ? radii[radii.length - 1] - x0 : radii[radii.length - 1];
    if (useConv) prof.push([xEnd + 0.15 * (geo === "wall" ? xEnd : xEnd - radii[0] + 0.01), Tout.si]);
    const lastK = layers[layers.length - 1].k;
    const rcrit = geo === "cyl" ? lastK / hout.si : geo === "sph" ? (2 * lastK) / hout.si : NaN;
    return { Rlay, Ri, Ro, Rtot, q, temps, prof, radii, x0, flux: q / areaAt(radii[radii.length - 1]), fluxIn: q / areaAt(radii[0]), Uval: geo === "wall" ? 1 / (Rtot * A) : NaN, rcrit, A };
  }, [layers, Tin.si, Tout.si, hin.si, hout.si, useConv, area.si, len.si, r1.si, geo, t]);

  const ok = r && !("err" in r) ? r : null;
  const tU = sys === "si" ? "°C" : "°F";
  const xU = sys === "si" ? "mm" : "in";
  const cT = (K: number) => fromSI("T", K, tU);
  const cX = (m: number) => fromSI("Lsmall", m, xU);

  const upd = (i: number, p: Partial<Layer>) => setLayers((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const matOpts = MATS.map((m) => ({ value: m.id, label: m.id === "custom" ? t.mat_custom : `${t["mat_" + m.id]} (${m.k})` }));

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented value={geo} onChange={setGeo} label={t.geometry} showLabel options={(["wall", "cyl", "sph"] as Geo[]).map((g) => ({ value: g, label: t["geo_" + g] }))} />
        {geo === "wall" && <QtyField q={area} label={t.area} />}
        {geo === "cyl" && <QtyField q={len} label={t.length} />}
        {geo !== "wall" && <QtyField q={r1} label={t.innerRadius} />}
      </Controls>
      <Controls>
        <QtyField q={Tin} label={geo === "wall" ? t.Tin : t.TinCyl} />
        <QtyField q={Tout} label={geo === "wall" ? t.Tout : t.ToutCyl} />
        <Check label={t.useConv} v={useConv} set={setUseConv} />
        {useConv && (
          <>
            <QtyField q={hin} label={t.hin} />
            <QtyField q={hout} label={t.hout} />
          </>
        )}
        {!useConv && <p className="w-full text-xs text-text-tertiary">{t.noConvHint}</p>}
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{geo === "wall" ? t.layersWall : t.layersCyl}</h2>
          <Button size="sm" variant="secondary" disabled={layers.length >= 8} onClick={() => setLayers((l) => [...l, { mat: "steel", k: 50, th: 0.005 }])}>
            <Plus size={14} aria-hidden="true" />
            {t.addLayer}
          </Button>
        </div>
        {layers.map((l, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]">
            <Select size="md" label={fmt(t.layerN, { n: i + 1 })} value={l.mat} onChange={(m) => upd(i, { mat: m, k: m === "custom" ? l.k : MATS.find((x) => x.id === m)!.k })} options={matOpts} />
            <SysInput group="Lsmall" si={l.th} onSI={(v) => upd(i, { th: v })} sys={sys} unit={xU} label={t.thickness} />
            <SysInput group="k" si={l.k} onSI={(v) => upd(i, { k: v, mat: "custom" })} sys={sys} label="k" />
            <IconButton label={fmt(t.removeLayer, { n: i + 1 })} disabled={layers.length <= 1} onClick={() => setLayers((ls) => ls.filter((_, j) => j !== i))}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{t.layerHint}</p>
      </Panel>

      {r && "err" in r && <ErrorText msg={r.err} />}
      {ok && (
        <>
          <Stats>
            <Stat label={t.q} value={showQ("heat", ok.q, sys, ["W", "BTU/h"])} hint={geo === "cyl" ? fmt(t.perLength, { v: showQ("heat", ok.q / len.si, sys, ["W", "BTU/h"]) }) : undefined} live />
            <Stat label={t.flux} value={showQ("flux", ok.flux, sys)} hint={geo !== "wall" ? t.atOuter : undefined} />
            <Stat label={t.Rtot} value={showQ("Rth", ok.Rtot, sys)} />
            {geo === "wall" && <Stat label={t.Uvalue} value={showQ("hconv", ok.Uval, sys)} hint={fmt(t.Rvalue, { r: fmtEng(1 / ok.Uval) })} />}
            <Stat label={t.Tsin} value={showQ("T", ok.temps[0], sys)} />
            <Stat label={t.Tsout} value={showQ("T", ok.temps[ok.temps.length - 1], sys)} />
            {geo !== "wall" && useConv && <Stat label={t.rcrit} value={showQ("L", ok.rcrit, sys, ["mm", "in"])} hint={ok.radii[ok.radii.length - 1] < ok.rcrit ? t.belowCrit : t.aboveCrit} />}
          </Stats>
          <Panel className="space-y-3">
            <DataTable
              caption={t.network}
              head={[t.element, `R (${sys === "si" ? "K/W" : "h·°F/BTU"})`, t.share, `T ${t.after} (${tU})`]}
              rows={[
                ...(useConv ? [[t.convIn, fmtEng(fromSI("Rth", ok.Ri, sys === "si" ? "K/W" : "h·°F/BTU")), `${fmtEng((ok.Ri / ok.Rtot) * 100, 3)}%`, fmtEng(cT(ok.temps[0]))]] : []),
                ...layers.map((l, i) => [`${i + 1}. ${t["mat_" + l.mat]}`, fmtEng(fromSI("Rth", ok.Rlay[i], sys === "si" ? "K/W" : "h·°F/BTU")), `${fmtEng((ok.Rlay[i] / ok.Rtot) * 100, 3)}%`, fmtEng(cT(ok.temps[i + 1]))]),
                ...(useConv ? [[t.convOut, fmtEng(fromSI("Rth", ok.Ro, sys === "si" ? "K/W" : "h·°F/BTU")), `${fmtEng((ok.Ro / ok.Rtot) * 100, 3)}%`, fmtEng(cT(Tout.si))]] : []),
              ]}
            />
            <Diagram width={640} height={70} ariaLabel={t.network} exportName="thermal-resistance-network">
              {(() => {
                const items = [...(useConv ? [{ l: "1/hA", R: ok.Ri }] : []), ...layers.map((_, i) => ({ l: `R${i + 1}`, R: ok.Rlay[i] })), ...(useConv ? [{ l: "1/hA", R: ok.Ro }] : [])];
                const w = 560 / items.length;
                return (
                  <g>
                    <line x1={20} x2={620} y1={35} y2={35} stroke="var(--color-text-secondary)" />
                    <circle cx={20} cy={35} r={4} fill="#ef4444" />
                    <circle cx={620} cy={35} r={4} fill="#0ea5e9" />
                    {items.map((it, i) => {
                      const x = 40 + i * w;
                      return (
                        <g key={i}>
                          <rect x={x + 6} y={25} width={w - 12} height={20} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" />
                          <text x={x + w / 2} y={39} textAnchor="middle" fontSize="10" fill="var(--color-text-primary)">
                            {it.l}
                          </text>
                          <text x={x + w / 2} y={60} textAnchor="middle" fontSize="9" fill="var(--color-text-tertiary)">
                            {fmtEng(it.R, 3)}
                          </text>
                        </g>
                      );
                    })}
                    <text x={20} y={18} fontSize="10" fill="var(--color-text-secondary)">T∞,1</text>
                    <text x={620} y={18} textAnchor="end" fontSize="10" fill="var(--color-text-secondary)">T∞,2</text>
                  </g>
                );
              })()}
            </Diagram>
          </Panel>
          <Panel>
            <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.profile}</h2>
            <Plot
              series={[{ points: ok.prof.map(([x, T]) => [cX(x), cT(T)] as [number, number]), width: 2 }]}
              xLabel={`${geo === "wall" ? "x" : "r"} (${xU})`}
              yLabel={`T (${tU})`}
              vLines={ok.radii.map((rr) => ({ value: cX(geo === "wall" ? rr - ok.x0 : rr), color: "var(--color-text-tertiary)" }))}
              legend={false}
              exportName="conduction-temperature-profile"
              height={300}
              overlay={(s) => (
                <g>
                  {layers.map((_, i) => {
                    const a = cX(geo === "wall" ? ok.radii[i] - ok.x0 : ok.radii[i]), b = cX(geo === "wall" ? ok.radii[i + 1] - ok.x0 : ok.radii[i + 1]);
                    return <rect key={i} x={s.x(a)} y={s.inner.top} width={Math.max(0, s.x(b) - s.x(a))} height={s.inner.height} fill={SERIES_COLORS[(i + 1) % SERIES_COLORS.length]} opacity={0.08} />;
                  })}
                </g>
              )}
            />
          </Panel>
          <Working
            title={t.working}
            lines={[
              geo === "wall" ? { eq: "R_layer = L/(k·A),  R_conv = 1/(h·A)" } : geo === "cyl" ? { eq: "R_layer = ln(r2/r1)/(2π·k·L),  R_conv = 1/(h·2π·r·L)" } : { eq: "R_layer = (1/r1 - 1/r2)/(4π·k),  R_conv = 1/(h·4π·r²)" },
              ...layers.map((l, i) => ({ eq: `R${i + 1} = ${geo === "wall" ? `${fmtEng(l.th)}/(${fmtEng(l.k)}·${fmtEng(ok.A)})` : geo === "cyl" ? `ln(${fmtEng(ok.radii[i + 1])}/${fmtEng(ok.radii[i])})/(2π·${fmtEng(l.k)}·${fmtEng(len.si)})` : `(1/${fmtEng(ok.radii[i])} - 1/${fmtEng(ok.radii[i + 1])})/(4π·${fmtEng(l.k)})`} = ${fmtEng(ok.Rlay[i])} K/W` })),
              { eq: `ΣR = ${fmtEng(ok.Rtot)} K/W` },
              { eq: `q = (T∞,1 - T∞,2)/ΣR = (${fmtEng(Tin.si)} - ${fmtEng(Tout.si)})/${fmtEng(ok.Rtot)} = ${fmtEng(ok.q)} W` },
              { eq: "T(i+1) = T(i) - q·R(i)" },
            ]}
          />
        </>
      )}
    </div>
  );
}
