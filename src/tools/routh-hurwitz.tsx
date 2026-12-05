"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtC, num } from "./_eng-control-signals/complex";
import { parsePoly } from "./_eng-control-signals/parse";
import { fmtPoly, sup } from "./_eng-control-signals/poly";
import { rootCounts, routh, stableRanges } from "./_eng-control-signals/routh";
import { attempt } from "./_eng-control-signals/ui";

const EXAMPLES = [
  { key: "basic", v: "s^3 + s^2 + 2s + 8" },
  { key: "stable", v: "s^4 + 2s^3 + 3s^2 + 4s + 1" },
  { key: "eps", v: "s^5 + 2s^4 + 3s^3 + 6s^2 + 5s + 3" },
  { key: "zeroRow", v: "s^6 + 2s^5 + 8s^4 + 12s^3 + 20s^2 + 16s + 16" },
  { key: "gainK", v: "s^3 + 3s^2 + 2s + K" },
  { key: "loopK", v: "s(s+1)(s+5) + K(s+2)" },
];

const snap = (v: number, ref: number) => (Math.abs(v) < 1e-7 * Math.max(1, ref) ? 0 : v);

export default function RouthHurwitz({ t, c }: ToolProps) {
  const [src, setSrc] = useState("s^3 + s^2 + 2s + 8");
  const [K, setK] = useState<number | null>(1);
  const param = /K/.test(src);
  const kv = K ?? 0;

  const [poly, err] = useMemo(() => attempt(() => parsePoly(src, "s", param ? { K: kv } : {}), t), [src, kv, param, t]);
  const res = useMemo(() => (poly && poly.length > 1 ? routh(poly) : null), [poly]);
  const counts = useMemo(() => (poly && poly.length > 1 ? rootCounts(poly) : null), [poly]);
  const ranges = useMemo(() => {
    if (!param) return null;
    try {
      parsePoly(src, "s", { K: 1 });
    } catch {
      return null;
    }
    return stableRanges((k) => {
      try {
        return parsePoly(src, "s", { K: k });
      } catch {
        return null;
      }
    });
  }, [src, param]);

  const fmtRange = ([a, b]: [number, number]) => {
    const ref = Math.max(Math.abs(Number.isFinite(a) ? a : 0), Math.abs(Number.isFinite(b) ? b : 0));
    const f = (v: number) => (Number.isFinite(v) ? num(snap(v, ref), 6) : v > 0 ? "∞" : "-∞");
    if (!Number.isFinite(a)) return `K < ${f(b)}`;
    if (!Number.isFinite(b)) return `K > ${f(a)}`;
    return `${f(a)} < K < ${f(b)}`;
  };

  const cell = (v: number, row: { note?: string }, j: number) => (row.note === "eps" && j === 0 ? "ε" : num(v, 5));
  const tableText = res
    ? res.rows.map((r) => [`s^${r.power}`, ...r.vals.map((v, j) => cell(v, r, j))].join("\t")).join("\n") +
      `\n\n${t.signChanges}: ${res.signChanges}\n${t.verdict}: ${t["v_" + res.verdict]}`
    : "";

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-64 flex-[2]">
          <Input label={t.poly} value={src} onChange={(e) => setSrc(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" error={err ?? undefined} />
          {!err && <p className="mt-1 text-xs text-text-tertiary">{t.polyHint}</p>}
        </div>
        <Select
          label={t.example}
          containerClassName="w-full sm:w-64"
          placeholder={t.pickExample}
          value=""
          onChange={(k) => {
            const ex = EXAMPLES.find((e) => e.key === k);
            if (ex) setSrc(ex.v);
          }}
          options={EXAMPLES.map((e) => ({ value: e.key, label: t["ex_" + e.key] }))}
        />
        {param && (
          <div className="w-40">
            <NumberField label={t.kValue} value={K} onChange={setK} step={0.5} />
          </div>
        )}
      </Controls>

      {poly && poly.length < 2 && <p className="text-sm text-text-secondary">{t.constant}</p>}

      {res && counts && (
        <>
          {param && ranges && (
            <Panel className="space-y-1">
              <h2 className="text-sm font-medium text-text-primary">{t.kRange}</h2>
              <p className="font-mono text-base text-text-primary" dir="ltr">
                {ranges.length ? ranges.map(fmtRange).join("  or  ") : t.noK}
              </p>
              <p className="text-xs text-text-tertiary">{t.kRangeNote}</p>
            </Panel>
          )}
          <Panel className="space-y-2">
            <p className="font-mono text-sm text-text-primary" dir="ltr">
              {param ? `K = ${num(kv)}:  ` : ""}
              {fmtPoly(res.poly, "s", true)} = 0
            </p>
            {res.missing && <p className="text-sm text-semantic-warning">{t.necessary}</p>}
            {res.origin > 0 && <p className="text-sm text-text-secondary">{fmt(t.origin, { n: res.origin })}</p>}
          </Panel>

          <Stats>
            <Stat label={t.verdict} value={<span className={res.verdict === "stable" ? "text-semantic-success" : res.verdict === "marginal" ? "text-semantic-warning" : "text-semantic-error"}>{t["v_" + res.verdict]}</span>} />
            <Stat label={t.signChanges} value={<span dir="ltr">{res.signChanges}</span>} hint={t.signHint} />
            <Stat label={t.rhp} value={<span dir="ltr">{res.rhp}</span>} />
            <Stat label={t.jw} value={<span dir="ltr">{res.jw}</span>} hint={fmt(t.lhpHint, { n: res.lhp })} />
          </Stats>

          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-text-primary">{t.table}</h2>
              <CopyButton text={tableText} c={c} />
            </div>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm" dir="ltr">
                <tbody>
                  {res.rows.map((r, i) => (
                    <tr key={i} className={i ? "border-t border-border" : ""}>
                      <th scope="row" className="whitespace-nowrap bg-surface-section px-3 py-2 text-start font-mono font-medium text-text-secondary">
                        s{sup(r.power)}
                      </th>
                      {r.vals.map((v, j) => (
                        <td key={j} className={`whitespace-nowrap px-3 py-2 font-mono ${j === 0 ? "font-semibold " + (v < 0 ? "text-semantic-error" : "text-text-primary") : "text-text-primary"}`}>
                          {cell(v, r, j)}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-xs text-text-tertiary">
                        {r.note === "eps" && t.epsNote}
                        {r.note === "aux" && r.aux && (
                          <span>
                            {t.auxNote} <span dir="ltr" className="font-mono">A(s) = {fmtPoly(r.aux, "s", true)}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-text-tertiary">{t.ruleNote}</p>
            <p className="font-mono text-sm text-text-secondary" dir="ltr">
              {t.firstCol}: {res.rows.map((r, j) => (r.note === "eps" ? "+ε" : r.vals[0] > 0 ? "+" : r.vals[0] < 0 ? "-" : "0") + (j < res.rows.length - 1 ? " " : "")).join("")}
            </p>
          </Panel>

          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.check}</h2>
            <p className="text-sm text-text-secondary">{fmt(t.checkLine, { l: counts.lhp, r: counts.rhp, j: counts.jw })}</p>
            <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
              {counts.roots.map((r) => fmtC(r)).join(",  ")}
            </p>
          </Panel>
        </>
      )}
    </div>
  );
}
