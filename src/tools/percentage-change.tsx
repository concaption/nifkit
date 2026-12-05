"use client";
import { useState } from "react";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { Headline, ModeSwitch, Num } from "./_utilities/ui";

type Mode = "change" | "apply" | "reverse";

export default function PercentageChange({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("change");
  const [a, setA] = useState("80");
  const [b, setB] = useState("100");
  const [p, setP] = useState("15");
  const A = parseNum(a),
    B = parseNum(b),
    P = parseNum(p);

  let body = null;
  if (mode === "change" && Number.isFinite(A) && Number.isFinite(B)) {
    const ch = A === 0 ? NaN : ((B - A) / Math.abs(A)) * 100;
    const diff = (A + B) / 2 === 0 ? NaN : (Math.abs(B - A) / Math.abs((A + B) / 2)) * 100;
    const up = B >= A;
    body = (
      <>
        <Headline
          label={up ? t.increase : t.decrease}
          value={Number.isFinite(ch) ? `${ch >= 0 ? "+" : ""}${nf(ch, 4)}%` : t.undefinedFromZero}
          sub={Number.isFinite(ch) ? fmt(up ? t.increaseSub : t.decreaseSub, { a: nf(A), b: nf(B), p: nf(Math.abs(ch), 4) }) : undefined}
          copy={plain(ch, 10)}
          c={c}
        />
        <Stats>
          <Stat label={t.difference} value={`${B - A >= 0 ? "+" : ""}${nf(B - A)}`} />
          <Stat label={t.ratio} value={A !== 0 ? `${nf(B / A, 4)}x` : "-"} />
          <Stat label={t.pctDifference} value={`${nf(diff, 2)}%`} hint={t.pctDifferenceHint} />
          <Stat label={t.reverseChange} value={B !== 0 ? `${nf(((A - B) / Math.abs(B)) * 100, 2)}%` : "-"} hint={t.reverseChangeHint} />
        </Stats>
      </>
    );
  } else if (mode === "apply" && Number.isFinite(A) && Number.isFinite(P)) {
    const inc = A * (1 + P / 100),
      dec = A * (1 - P / 100);
    body = (
      <Stats className="sm:grid-cols-2 lg:grid-cols-2">
        <Stat label={fmt(t.plusP, { p: nf(P) })} value={nf(inc)} hint={fmt(t.byAmount, { v: nf(inc - A) })} />
        <Stat label={fmt(t.minusP, { p: nf(P) })} value={nf(dec)} hint={fmt(t.byAmount, { v: nf(A - dec) })} />
      </Stats>
    );
  } else if (mode === "reverse" && Number.isFinite(B) && Number.isFinite(P) && P !== -100) {
    const orig = B / (1 + P / 100);
    body = <Headline label={t.original} value={nf(orig)} sub={fmt(t.reverseSub, { b: nf(B), p: `${P >= 0 ? "+" : ""}${nf(P)}` })} copy={plain(orig)} c={c} />;
  }

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "change", label: t.modeChange },
          { value: "apply", label: t.modeApply },
          { value: "reverse", label: t.modeReverse },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        {mode !== "reverse" && <Num label={mode === "change" ? t.oldValue : t.value} value={a} onChange={setA} />}
        {mode !== "apply" && <Num label={mode === "change" ? t.newValue : t.finalValue} value={b} onChange={setB} />}
        {mode !== "change" && <Num label={mode === "reverse" ? t.changePct : t.percent} value={p} onChange={setP} suffix="%" hint={mode === "reverse" ? t.changePctHint : undefined} />}
      </Controls>
      {body ?? <p className="text-sm text-text-tertiary">{t.enterValues}</p>}
    </div>
  );
}
