"use client";
import { useState } from "react";
import type { ToolProps } from "./kit";
import { CopyButton } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { ANGLE } from "./_converters-2/units";
import { parseNum, plainP, show } from "./_converters-2/num";
import { KV, ModeSwitch, Num } from "./_converters-2/ui";

/** Decimal degrees -> D° M′ S″ with `dp` decimals on the seconds (carry handled). */
function toDms(deg: number, dp = 2) {
  const sign = deg < 0 ? -1 : 1;
  const a = Math.abs(deg);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = Number(((a - d - m / 60) * 3600).toFixed(dp));
  if (s >= 60) {
    s -= 60;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  return { sign, d, m, s: Number(s.toFixed(dp)) };
}

function DmsPanel({ t, c }: { t: Record<string, string>; c: ToolProps["c"] }) {
  const [d, setD] = useState("40");
  const [m, setM] = useState("26");
  const [s, setS] = useState("46");
  const [hem, setHem] = useState<"pos" | "neg">("pos");
  const D = parseNum(d || "0"),
    M = parseNum(m || "0"),
    S = parseNum(s || "0");
  const valid = Number.isFinite(D) && Number.isFinite(M) && Number.isFinite(S) && M >= 0 && S >= 0;
  const dec = valid ? (hem === "neg" ? -1 : 1) * (Math.abs(D) + M / 60 + S / 3600) * (D < 0 ? -1 : 1) : NaN;
  return (
    <div className="panel space-y-4">
      <h2 className="text-sm font-medium text-text-primary">{t.dmsToDecimal}</h2>
      <div className="grid items-end gap-4 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
        <Num label={t.degrees} value={d} onChange={setD} suffix="°" />
        <Num label={t.minutes} value={m} onChange={setM} suffix="′" />
        <Num label={t.seconds} value={s} onChange={setS} suffix="″" />
        <ModeSwitch
          value={hem}
          onChange={setHem}
          label={t.direction}
          options={[
            { value: "pos", label: t.posDir },
            { value: "neg", label: t.negDir },
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono text-[20px] font-semibold tabular-nums text-text-primary" dir="ltr">
          {Number.isFinite(dec) ? `${show(dec, 8)}°` : "-"}
        </div>
        <CopyButton text={Number.isFinite(dec) ? plainP(dec, 8) : ""} c={c} />
      </div>
      <p className="text-xs text-text-tertiary">{t.dmsHint}</p>
    </div>
  );
}

export default function AngleConverter({ t, c }: ToolProps) {
  return (
    <div className="space-y-4">
      <UnitConverter
        units={ANGLE}
        t={t}
        c={c}
        from="deg"
        to="rad"
        initial="45"
        extra={(deg) => {
          if (!Number.isFinite(deg)) return null;
          const x = toDms(deg);
          const dms = `${x.sign < 0 ? "-" : ""}${x.d}° ${x.m}′ ${x.s}″`;
          const norm = ((deg % 360) + 360) % 360;
          const r = (deg * Math.PI) / 180;
          const tan = Math.abs(Math.cos(r)) < 1e-12 ? NaN : Math.tan(r);
          return (
            <div className="grid gap-4 lg:grid-cols-2">
              <KV
                rows={[
                  [t.dms, <span key="d" className="inline-flex items-center gap-2">{dms}</span>],
                  [t.normalized, `${show(norm, 8)}°`],
                  [t.piRad, `${show(deg / 180, 8)}π rad`],
                ]}
              />
              <KV
                rows={[
                  ["sin", show(Math.abs(Math.sin(r)) < 1e-15 ? 0 : Math.sin(r), 10)],
                  ["cos", show(Math.abs(Math.cos(r)) < 1e-15 ? 0 : Math.cos(r), 10)],
                  ["tan", Number.isFinite(tan) ? show(Math.abs(tan) < 1e-15 ? 0 : tan, 10) : t.undefinedValue],
                ]}
              />
            </div>
          );
        }}
      />
      <DmsPanel t={t} c={c} />
    </div>
  );
}
