"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working, fx, parseList } from "./_eng-civil-industrial/ui";
import { capability, phi } from "./_eng-civil-industrial/spc";

const EXAMPLE =
  "24.982 24.996 24.993 25.068 25.044 25.076 24.961 25.067 25.040 25.036 24.993 24.999 25.018 25.026 25.008 25.048 25.050 25.023 25.031 25.061 25.029 24.988 25.023 24.981 25.067 25.039 25.012 25.029 24.991 25.050 24.952 25.049 25.045 25.039 25.028 25.008 25.008 25.018 25.101 24.990 25.031 24.986 24.989 25.071 25.043 25.004 25.025 25.038 25.019 25.066 25.044 25.036 25.041 25.026 24.989 24.999 25.022 25.026 25.003 24.992 25.003 25.008 24.993 25.020 25.009 25.029 25.049 25.023 25.074 25.029 25.076 25.029 25.005 25.041 24.951 24.990 25.012 25.000 24.997 25.002 24.972 24.985 25.021 25.024 24.989 25.001 25.031 25.008 24.986 24.953 25.030 25.021 25.085 24.981 25.018 24.974 25.065 25.039 24.993 25.038";

const RED = "#ef4444";

export default function ProcessCapability({ t }: ToolProps) {
  const [text, setText] = useState(EXAMPLE);
  const [hasL, setHasL] = useState(true);
  const [hasU, setHasU] = useState(true);
  const [hasT, setHasT] = useState(true);
  const [lsl, setLsl] = useState(24.9);
  const [usl, setUsl] = useState(25.1);
  const [target, setTarget] = useState(25);
  const [sub, setSub] = useState(5);
  const [conf, setConf] = useState("0.95");
  const [bins, setBins] = useState(0);

  const data = useMemo(() => parseList(text), [text]);
  const res = useMemo(
    () => capability({ data, lsl: hasL ? lsl : null, usl: hasU ? usl : null, target: hasT ? target : null, subgroup: sub }, Number(conf)),
    [data, hasL, hasU, hasT, lsl, usl, target, sub, conf],
  );
  const ok = typeof res === "string" ? null : res;
  const err = typeof res === "string" ? (t["err_" + res] ?? t.err_few) : null;

  const hist = useMemo(() => {
    if (!ok) return null;
    const lo0 = Math.min(ok.min, hasL ? lsl : Infinity, ok.mean - 3.5 * ok.sdOverall);
    const hi0 = Math.max(ok.max, hasU ? usl : -Infinity, ok.mean + 3.5 * ok.sdOverall);
    const k = bins > 0 ? Math.round(bins) : Math.min(30, Math.max(6, Math.ceil(Math.sqrt(ok.n))));
    // Bins span the data only; the axis extends to the specs.
    const w = (ok.max - ok.min) / k || ok.sdOverall / 2;
    const counts = Array(k).fill(0);
    for (const v of data) counts[Math.min(k - 1, Math.max(0, Math.floor((v - ok.min) / w)))]++;
    const step: [number, number][] = [[ok.min, 0]];
    counts.forEach((c, i) => step.push([ok.min + i * w, c], [ok.min + (i + 1) * w, c]));
    step.push([ok.min + k * w, 0]);
    const curve = (s: number): [number, number][] =>
      Array.from({ length: 241 }, (_, i) => {
        const x = lo0 + ((hi0 - lo0) * i) / 240;
        return [x, (ok.n * w * phi((x - ok.mean) / s)) / s];
      });
    return { lo: lo0 - (hi0 - lo0) * 0.03, hi: hi0 + (hi0 - lo0) * 0.03, step, within: curve(ok.sdWithin), overall: curve(ok.sdOverall), k };
  }, [ok, data, hasL, hasU, lsl, usl, bins]);

  const verdict = (c: number) => (c >= 1.67 ? t.vExcellent : c >= 1.33 ? t.vCapable : c >= 1 ? t.vMarginal : t.vNot);

  const working = useMemo(() => {
    if (!ok) return [] as string[];
    const n = (v: number) => fmtEng(v, 5);
    const L: string[] = ["# " + t.wSigma];
    L.push(`x̄ = ${n(ok.mean)}   n = ${ok.n}`);
    L.push(`σ_overall = s = √(Σ(x - x̄)²/(n - 1)) = ${n(ok.sdOverall)}`);
    if (ok.withinMethod === "mr") L.push(`σ_within = MR̄/d2 = ${n(ok.rbar)} / ${n(ok.d2)} = ${n(ok.sdWithin)}   (${t.wMr})`);
    else L.push(`σ_within = R̄/d2 = ${n(ok.rbar)} / ${n(ok.d2)} = ${n(ok.sdWithin)}   (${fmt(t.wSub, { n: sub })})`);
    L.push("# " + t.wIndices);
    if (hasU && hasL) L.push(`Cp = (USL - LSL)/(6σ_within) = (${n(usl)} - ${n(lsl)})/(6 × ${n(ok.sdWithin)}) = ${fx(ok.Cp, 3)}`);
    if (hasU) L.push(`Cpu = (USL - x̄)/(3σ_within) = ${fx(ok.Cpu, 3)}`);
    if (hasL) L.push(`Cpl = (x̄ - LSL)/(3σ_within) = ${fx(ok.Cpl, 3)}`);
    L.push(`Cpk = ${hasU && hasL ? "min(Cpu, Cpl)" : hasU ? "Cpu" : "Cpl"} = ${fx(ok.Cpk, 3)}`);
    if (hasU && hasL) L.push(`Pp = (USL - LSL)/(6σ_overall) = ${fx(ok.Pp, 3)}`);
    L.push(`Ppk = ${fx(ok.Ppk, 3)}   (${t.wSameOverall})`);
    if (Number.isFinite(ok.Cpm)) L.push(`Cpm = (USL - LSL)/(6·√(s² + (x̄ - T)²)) = ${fx(ok.Cpm, 3)}`);
    L.push("# " + t.wPpm);
    if (hasL) L.push(`P(x < LSL) = Φ((LSL - x̄)/σ) = Φ(${fx((lsl - ok.mean) / ok.sdWithin, 3)}) → ${n(ok.ppmWithin.below)} ppm (${t.within})`);
    if (hasU) L.push(`P(x > USL) = 1 - Φ((USL - x̄)/σ) = 1 - Φ(${fx((usl - ok.mean) / ok.sdWithin, 3)}) → ${n(ok.ppmWithin.above)} ppm (${t.within})`);
    L.push(`${t.wCi}: Ĉpk·(1 ± z·√(1/(9nĈpk²) + 1/(2(n - 1))))`);
    return L;
  }, [ok, t, sub, hasU, hasL, usl, lsl]);

  const ppmRow = (label: string, p: { below: number; above: number; total: number }) => [label, fx(p.below, 1), fx(p.above, 1), fx(p.total, 1), p.total > 0 ? fx(100 - p.total / 1e4, 4) + " %" : "100 %"];

  return (
    <div className="space-y-4">
      <Panel className="space-y-2">
        <label className="text-sm font-medium text-text-primary" htmlFor="pc-data">
          {t.data}
        </label>
        <textarea id="pc-data" className="code-field min-h-32" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        <p className="text-xs text-text-tertiary">{fmt(t.dataHint, { n: data.length })}</p>
      </Panel>

      <Controls>
        <div className="space-y-1">
          <Check label={t.lsl} v={hasL} set={setHasL} />
          {hasL && <NumIn className="w-36" ariaLabel={t.lsl} value={lsl} onChange={setLsl} />}
        </div>
        <div className="space-y-1">
          <Check label={t.usl} v={hasU} set={setHasU} />
          {hasU && <NumIn className="w-36" ariaLabel={t.usl} value={usl} onChange={setUsl} />}
        </div>
        <div className="space-y-1">
          <Check label={t.target} v={hasT} set={setHasT} />
          {hasT && <NumIn className="w-36" ariaLabel={t.target} value={target} onChange={setTarget} />}
        </div>
        <NumIn className="w-36" label={t.subgroup} value={sub} onChange={(v) => setSub(Math.round(v))} min={1} max={25} hint={t.subgroupHint} />
        <div className="w-32">
          <Select label={t.confidence} value={conf} onChange={setConf} options={["0.9", "0.95", "0.99"].map((v) => ({ value: v, label: `${Number(v) * 100} %` }))} />
        </div>
        <NumIn className="w-28" label={t.bins} value={bins} onChange={(v) => setBins(Math.round(v))} min={0} max={100} hint={t.binsHint} />
      </Controls>

      <ErrorText msg={err} />

      {ok && hist && (
        <>
          <Stats>
            {Number.isFinite(ok.Cp) && <Stat label="Cp" value={fx(ok.Cp, 3)} />}
            <Stat label="Cpk" value={fx(ok.Cpk, 3)} hint={`${verdict(ok.Cpk)} · ${Number(conf) * 100}%: ${fx(ok.cpkCi[0], 3)} to ${fx(ok.cpkCi[1], 3)}`} />
            {Number.isFinite(ok.Pp) && <Stat label="Pp" value={fx(ok.Pp, 3)} />}
            <Stat label="Ppk" value={fx(ok.Ppk, 3)} hint={`${Number(conf) * 100}%: ${fx(ok.ppkCi[0], 3)} to ${fx(ok.ppkCi[1], 3)}`} />
            {Number.isFinite(ok.Cpm) && <Stat label="Cpm" value={fx(ok.Cpm, 3)} />}
            <Stat label={t.ppmWithin} value={fmtEng(ok.ppmWithin.total, 4)} hint={`Z = ${Number.isFinite(ok.zBench) ? fx(ok.zBench, 2) : "∞"}`} />
          </Stats>
          <Stats>
            <Stat label={t.mean} value={fmtEng(ok.mean, 6)} />
            <Stat label={t.sdWithin} value={fmtEng(ok.sdWithin, 4)} />
            <Stat label={t.sdOverall} value={fmtEng(ok.sdOverall, 4)} />
            <Stat label={t.range} value={`${fmtEng(ok.min, 5)} to ${fmtEng(ok.max, 5)}`} hint={`n = ${ok.n} · ${t.skew} ${fx(ok.skew, 2)}`} />
          </Stats>

          <Panel className="space-y-1">
            <h3 className="text-sm font-semibold text-text-primary">{t.histogram}</h3>
            <Plot
              height={300}
              xDomain={[hist.lo, hist.hi]}
              series={
                [
                  { points: hist.step, area: true, color: "#64748b", width: 1, label: t.histogram },
                  { points: hist.within, color: "var(--color-brand-primary)", label: t.within },
                  { points: hist.overall, color: "#0ea5e9", dashed: true, label: t.overall },
                ] as Series[]
              }
              vLines={[
                ...(hasL ? [{ value: lsl, label: "LSL", color: RED, dashed: false }] : []),
                ...(hasU ? [{ value: usl, label: "USL", color: RED, dashed: false }] : []),
                ...(hasT ? [{ value: target, label: "T", color: "#22c55e" }] : []),
              ]}
              xLabel={t.value}
              yLabel={t.count}
              exportName="process-capability"
            />
          </Panel>

          <ResultTable head={[t.ppmBasis, t.belowLsl, t.aboveUsl, t.total, t.yield]} rows={[ppmRow(t.observed, ok.ppmObserved), ppmRow(t.expWithin, ok.ppmWithin), ppmRow(t.expOverall, ok.ppmOverall)]} />
          <Working title={t.working} lines={working} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
