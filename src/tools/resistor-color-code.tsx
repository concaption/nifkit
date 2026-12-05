"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Diagram } from "./eng-plot";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type ESeries, eNearest, fmtSI, inSeries } from "./_eng-electrical/num";
import { type BandCount, type Colour, DIGIT_COLOURS, MULT_COLOURS, SWATCH, TEMPCO, TEMPCO_COLOURS, TOL, TOL_COLOURS, decode, encode, roles } from "./_eng-electrical/rcode";
import { Headline, Note, Qty, U, qv, statFit } from "./_eng-electrical/ui";

const DEFAULTS: Record<BandCount, Colour[]> = {
  4: ["yellow", "violet", "red", "gold"],
  5: ["brown", "black", "black", "red", "brown"],
  6: ["brown", "black", "black", "red", "brown", "brown"],
};

function Chips({ options, value, onChange, t, label }: { options: Colour[]; value: Colour; onChange: (c: Colour) => void; t: Record<string, string>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={t["c_" + c]}
          title={t["c_" + c]}
          onClick={() => onChange(c)}
          className={cn(
            "grid h-8 w-8 place-items-center rounded-full border transition-shadow focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10",
            value === c ? "border-brand-primary ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card" : "border-border hover:border-border-hover",
          )}
          style={{ background: c === "none" ? undefined : SWATCH[c] }}
        >
          {c === "none" && <span className="text-[10px] text-text-tertiary">-</span>}
        </button>
      ))}
    </div>
  );
}

function ResistorDrawing({ bands, ariaLabel }: { bands: Colour[]; ariaLabel: string }) {
  const n = bands.length;
  const x0 = 150,
    w = 260;
  // value bands evenly from the left; tolerance (and tempco) grouped at the right after a gap
  const head = n === 6 ? n - 2 : n - 1;
  const xs = bands.map((_, i) => (i < head ? x0 + 34 + i * 32 : x0 + w - 50 - (n - 1 - i) * 30));
  return (
    <Diagram width={560} height={150} ariaLabel={ariaLabel} exportName="resistor-bands">
      <line x1={20} y1={75} x2={540} y2={75} stroke="#9ca3af" strokeWidth={5} strokeLinecap="round" />
      <rect x={x0} y={35} width={w} height={80} rx={34} fill="#e8d3a8" stroke="#b08d57" strokeWidth={2} />
      {bands.map((c, i) =>
        c === "none" ? null : <rect key={i} x={xs[i]} y={35} width={16} height={80} fill={SWATCH[c]} stroke="rgba(0,0,0,0.25)" strokeWidth={0.5} />,
      )}
    </Diagram>
  );
}

export default function ResistorColorCode({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"decode" | "encode">("decode");
  const [n, setN] = useState<BandCount>(4);
  const [bands, setBands] = useState<Colour[]>(DEFAULTS[4]);
  const [val, setVal] = useState("4.7");
  const [unit, setUnit] = useState("k");
  const [tolC, setTolC] = useState<Colour>("gold");
  const [tcC, setTcC] = useState<Colour>("brown");

  const changeN = (k: BandCount) => {
    setN(k);
    setBands(DEFAULTS[k]);
    setTolC(k === 4 ? "gold" : "brown");
  };

  const r = roles(n);
  const roleLabel = (i: number) => {
    const role = r[i];
    const digitNo = r.slice(0, i + 1).filter((x) => x === "digit").length;
    return role === "digit" ? fmt(t.digitBand, { n: digitNo }) : role === "mult" ? t.multBand : role === "tol" ? t.tolBand : t.tempcoBand;
  };
  const optsFor = (i: number) => (r[i] === "digit" ? DIGIT_COLOURS : r[i] === "mult" ? MULT_COLOURS : r[i] === "tol" ? TOL_COLOURS.filter((x) => n === 4 || x !== "none") : TEMPCO_COLOURS);

  // encode
  const sig = n === 4 ? 2 : 3;
  const target = qv(val, U.ohm, unit);
  const enc = mode === "encode" ? encode(target, sig) : null;
  const encBands: Colour[] | null = enc ? [...enc.colours, tolC, ...(n === 6 ? [tcC] : [])] : null;
  const shown = mode === "decode" ? bands : encBands ?? DEFAULTS[n];

  const dec = mode === "decode" ? decode(bands, n) : enc ? { ohms: enc.value, tol: TOL[tolC] ?? 20, tempco: n === 6 ? TEMPCO[tcC] ?? null : null } : null;
  const series: ESeries = dec && dec.tol >= 10 ? "E12" : dec && dec.tol >= 5 ? "E24" : dec && dec.tol >= 2 ? "E48" : dec && dec.tol >= 1 ? "E96" : "E192";
  const near = dec ? eNearest(dec.ohms, series) : null;
  const std = dec ? inSeries(dec.ohms, series) : false;
  const colourName = (k: Colour) => t["c_" + k];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          options={[
            { value: "decode", label: t.decode },
            { value: "encode", label: t.encode },
          ]}
        />
        <Segmented
          value={String(n) as "4" | "5" | "6"}
          onChange={(v) => changeN(Number(v) as BandCount)}
          label={t.bands}
          options={[
            { value: "4", label: fmt(t.nBands, { n: 4 }) },
            { value: "5", label: fmt(t.nBands, { n: 5 }) },
            { value: "6", label: fmt(t.nBands, { n: 6 }) },
          ]}
        />
      </Controls>

      <div className="panel">
        <ResistorDrawing bands={shown} ariaLabel={shown.map(colourName).join(", ")} />
        <p className="mt-2 text-center text-sm text-text-secondary">{shown.map(colourName).join(" · ")}</p>
      </div>

      {mode === "decode" ? (
        <div className="panel space-y-4">
          {bands.map((b, i) => (
            <Field key={i} label={`${fmt(t.band, { n: i + 1 })}: ${roleLabel(i)} (${colourName(b)})`}>
              <Chips options={optsFor(i)} value={b} t={t} label={roleLabel(i)} onChange={(col) => setBands((bs) => bs.map((x, j) => (j === i ? col : x)))} />
            </Field>
          ))}
        </div>
      ) : (
        <Controls className="grid items-start gap-4 sm:grid-cols-3">
          <Qty label={t.resistance} value={val} onChange={setVal} units={U.ohm} unit={unit} onUnit={setUnit} hint={t.siHint} />
          <Select
            label={t.tolerance}
            value={tolC}
            onChange={(v) => setTolC(v as Colour)}
            options={TOL_COLOURS.filter((x) => n === 4 || x !== "none").map((x) => ({ value: x, label: `±${TOL[x]}% (${colourName(x)})` }))}
          />
          {n === 6 && <Select label={t.tempco} value={tcC} onChange={(v) => setTcC(v as Colour)} options={TEMPCO_COLOURS.map((x) => ({ value: x, label: `${TEMPCO[x]} ppm/K (${colourName(x)})` }))} />}
        </Controls>
      )}

      {mode === "encode" && !enc && <Note tone="warn">{t.cannotEncode}</Note>}
      {mode === "encode" && enc && !enc.exact && <Note tone="warn">{fmt(t.rounded, { sig, v: fmtSI(enc.value, "Ω") })}</Note>}

      {dec && (
        <>
          <Headline label={t.resistance} value={`${fmtSI(dec.ohms, "Ω")} ±${dec.tol}%`} copy={String(dec.ohms)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.min} value={fmtSI(dec.ohms * (1 - dec.tol / 100), "Ω")} />
            <Stat label={t.max} value={fmtSI(dec.ohms * (1 + dec.tol / 100), "Ω")} />
            {dec.tempco != null && <Stat label={t.tempco} value={`${dec.tempco} ppm/K`} hint={fmt(t.tempcoHint, { d: fmtSI((dec.ohms * dec.tempco * 1e-6) * 10, "Ω") })} />}
            <Stat
              label={fmt(t.standard, { s: series })}
              value={std ? t.yes : near ? fmtSI(near.closest, "Ω") : "-"}
              hint={std ? t.isStandard : near ? fmt(t.nearestHint, { e: (near.errPct >= 0 ? "+" : "") + near.errPct.toFixed(2) }) : undefined}
            />
          </Stats>
        </>
      )}
      <Note>{t.readNote}</Note>
    </div>
  );
}
