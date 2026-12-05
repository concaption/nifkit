"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { gcd } from "./_utilities/int";
import { Headline, ModeSwitch, Num } from "./_utilities/ui";

type Mode = "simplify" | "solve" | "split";

/** Scale decimal terms to integers and divide by their GCD. */
function simplify(xs: number[]): number[] | null {
  if (xs.some((x) => !Number.isFinite(x) || x < 0) || xs.every((x) => x === 0)) return null;
  const dec = Math.max(...xs.map((x) => (String(x).split(".")[1] ?? "").length));
  if (dec > 9) return null;
  const ints = xs.map((x) => BigInt(Math.round(x * 10 ** dec)));
  const g = ints.reduce((a, b) => gcd(a, b));
  return ints.map((v) => Number(v / g));
}

export default function RatioCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("simplify");
  const [terms, setTerms] = useState("1920 : 1080");
  const [pa, setPa] = useState("3");
  const [pb, setPb] = useState("4");
  const [pc, setPc] = useState("15");
  const [pd, setPd] = useState("");
  const [total, setTotal] = useState("1000");
  const [split, setSplit] = useState("2 : 3 : 5");

  const parseTerms = (s: string) => s.split(/\s*[:/,;]\s*|\s+/).filter(Boolean).map(parseNum);

  let body = null;
  if (mode === "simplify") {
    const xs = parseTerms(terms);
    const s = xs.length >= 2 ? simplify(xs) : null;
    if (s) {
      const sum = xs.reduce((a, b) => a + b, 0);
      body = (
        <>
          <Headline label={t.simplified} value={s.join(" : ")} copy={s.join(":")} c={c} />
          <Stats>
            <Stat label={t.oneTo} value={`1 : ${xs.slice(1).map((x) => nf(x / xs[0], 4)).join(" : ")}`} />
            <Stat label={t.toOne} value={`${xs.slice(0, -1).map((x) => nf(x / xs[xs.length - 1], 4)).join(" : ")} : 1`} />
            {xs.length === 2 && <Stat label={t.decimal} value={nf(xs[0] / xs[1], 6)} />}
            <Stat label={t.shares} value={xs.map((x) => `${nf((x / sum) * 100, 2)}%`).join(" / ")} />
          </Stats>
        </>
      );
    }
  } else if (mode === "solve") {
    const v = [pa, pb, pc, pd].map(parseNum);
    const blanks = v.map((x, i) => (Number.isFinite(x) ? -1 : i)).filter((i) => i >= 0);
    if (blanks.length === 1) {
      const [a, b, cc, d] = v;
      const i = blanks[0];
      // a/b = c/d
      const x = i === 0 ? (cc * b) / d : i === 1 ? (a * d) / cc : i === 2 ? (a * d) / b : (b * cc) / a;
      const names = ["A", "B", "C", "D"];
      body = Number.isFinite(x) ? <Headline label={fmt(t.solved, { x: names[i] })} value={nf(x, 8)} copy={plain(x)} c={c} /> : <p className="text-sm text-semantic-error">{t.divZero}</p>;
    } else body = <p className="text-sm text-text-tertiary">{t.leaveOneBlank}</p>;
  } else {
    const xs = parseTerms(split);
    const T = parseNum(total);
    const sum = xs.reduce((a, b) => a + b, 0);
    if (xs.length >= 2 && xs.every((x) => x >= 0) && sum > 0 && Number.isFinite(T)) {
      body = (
        <Stats>
          {xs.map((x, i) => (
            <Stat key={i} label={fmt(t.part, { n: i + 1, r: nf(x) })} value={nf((T * x) / sum, 4)} hint={`${nf((x / sum) * 100, 2)}%`} />
          ))}
        </Stats>
      );
    }
  }

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "simplify", label: t.modeSimplify },
          { value: "solve", label: t.modeSolve },
          { value: "split", label: t.modeSplit },
        ]}
      />
      {mode === "simplify" && (
        <Controls>
          <div className="w-full max-w-md">
            <label className="label" htmlFor="ratio-terms">
              {t.ratio}
            </label>
            <input id="ratio-terms" className="field tabular-nums" dir="ltr" value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="16 : 9" />
            <p className="mt-1 text-xs text-text-tertiary">{t.ratioHint}</p>
          </div>
        </Controls>
      )}
      {mode === "solve" && (
        <Panel>
          <div className="flex flex-wrap items-end gap-3" dir="ltr">
            <Num label="A" value={pa} onChange={setPa} className="w-28" />
            <span className="pb-2.5 text-lg text-text-tertiary">:</span>
            <Num label="B" value={pb} onChange={setPb} className="w-28" />
            <span className="pb-2.5 text-lg text-text-tertiary">=</span>
            <Num label="C" value={pc} onChange={setPc} className="w-28" />
            <span className="pb-2.5 text-lg text-text-tertiary">:</span>
            <Num label="D" value={pd} onChange={setPd} className="w-28" placeholder="?" />
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{t.solveHint}</p>
        </Panel>
      )}
      {mode === "split" && (
        <Controls className="grid items-start gap-4 sm:grid-cols-2">
          <Num label={t.total} value={total} onChange={setTotal} />
          <div>
            <label className="label" htmlFor="ratio-split">
              {t.ratio}
            </label>
            <input id="ratio-split" className="field tabular-nums" dir="ltr" value={split} onChange={(e) => setSplit(e.target.value)} placeholder="2 : 3" />
          </div>
        </Controls>
      )}
      {body ?? <p className="text-sm text-text-tertiary">{t.enterValues}</p>}
    </div>
  );
}
