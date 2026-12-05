"use client";
import { useState } from "react";
import { Controls, ErrorText, Output, Stat, Stats, type ToolProps } from "./kit";
import { nf, parseNum, plain, sig } from "./_utilities/num";
import { Headline, ModeSwitch, Num, Wide } from "./_utilities/ui";

type Mode = "power" | "root";
const MAX_DIGITS = 100000;

export default function ExponentCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("power");
  const [x, setX] = useState("2");
  const [y, setY] = useState("64");
  const [rx, setRx] = useState("1024");
  const [rn, setRn] = useState("10");

  let body = null;
  let err: string | null = null;
  if (mode === "power") {
    const X = parseNum(x),
      Y = parseNum(y);
    if (Number.isFinite(X) && Number.isFinite(Y)) {
      const r = Math.pow(X, Y);
      const intCase = Number.isInteger(X) && Number.isInteger(Y) && Y >= 0 && Math.abs(X) > 1;
      const digits = intCase ? Math.floor(Y * Math.log10(Math.abs(X))) + 1 : 0;
      const exact = intCase && digits <= MAX_DIGITS ? (BigInt(X) ** BigInt(Y)).toString() : null;
      if (Number.isNaN(r)) err = t.complex;
      else
        body = (
          <>
            <Headline label={`${nf(X, 10)}^${nf(Y, 10)}`} value={exact && exact.length <= 40 ? BigInt(exact).toLocaleString() : nf(r, 12)} copy={exact ?? plain(r, 15)} c={c} />
            <Stats>
              <Wide>
                <Stat label={t.scientific} value={<span dir="ltr">{r === 0 ? "0" : Number.isFinite(r) ? r.toExponential(8) : exact ? `${exact[0]}.${exact.slice(1, 9)}e+${exact.length - 1}` : "∞"}</span>} />
              </Wide>
              {intCase && <Stat label={t.digits} value={digits.toLocaleString()} />}
              {Y !== 0 && X > 0 && (
                <Wide>
                  <Stat label={t.inverse} value={<span dir="ltr">{sig(Math.pow(X, -Y))}</span>} hint={`${nf(X)}^-${nf(Y)}`} />
                </Wide>
              )}
            </Stats>
            {exact && exact.length > 40 && <Output label={t.exact} value={exact} c={c} filename="power.txt" rows={5} />}
            {intCase && !exact && <p className="text-xs text-text-tertiary">{t.tooManyDigits}</p>}
          </>
        );
    }
  } else {
    const X = parseNum(rx),
      N = parseNum(rn);
    if (Number.isFinite(X) && Number.isFinite(N) && N !== 0) {
      // Odd integer roots of negatives are real.
      const oddInt = Number.isInteger(N) && Math.abs(N) % 2 === 1;
      const r = X < 0 ? (oddInt ? -Math.pow(-X, 1 / N) : NaN) : Math.pow(X, 1 / N);
      if (Number.isNaN(r)) err = t.complex;
      else {
        const rounded = Math.round(r);
        const isExact = Math.abs(Math.pow(rounded, N) - X) < 1e-9 * Math.max(1, Math.abs(X));
        body = (
          <>
            <Headline label={`${nf(N)}√${nf(X, 10)}`} value={nf(r, 12)} copy={plain(r, 15)} c={c} />
            <Stats>
              <Stat label={t.perfect} value={isExact ? t.yes : t.no} hint={isExact ? `${rounded}^${nf(N)} = ${nf(X)}` : undefined} />
              <Stat label={t.asPower} value={<span dir="ltr">{`${nf(X)}^(1/${nf(N)})`}</span>} />
              <Stat label={t.squareRoot} value={X >= 0 ? nf(Math.sqrt(X), 10) : "-"} />
              <Stat label={t.cubeRoot} value={nf(Math.cbrt(X), 10)} />
            </Stats>
          </>
        );
      }
    }
  }

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "power", label: t.modePower },
          { value: "root", label: t.modeRoot },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        {mode === "power" ? (
          <>
            <Num label={t.base} value={x} onChange={setX} />
            <Num label={t.exponent} value={y} onChange={setY} />
          </>
        ) : (
          <>
            <Num label={t.radicand} value={rx} onChange={setRx} />
            <Num label={t.degree} value={rn} onChange={setRn} hint={t.degreeHint} />
          </>
        )}
      </Controls>
      <ErrorText msg={err} />
      {body ?? (!err && <p className="text-sm text-text-tertiary">{t.enterValues}</p>)}
    </div>
  );
}
