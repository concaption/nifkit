"use client";
import { useEffect, useState } from "react";
import { Controls, ErrorText, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Num, Wide } from "./_utilities/ui";

const MAX = 20000;

/** Product of [a, b] by splitting in halves: far faster than a running product for big n. */
function prod(a: number, b: number): bigint {
  if (b - a < 16) {
    let r = 1n;
    for (let i = a; i <= b; i++) r *= BigInt(i);
    return r;
  }
  const m = (a + b) >> 1;
  return prod(a, m) * prod(m + 1, b);
}

function lgFact(n: number) {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log10(i);
  return s;
}

export default function FactorialCalculator({ t, c }: ToolProps) {
  const [v, setV] = useState("25");
  const [mode, setMode] = useState<"single" | "double">("single");
  const [res, setRes] = useState<{ s: string; n: number } | null>(null);
  const n = Number(v.trim());
  const valid = Number.isInteger(n) && n >= 0 && n <= MAX;

  useEffect(() => {
    if (!valid) return setRes(null);
    // Let the input paint before a big computation.
    const id = setTimeout(() => {
      let r: bigint;
      if (mode === "single") r = n < 2 ? 1n : prod(2, n);
      else {
        r = 1n;
        for (let i = n; i > 1; i -= 2) r *= BigInt(i);
      }
      setRes({ s: r.toString(), n });
    }, n > 3000 ? 30 : 0);
    return () => clearTimeout(id);
  }, [n, valid, mode]);

  const s = res?.s ?? "";
  const zeros = s.length - s.replace(/0+$/, "").length;
  const sci = s.length > 1 ? `${s[0]}.${s.slice(1, 10).replace(/0+$/, "") || "0"} × 10^${s.length - 1}` : s;
  return (
    <div className="space-y-4">
      <Controls>
        <Num label="n" value={v} onChange={setV} className="w-40" hint={`0 - ${MAX.toLocaleString()}`} />
        <div>
          <span className="label">{t.type}</span>
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.type}
            options={[
              { value: "single", label: `n! (${t.single})` },
              { value: "double", label: `n!! (${t.double})` },
            ]}
          />
        </div>
      </Controls>
      <ErrorText msg={v.trim() && !valid ? t.invalid : null} />
      {res && valid && (
        <>
          <Stats>
            <Stat label={t.digits} value={s.length.toLocaleString()} />
            <Stat label={t.trailingZeros} value={zeros.toLocaleString()} />
            <Wide>
              <Stat label={t.scientific} value={<span dir="ltr" className="text-[20px]">{sci}</span>} />
            </Wide>
            {mode === "single" && <Stat label={t.log10} value={lgFact(res.n).toFixed(4)} />}
          </Stats>
          <Output label={`${res.n}${mode === "single" ? "!" : "!!"}`} value={s} c={c} filename={`factorial-${res.n}.txt`} rows={8} />
        </>
      )}
    </div>
  );
}
