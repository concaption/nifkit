"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { CopyButton, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { BY_SYMBOL } from "./_eng-reference/elements";
import { hillFormula, molarMass, parseFormula, type ParseError } from "./_eng-reference/formula";

const EXAMPLES = ["Ca(OH)2", "CuSO4·5H2O", "C6H12O6", "K4[Fe(CN)6]", "(NH4)2SO4", "NaCl", "H2SO4", "C8H10N4O2"];
const NA = 6.02214076e23;
type Mode = "mass" | "moles";

const sig = (v: number, d = 6) => String(+v.toPrecision(d));

export default function MolarMassCalculator({ t, c }: ToolProps) {
  const [formula, setFormula] = useState("Ca(OH)2");
  const [mode, setMode] = useState<Mode>("mass");
  const [amount, setAmount] = useState<number | null>(10);

  const res = useMemo(() => {
    try {
      const counts = parseFormula(formula);
      const M = molarMass(counts);
      const parts = [...counts].map(([sym, n]) => {
        const el = BY_SYMBOL[sym];
        const m = el.mass * n;
        return { sym, name: el.name, n, aw: el.mass, standard: el.standard, m, pct: (m / M) * 100 };
      });
      parts.sort((a, b) => b.pct - a.pct);
      const atoms = parts.reduce((s, p) => s + p.n, 0);
      return { ok: true as const, M, parts, atoms, hill: hillFormula(counts), radioactive: parts.some((p) => !p.standard) };
    } catch (e) {
      const err = e as ParseError;
      if (!err?.code) return { ok: false as const, msg: String(e) };
      return { ok: false as const, msg: fmt(t[`err_${err.code}`], { x: err.detail }) };
    }
  }, [formula, t]);

  const conv = res.ok && amount !== null ? (mode === "mass" ? { g: amount, mol: amount / res.M } : { g: amount * res.M, mol: amount }) : null;

  const summary = res.ok
    ? [
        `${formula}: ${sig(res.M, 7)} g/mol`,
        `${t.hill}: ${res.hill}`,
        ...res.parts.map((p) => `${p.sym} x ${+p.n.toFixed(4)}: ${p.m.toFixed(4)} g/mol, ${p.pct.toFixed(3)}%`),
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Input label={t.formula} value={formula} onChange={(e) => setFormula(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" className="font-mono" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.examples}</span>
          {EXAMPLES.map((x) => (
            <Button key={x} size="sm" variant="ghost" onClick={() => setFormula(x)} className="font-mono" dir="ltr">
              {x}
            </Button>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.syntax}</p>
      </div>

      {!res.ok ? (
        <ErrorText msg={res.msg} />
      ) : (
        <>
          <Stats>
            <Stat label={t.molarMass} value={<span dir="ltr">{sig(res.M, 7)} g/mol</span>} live />
            <Stat label={t.hill} value={<span dir="ltr" className="font-mono">{res.hill}</span>} />
            <Stat label={t.atoms} value={<span dir="ltr">{+res.atoms.toFixed(4)}</span>} />
            <Stat label={t.elements} value={res.parts.length} />
          </Stats>
          {res.radioactive && <p className="text-xs text-semantic-warning">{t.radioactive}</p>}

          <div className="panel overflow-x-auto p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">{t.composition}</caption>
              <thead>
                <tr className="border-b border-border text-text-secondary">
                  <th className="px-3 py-2 text-start font-medium">{t.element}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.count}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.atomicWeight}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.massContribution}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.massPercent}</th>
                </tr>
              </thead>
              <tbody>
                {res.parts.map((p) => (
                  <tr key={p.sym} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap px-3 py-1.5">
                      <span className="font-semibold text-text-primary" dir="ltr">
                        {p.sym}
                      </span>{" "}
                      <span className="text-text-secondary">{p.name}</span>
                    </td>
                    <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">{+p.n.toFixed(4)}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">{p.standard ? p.aw : `[${p.aw}]`}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">{p.m.toFixed(4)}</td>
                    <td className="min-w-40 px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                          <div className="h-full rounded-full bg-brand-primary" style={{ width: `${p.pct}%` }} />
                        </div>
                        <span className="w-16 text-end tabular-nums" dir="ltr">{p.pct.toFixed(3)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <CopyButton text={summary} c={c} />
          </div>

          <div className="panel space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.converter}</h2>
            <Segmented label={t.converter} value={mode} onChange={setMode} options={[{ value: "mass", label: t.fromMass }, { value: "moles", label: t.fromMoles }]} />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label={mode === "mass" ? t.massG : t.amountMol} value={amount} onChange={setAmount} min={0} step={0.001} allowEmpty suffix={mode === "mass" ? "g" : "mol"} />
              {conv && (
                <Stats className="sm:grid-cols-1 lg:grid-cols-1">
                  <Stat label={mode === "mass" ? t.amountMol : t.massG} value={<span dir="ltr">{mode === "mass" ? `${sig(conv.mol)} mol` : `${sig(conv.g)} g`}</span>} />
                  <Stat label={t.particles} value={<span dir="ltr">{(conv.mol * NA).toExponential(4)}</span>} />
                </Stats>
              )}
            </div>
          </div>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
