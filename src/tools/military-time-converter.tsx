"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CopyButton, ErrorText, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { parseTime, spoken, to12, to24, toMilitary } from "./_math-science/time";

const EXAMPLES = ["3:45 PM", "12:05 AM", "1545", "0730", "23:59", "12 pm"];

export default function MilitaryTimeConverter({ t, c }: ToolProps) {
  const [input, setInput] = useState("3:45 PM");
  const [hourNow, setHourNow] = useState<number | null>(null);
  useEffect(() => setHourNow(new Date().getHours()), []);
  const p = parseTime(input);
  const twelve = p ? to12(p) : null;
  const rows: [string, string][] = p && twelve
    ? [
        [t.military, toMilitary(p)],
        [t.h24, to24(p)],
        [t.h12, `${twelve.time} ${twelve.period}`],
        [t.spoken, spoken(p)],
      ]
    : [];
  const now = () => {
    const d = new Date();
    setInput(`${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`);
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-64">
            <Input label={t.time} value={input} onChange={(e) => setInput(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
          </div>
          <Button variant="secondary" onClick={now}>
            {t.now}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.examples}</span>
          {EXAMPLES.map((x) => (
            <Button key={x} size="sm" variant="ghost" className="font-mono" dir="ltr" onClick={() => setInput(x)}>
              {x}
            </Button>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.accepts}</p>
      </div>
      <ErrorText msg={!p && input.trim() ? t.invalid : null} />
      {p && (
        <div className="panel divide-y divide-border p-0" aria-live="polite">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs text-text-secondary">{label}</p>
                <p className="font-mono text-xl text-text-primary" dir="ltr">
                  {value}
                </p>
              </div>
              <CopyButton text={value} c={c} />
            </div>
          ))}
        </div>
      )}
      <div className="panel p-0">
        <p className="border-b border-border px-4 py-3 text-sm font-medium text-text-primary">{t.chart}</p>
        <div className="grid grid-cols-2 text-sm tabular-nums sm:grid-cols-4" dir="ltr">
          {Array.from({ length: 24 }, (_, h) => {
            const x = to12({ h, m: 0, s: null });
            const active = p?.h === h;
            return (
              <button
                key={h}
                type="button"
                onClick={() => setInput(`${String(h).padStart(2, "0")}00`)}
                className={cn("flex justify-between gap-2 border-b border-border px-4 py-1.5 text-start hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none sm:border-e", active && "bg-brand-primary-light font-medium")}
                aria-label={fmt(t.pick, { m: `${String(h).padStart(2, "0")}00`, h: `${x.time} ${x.period}` })}
              >
                <span className="font-mono text-text-primary">{String(h).padStart(2, "0")}00</span>
                <span className={cn("text-text-secondary", hourNow === h && "text-brand-primary")}>
                  {x.time} {x.period}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
