"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, Field, KeyValue, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { DAY, fromInput, toInput } from "./dates";
import { DateInput, Readout } from "./_utilities-2/ui";
import { isoWeek } from "./_utilities-2/week";

/** Add y/m/w/d; month arithmetic clamps to the month end (Jan 31 + 1 month = Feb 28/29). */
function shift(d: Date, sign: number, y: number, m: number, w: number, dd: number, business: boolean) {
  const totalM = d.getMonth() + sign * (y * 12 + m);
  const ty = d.getFullYear() + Math.floor(totalM / 12);
  const tm = ((totalM % 12) + 12) % 12;
  const last = new Date(ty, tm + 1, 0).getDate();
  let r = new Date(ty, tm, Math.min(d.getDate(), last));
  const days = w * 7 + dd;
  if (!business) return new Date(r.getFullYear(), r.getMonth(), r.getDate() + sign * days);
  let left = days;
  while (left > 0) {
    r = new Date(r.getFullYear(), r.getMonth(), r.getDate() + sign);
    if (r.getDay() !== 0 && r.getDay() !== 6) left--;
  }
  return r;
}

const long = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

export default function AddDays({ t, c }: ToolProps) {
  const [start, setStart] = useState("");
  const [op, setOp] = useState<"add" | "sub">("add");
  const [y, setY] = useState<number | null>(0);
  const [m, setM] = useState<number | null>(0);
  const [w, setW] = useState<number | null>(0);
  const [d, setD] = useState<number | null>(30);
  const [business, setBusiness] = useState(false);
  useEffect(() => setStart((v) => v || toInput(new Date())), []);
  const numField = (v: number | null, set: (n: number | null) => void, def: number) => ({
    value: v ?? 0,
    set: (x: number) => Number.isFinite(x) && x >= 0 && set(Math.floor(x)),
    default: def,
  });
  useUrlState({
    from: { value: start === toInput(new Date()) ? "" : start, set: (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && setStart(v), default: "" },
    op: { value: op, set: (v: string) => (v === "add" || v === "sub") && setOp(v), default: "add" as "add" | "sub" },
    y: numField(y, setY, 0),
    m: numField(m, setM, 0),
    w: numField(w, setW, 0),
    d: numField(d, setD, 30),
    bd: { value: business ? "1" : "", set: (v: string) => setBusiness(v === "1"), default: "" },
  });
  const s = fromInput(start);
  const sign = op === "add" ? 1 : -1;
  const r = s ? shift(s, sign, y ?? 0, m ?? 0, w ?? 0, d ?? 0, business) : null;
  const diff = s && r ? Math.round((Date.UTC(r.getFullYear(), r.getMonth(), r.getDate()) - Date.UTC(s.getFullYear(), s.getMonth(), s.getDate())) / DAY) : 0;

  return (
    <div className="space-y-4">
      <Controls>
        <DateInput label={t.start} value={start} onChange={setStart} className="w-48" />
        <Button size="sm" variant="secondary" onClick={() => setStart(toInput(new Date()))}>
          {t.today}
        </Button>
        <Field label={t.operation}>
          <Segmented size="field"
            value={op}
            onChange={setOp}
            label={t.operation}
            options={[
              { value: "add", label: t.add },
              { value: "sub", label: t.subtract },
            ]}
          />
        </Field>
      </Controls>
      <Controls>
        <div className="w-[calc(50%-0.5rem)] sm:w-32">
          <NumberField label={t.years} value={y} onChange={setY} min={0} max={9999} />
        </div>
        <div className="w-[calc(50%-0.5rem)] sm:w-32">
          <NumberField label={t.months} value={m} onChange={setM} min={0} max={99999} />
        </div>
        <div className="w-[calc(50%-0.5rem)] sm:w-32">
          <NumberField label={t.weeks} value={w} onChange={setW} min={0} max={99999} />
        </div>
        <div className="w-[calc(50%-0.5rem)] sm:w-32">
          <NumberField label={t.days} value={d} onChange={setD} min={0} max={999999} />
        </div>
        <Check label={t.business} v={business} set={setBusiness} />
      </Controls>
      {r && s && (
        <>
          <Readout
            label={t.result}
            value={long(r)}
            mono={false}
            sub={
              <span className="inline-flex flex-wrap items-center justify-center gap-2">
                <span dir="ltr">{toInput(r)}</span>·<span>{fmt(t.week, { n: isoWeek(r).week })}</span>·<span>{fmt(t.daysApart, { n: diff })}</span>
                <CopyButton text={toInput(r)} c={c} />
              </span>
            }
          />
          <KeyValue
            title={t.quick}
            items={[7, 14, 30, 60, 90, 180, 365].map((n) => ({
              label: (
                <span className="font-mono" dir="ltr">
                  {sign > 0 ? "+" : "-"}
                  {n}
                </span>
              ),
              value: long(new Date(s.getFullYear(), s.getMonth(), s.getDate() + sign * n)),
            }))}
          />
        </>
      )}
    </div>
  );
}
