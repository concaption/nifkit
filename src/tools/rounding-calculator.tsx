"use client";
// Rounding calculator: round to a place value, to significant figures or to the nearest multiple, with nine
// rounding modes (half up, half even/banker's, half down, ceiling, floor, truncate...), compared side by side.
// Exact BigInt decimal arithmetic, so 2.675 rounds the way it is written, not the way a float stores it.
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { ROUND_MODES, fixed, mag, parseQ, roundSig, roundToMultiple, roundToPlace, toDecimal, type Q, type RoundMode } from "./_tk-math/dec";
import { Examples } from "./_tk-math/ui";

type Kind = "place" | "sig" | "multiple";
const PLACES = [3, 2, 1, 0, -1, -2, -3]; // decimals; negative = tens, hundreds, thousands
const placeKey = (p: number) => (p >= 0 ? `p${p}` : `pm${-p}`);

function show(r: Q, dp: number) {
  return dp > 0 ? fixed(r, dp) : toDecimal(r, 0).s;
}

export default function RoundingCalculator({ t, c }: ToolProps) {
  const [x, setX] = useState("2.675");
  const [kind, setKind] = useState<Kind>("place");
  const [places, setPlaces] = useState(2);
  const [sig, setSig] = useState("3");
  const [multiple, setMultiple] = useState("0.05");
  const [mode, setMode] = useState<RoundMode>("halfUp");
  useUrlState({
    n: { value: x.trim(), set: setX, default: "2.675", maxLen: 100 },
    by: { value: kind, set: setKind, default: "place" as Kind, parse: (v) => (["place", "sig", "multiple"].includes(v) ? (v as Kind) : null) },
    dp: { value: places, set: (v: number) => Number.isInteger(v) && Math.abs(v) <= 30 && setPlaces(v), default: 2 },
    sf: { value: sig.trim(), set: setSig, default: "3" },
    m: { value: multiple.trim(), set: setMultiple, default: "0.05" },
    mode: { value: mode, set: setMode, default: "halfUp" as RoundMode, parse: (v) => ((ROUND_MODES as string[]).includes(v) ? (v as RoundMode) : null) },
  });

  const a = useMemo(() => (x.trim() ? parseQ(x) : null), [x]);
  const sf = Number(sig);
  const mq = useMemo(() => parseQ(multiple), [multiple]);
  const err = !x.trim()
    ? ""
    : !a
      ? t.badNumber
      : kind === "sig" && !(Number.isInteger(sf) && sf >= 1 && sf <= 50)
        ? t.badSig
        : kind === "multiple" && !(mq && mq.n > 0n)
          ? t.badMultiple
          : "";

  const calc = (m: RoundMode): { r: Q; text: string } | null => {
    if (!a || err) return null;
    if (kind === "place") {
      const r = roundToPlace(a, places, m);
      return { r, text: show(r, places) };
    }
    if (kind === "sig") {
      if (a.n === 0n) return { r: a, text: "0" };
      const r = roundSig(a, sf, m);
      const dp = r.n === 0n ? 0 : sf - 1 - mag(r);
      return { r, text: show(r, Math.max(0, dp)) };
    }
    const r = roundToMultiple(a, mq!, m);
    const mdp = toDecimal(mq!, 30).s.split(".")[1]?.length ?? 0;
    return { r, text: show(r, mdp) };
  };
  const main = calc(mode);

  // Explain which digit decides, for place and significant-figure rounding.
  let why = "";
  if (a && main && kind !== "multiple" && a.n !== 0n) {
    const p = kind === "place" ? places : sf - 1 - mag(a);
    const full = toDecimal(a, Math.max(p + 1, 0) + 1).s.replace("-", "");
    const [ip, fp = ""] = full.split(".");
    const digitAt = (pos: number) => (pos >= 0 ? (fp + "0".repeat(40))[pos] : (ip.padStart(40, "0"))[40 + pos]);
    const keep = digitAt(p - 1),
      next = digitAt(p);
    if (keep !== undefined && next !== undefined) why = fmt(t.why, { keep, next });
  }

  const modeOpts = ROUND_MODES.map((m) => ({ value: m, label: t[`m_${m}`] }));

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="min-w-0 flex-1 basis-48" label={t.number} value={x} onChange={setX} placeholder="2.675" />
          <Segmented label={t.roundTo} size="field" value={kind} onChange={setKind} options={[{ value: "place", label: t.byPlace }, { value: "sig", label: t.bySig }, { value: "multiple", label: t.byMultiple }]} />
        </div>
        {kind === "place" && (
          <Field label={t.place}>
            <ChipGroup label={t.place} value={places} onChange={setPlaces} options={PLACES.map((p) => ({ value: p, label: t[placeKey(p)] }))} />
          </Field>
        )}
        {kind === "sig" && <Num className="w-40" label={t.sigFigs} value={sig} onChange={setSig} />}
        {kind === "multiple" && (
          <div className="flex flex-wrap items-end gap-3">
            <Num className="w-40" label={t.multiple} value={multiple} onChange={setMultiple} />
            <Examples label={t.common} items={["0.05", "0.25", "0.5", "5", "10", "25", "100"]} onPick={setMultiple} />
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Select label={t.mode} containerClassName="w-full sm:w-72" value={mode} onChange={(v) => setMode(v as RoundMode)} options={modeOpts} />
          <Examples label={t.examples} items={["2.675", "1234.5678", "-2.5", "0.004567", "99.95"]} onPick={setX} />
        </div>
      </div>
      <ErrorText msg={err} />
      {main && (
        <>
          <ResultHero live label={t.result} value={main.text} sub={[t[`d_${mode}`], why].filter(Boolean).join(" ")} action={<CopyButton text={main.text} c={c} />} />
          <DataTable
            title={t.compare}
            rows={ROUND_MODES.map((m) => ({ m, v: calc(m)!.text }))}
            rowKey={(r) => r.m}
            rowClassName={(r) => (r.m === mode ? "bg-brand-primary-light/40" : undefined)}
            columns={[
              { header: t.mode, render: (r) => t[`m_${r.m}`] },
              { header: t.result, mono: true, align: "end", render: (r) => <span dir="ltr">{r.v}</span> },
            ]}
          />
        </>
      )}
    </div>
  );
}
