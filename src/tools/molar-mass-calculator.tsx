"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { CopyButton, DataTable, ErrorText, ProgressBar, Stat, Stats, fmt, type ToolProps } from "./kit";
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

          <DataTable
            caption={t.composition}
            maxHeight={null}
            columns={[
              {
                header: t.element,
                render: (p: (typeof res.parts)[number]) => (
                  <>
                    <span className="font-semibold text-text-primary" dir="ltr">
                      {p.sym}
                    </span>{" "}
                    <span className="text-text-secondary">{p.name}</span>
                  </>
                ),
              },
              { header: t.count, numeric: true, render: (p: (typeof res.parts)[number]) => +p.n.toFixed(4) },
              { header: t.atomicWeight, numeric: true, render: (p: (typeof res.parts)[number]) => (p.standard ? p.aw : `[${p.aw}]`) },
              { header: t.massContribution, numeric: true, render: (p: (typeof res.parts)[number]) => p.m.toFixed(4) },
              {
                header: t.massPercent,
                width: "10rem",
                render: (p: (typeof res.parts)[number]) => (
                  <span className="flex items-center gap-2">
                    <ProgressBar value={p.pct} max={100} size="sm" className="flex-1" />
                    <span className="w-16 text-end tabular-nums" dir="ltr">
                      {p.pct.toFixed(3)}%
                    </span>
                  </span>
                ),
              },
            ]}
            rows={res.parts}
            rowKey={(p) => p.sym}
          />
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
