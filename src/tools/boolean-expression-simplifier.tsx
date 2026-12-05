"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, Mono } from "./_eng-computer/ui";
import { BoolError, bits, compile, covers, minimize, nandForm, norForm, parseBool, parseList, pattern, popcount, posStr, sopStr, type Notation } from "./_eng-computer/boolean";

const MAX_VARS = 10;

export default function BooleanExpressionSimplifier({ t, c }: ToolProps) {
  const [expr, setExpr] = useState("A'B'C + A'BC + AB'C + ABC' + ABC");
  const [dcText, setDcText] = useState("");
  const [multi, setMulti] = useState(false);
  const [nt, setNt] = useState<Notation>("prime");

  const out = useMemo(() => {
    try {
      const { ast, vars } = parseBool(expr, { multiLetter: multi });
      const n = vars.length;
      if (n > MAX_VARS) return { err: fmt(t.errTooMany, { max: MAX_VARS }) };
      const f = compile(ast, n);
      const size = 1 << n;
      const dcs = dcText.trim() ? parseList(dcText, size) : [];
      const ones: number[] = [];
      for (let r = 0; r < size; r++) if (f(r) && !dcs.includes(r)) ones.push(r);
      const m = minimize(n, ones, dcs);
      return { vars, n, ones, dcs, f, m };
    } catch (e) {
      if (e instanceof BoolError) return { err: fmt(t["err_" + e.code] ?? t.errSyntax, { max: MAX_VARS }) };
      return { err: t.errSyntax };
    }
  }, [expr, dcText, multi, t]);

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <Field label={t.expression} hint={t.syntaxHint}>
          <Input value={expr} dir="ltr" aria-label={t.expression} onChange={(e) => setExpr(e.target.value)} className="font-mono" spellCheck={false} />
        </Field>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t.dontCares} hint={t.dcHint} className="min-w-48 flex-1">
            <Input value={dcText} dir="ltr" aria-label={t.dontCares} onChange={(e) => setDcText(e.target.value)} placeholder="e.g. 3, 5" />
          </Field>
          <Select label={t.notation} size="sm" value={nt} onChange={(v) => setNt(v as Notation)} options={[{ value: "prime", label: "A'B + C" }, { value: "math", label: "¬A∧B ∨ C" }, { value: "code", label: "!A & B | C" }]} containerClassName="w-40" />
          <Check label={t.multiLetter} v={multi} set={setMulti} />
        </div>
        {"err" in out && <ErrorText msg={out.err} />}
      </Panel>
      {!("err" in out) && out.m && <Result t={t} c={c} nt={nt} {...out} />}
    </div>
  );
}

function Result({ t, c, nt, vars, n, ones, dcs, f, m }: { t: Record<string, string>; c: Record<string, string>; nt: Notation; vars: string[]; n: number; ones: number[]; dcs: number[]; f: (r: number) => 0 | 1; m: ReturnType<typeof minimize> }) {
  const { sop, pos, zeros } = m;
  const sopTexts = sop.solutions.map((s) => sopStr(s.map((i) => sop.primes[i]), vars, nt));
  const posTexts = pos.solutions.map((s) => posStr(s.map((i) => pos.primes[i]), vars, nt));
  const best = sop.solutions[0].map((i) => sop.primes[i]);
  const bestPos = pos.solutions[0].map((i) => pos.primes[i]);
  const nand = nandForm(best, vars);
  const nor = norForm(bestPos, vars);
  const size = 1 << n;
  const ttRows = Math.min(size, 256);
  const csv = [[...vars, "F"].join(",")].concat(Array.from({ length: size }, (_, r) => [...bits(r, n).split(""), dcs.includes(r) ? "X" : String(f(r))].join(","))).join("\n");

  return (
    <>
      <Panel className="space-y-4">
        <Stats>
          <Stat label={t.variables} value={<span dir="ltr">{vars.join(", ") || "-"}</span>} />
          <Stat label={t.minterms} value={ones.length} />
          <Stat label={t.primes} value={sop.primes.length} />
          <Stat label={t.classification} value={ones.length === 0 ? t.contradiction : zeros.length === 0 ? t.tautology : t.contingent} />
        </Stats>
        <div>
          <H end={<CopyButton text={sopTexts[0]} c={c} />}>{fmt(t.minSop, { n: sopTexts.length })}</H>
          <ul className="space-y-1 rounded-xl bg-surface-section px-3 py-2">
            {sopTexts.map((s, i) => (
              <li key={i}><Mono className="text-base">F = {s}</Mono></li>
            ))}
          </ul>
        </div>
        <div>
          <H end={<CopyButton text={posTexts[0]} c={c} />}>{fmt(t.minPos, { n: posTexts.length })}</H>
          <ul className="space-y-1 rounded-xl bg-surface-section px-3 py-2">
            {posTexts.map((s, i) => (
              <li key={i}><Mono className="text-base">F = {s}</Mono></li>
            ))}
          </ul>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <H end={<CopyButton text={nand.text} c={c} />}>{fmt(t.nandOnly, { g: nand.gates })}</H>
            <Mono>F = {nand.text}</Mono>
          </div>
          <div>
            <H end={<CopyButton text={nor.text} c={c} />}>{fmt(t.norOnly, { g: nor.gates })}</H>
            <Mono>F = {nor.text}</Mono>
          </div>
        </div>
        <div className="space-y-1">
          <p className="label">{t.canonical}</p>
          <div><Mono>F = Σm({ones.join(", ")}){dcs.length ? ` + d(${dcs.join(", ")})` : ""}</Mono></div>
          <div><Mono>F = ΠM({zeros.join(", ")}){dcs.length ? ` + d(${dcs.join(", ")})` : ""}</Mono></div>
        </div>
        {(sop.truncated || pos.truncated) && <p className="text-sm text-semantic-warning">{t.truncated}</p>}
      </Panel>

      <Panel>
        <H end={<CopyButton text={csv} c={c} />}>{t.truthTable}</H>
        <DataTable
          className="max-h-96"
          head={[...vars, "F"]}
          rows={Array.from({ length: ttRows }, (_, r) => [...bits(r, n).split(""), dcs.includes(r) ? "X" : <b key="f">{f(r)}</b>])}
        />
        {size > ttRows && <p className="mt-2 text-xs text-text-tertiary">{fmt(t.ttLimited, { n: ttRows, total: size })}</p>}
      </Panel>

      <Panel className="space-y-4">
        <H>{t.qmSteps}</H>
        <p className="text-sm text-text-secondary">{t.qmIntro}</p>
        {sop.columns.reduce((a, col) => a + col.length, 0) > 600 && <p className="text-sm text-text-tertiary">{t.stepsTooBig}</p>}
        {sop.columns.reduce((a, col) => a + col.length, 0) <= 600 && sop.columns.map((col, ci) => (
          <div key={ci}>
            <p className="label">{fmt(t.column, { k: ci + 1, size: 1 << ci })}</p>
            <DataTable
              head={[t.ones, t.covers, t.pattern, t.status]}
              rows={col.map((r) => [popcount(r.v), r.mins.map((x) => (dcs.includes(x) ? `(${x})` : x)).join(", "), <span key="p" className="font-mono">{pattern(r, n)}</span>, r.used ? t.combined : <Badge key="b" variant="brand">{t.prime}</Badge>])}
            />
          </div>
        ))}
        {sop.primes.length > 0 && ones.length > 0 && ones.length <= 64 && sop.primes.length <= 80 && (
          <div>
            <p className="label">{t.chart}</p>
            <DataTable
              head={[t.implicant, ...ones.map((x) => String(x))]}
              rows={sop.primes.map((p, i) => [
                <span key="n" className="whitespace-nowrap">
                  <span className="font-mono">{pattern(p, n)}</span>
                  {sop.essential.includes(i) && <span className="ms-2 text-xs font-semibold text-brand-primary">{t.essentialShort}</span>}
                </span>,
                ...ones.map((x) => (covers(p, x) ? "X" : "")),
              ])}
              highlight={(i) => (sop.essential.includes(i) ? "bg-brand-primary-light" : undefined)}
            />
            <p className="mt-2 text-xs text-text-tertiary">{t.chartNote}</p>
          </div>
        )}
      </Panel>
    </>
  );
}
