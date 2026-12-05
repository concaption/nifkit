"use client";
import { useEffect, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fromInput, toInput } from "./dates";
import { DateInput, Readout } from "./_utilities-2/ui";
import { addDays } from "./_utilities-2/week";

const key = (d: Date) => toInput(d);

export default function WorkingDays({ t }: ToolProps) {
  const [mode, setMode] = useState<"between" | "add">("between");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [n, setN] = useState<number | null>(10);
  const [weekend, setWeekend] = useState<number[]>([0, 6]);
  const [incEnd, setIncEnd] = useState(true);
  const [hol, setHol] = useState("");
  useEffect(() => {
    const d = new Date();
    setStart(toInput(d));
    setEnd(toInput(new Date(d.getFullYear(), d.getMonth() + 1, d.getDate())));
  }, []);

  const holidays = useMemo(() => {
    const set = new Set<string>();
    let bad = 0;
    for (const line of hol.split(/[\n,;]+/)) {
      const s = line.trim().split(/\s+/)[0];
      if (!s) continue;
      const d = fromInput(s);
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(s)) set.add(key(d));
      else bad++;
    }
    return { set, bad };
  }, [hol]);

  // Weekday names in the browser's language, Monday first.
  const names = useMemo(() => [1, 2, 3, 4, 5, 6, 0].map((i) => ({ i, name: new Date(2024, 0, i === 0 ? 7 : i).toLocaleDateString(undefined, { weekday: "short" }) })), []);
  const off = (d: Date) => weekend.includes(d.getDay());

  const s = fromInput(start), e = fromInput(end);
  let res: { work: number; wk: number; holi: number; cal: number } | null = null;
  if (mode === "between" && s && e) {
    const [a, b] = s <= e ? [s, e] : [e, s];
    let work = 0, wk = 0, holi = 0, cal = 0;
    for (let d = a; incEnd ? d <= b : d < b; d = addDays(d, 1)) {
      cal++;
      if (off(d)) wk++;
      else if (holidays.set.has(key(d))) holi++;
      else work++;
      if (cal > 200000) break;
    }
    res = { work, wk, holi, cal };
  }
  let added: Date | null = null;
  if (mode === "add" && s && n !== null && weekend.length < 7) {
    let d = s, left = Math.abs(n);
    const step = n < 0 ? -1 : 1;
    while (left > 0) {
      d = addDays(d, step);
      if (!off(d) && !holidays.set.has(key(d))) left--;
    }
    added = d;
  }

  return (
    <div className="space-y-4">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "between", label: t.between },
          { value: "add", label: t.add },
        ]}
      />
      <Controls>
        <DateInput label={t.start} value={start} onChange={setStart} className="w-[calc(50%-0.5rem)] sm:w-48" />
        {mode === "between" ? (
          <>
            <DateInput label={t.end} value={end} onChange={setEnd} className="w-[calc(50%-0.5rem)] sm:w-48" />
            <Check label={t.includeEnd} v={incEnd} set={setIncEnd} />
          </>
        ) : (
          <div className="w-[calc(50%-0.5rem)] sm:w-44">
            <NumberField label={t.businessDays} value={n} onChange={setN} min={-100000} max={100000} />
          </div>
        )}
      </Controls>
      <div aria-live="polite" className="space-y-4">
      {res && (
        <>
          <Readout label={t.workingDays} value={res.work} />
          <Stats>
            <Stat label={t.calendarDays} value={res.cal} />
            <Stat label={t.weekendCount} value={res.wk} />
            <Stat label={t.holidaysCount} value={res.holi} />
            <Stat label={t.workHours} value={res.work * 8} hint={t.workHoursHint} />
          </Stats>
        </>
      )}
      {mode === "add" && weekend.length === 7 && <p className="text-sm text-semantic-error">{t.allWeekend}</p>}
      {added && <Readout label={t.resultDate} value={added.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })} mono={false} sub={toInput(added)} />}
      </div>
      <Controls>
        <Field label={t.weekendDays}>
          <div className="flex flex-wrap gap-x-3">
            {names.map(({ i, name }) => (
              <Check key={i} label={name} v={weekend.includes(i)} set={(v) => setWeekend((w) => (v ? [...w, i] : w.filter((x) => x !== i)))} />
            ))}
          </div>
        </Field>
      </Controls>
      <Panel>
        <Field label={t.holidays} hint={holidays.bad ? fmt(t.badHolidays, { n: holidays.bad }) : t.holidaysHint}>
          <textarea className="code-field min-h-24" dir="ltr" value={hol} onChange={(e) => setHol(e.target.value)} placeholder={"2026-12-25\n2027-01-01"} aria-label={t.holidays} />
        </Field>
      </Panel>
    </div>
  );
}
