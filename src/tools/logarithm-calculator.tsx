"use client";
import { useState } from "react";
import { Controls, ErrorText, Stat, Stats, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { Headline, ModeSwitch, Num } from "./_utilities/ui";

type Mode = "log" | "anti";
const parseBase = (s: string) => (s.trim().toLowerCase() === "e" ? Math.E : parseNum(s));
const baseLabel = (s: string) => (s.trim().toLowerCase() === "e" ? "e" : s.trim());

export default function LogarithmCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("log");
  const [x, setX] = useState("1000");
  const [b, setB] = useState("10");
  const [y, setY] = useState("3");
  const X = parseNum(x),
    B = parseBase(b),
    Y = parseNum(y);
  const baseOk = B > 0 && B !== 1;

  let body = null;
  let err: string | null = null;
  if (!baseOk && b.trim()) err = t.badBase;
  else if (mode === "log" && Number.isFinite(X)) {
    if (X <= 0) err = t.badX;
    else {
      const r = Math.log(X) / Math.log(B);
      const near = Math.round(r);
      const clean = Math.abs(r - near) < 1e-12 ? near : r;
      body = (
        <>
          <Headline label={`log${baseLabel(b) === "e" ? "e" : `_${baseLabel(b)}`}(${nf(X, 10)})`} value={nf(clean, 12)} sub={`${baseLabel(b)}^${nf(clean, 12)} = ${nf(X, 10)}`} copy={plain(clean, 15)} c={c} />
          <Stats className="grid-cols-1 sm:grid-cols-3 lg:grid-cols-3">
            <Stat label="ln(x)" value={nf(Math.log(X), 8)} />
            <Stat label="log10(x)" value={nf(Math.log10(X), 8)} />
            <Stat label="log2(x)" value={nf(Math.log2(X), 8)} />
          </Stats>
        </>
      );
    }
  } else if (mode === "anti" && baseOk && Number.isFinite(Y)) {
    const r = Math.pow(B, Y);
    body = <Headline label={`${baseLabel(b)}^${nf(Y, 10)}`} value={Number.isFinite(r) ? nf(r, 12) : "∞"} sub={`log(${nf(r, 12)}) = ${nf(Y, 10)}`} copy={plain(r, 15)} c={c} />;
  }

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "log", label: t.modeLog },
          { value: "anti", label: t.modeAnti },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        <Num label={t.base} value={b} onChange={setB} hint={t.baseHint} />
        {mode === "log" ? <Num label={t.x} value={x} onChange={setX} /> : <Num label={t.y} value={y} onChange={setY} />}
      </Controls>
      <ErrorText msg={err} />
      {body ?? (!err && <p className="text-sm text-text-tertiary">{t.enterValues}</p>)}
    </div>
  );
}
