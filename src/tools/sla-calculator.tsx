"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable } from "./_utilities-3/ui";

type Mode = "uptime" | "downtime" | "composite" | "budget";
const DAY = 86400;
const PERIODS = { day: DAY, week: 7 * DAY, month: 30.436875 * DAY, quarter: 91.310625 * DAY, year: 365.2425 * DAY } as const;
type Period = keyof typeof PERIODS;
const NINES = ["90", "95", "99", "99.5", "99.9", "99.95", "99.99", "99.999", "99.9999"];

function dur(sec: number) {
  if (!Number.isFinite(sec)) return "-";
  if (sec < 1) return `${(sec * 1000).toFixed(sec < 0.01 ? 2 : 0)} ms`;
  const d = Math.floor(sec / DAY);
  const h = Math.floor((sec % DAY) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, (s >= 0.05 || (!d && !h && !m)) && `${!d && !h && !m && s < 10 ? Number(s.toFixed(1)) : Math.floor(s)}s`].filter(Boolean).join(" ");
}

const pct = (v: number, digits = 4) => `${Number((v * 100).toFixed(digits))}%`;
let rid = 10;

export default function SlaCalculator({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("uptime");
  const [sla, setSla] = useState("99.95");
  const [down, setDown] = useState<number | null>(30);
  const [downPeriod, setDownPeriod] = useState<Period>("month");
  const [parts, setParts] = useState(() => [
    { id: 1, name: t.exLb, pct: "99.99", n: 1 },
    { id: 2, name: t.exApp, pct: "99.5", n: 3 },
    { id: 3, name: t.exDb, pct: "99.95", n: 1 },
  ]);
  const [slo, setSlo] = useState("99.9");
  const [windowDays, setWindowDays] = useState<number | null>(30);
  const [used, setUsed] = useState<number | null>(12);
  const [elapsed, setElapsed] = useState<number | null>(10);

  const a = Math.min(100, Math.max(0, Number(sla))) / 100;
  const slaOk = sla.trim() !== "" && Number.isFinite(Number(sla));

  const composite = useMemo(() => {
    let total = 1;
    const rows = parts.map((p) => {
      const av = Math.min(100, Math.max(0, Number(p.pct) || 0)) / 100;
      const eff = 1 - Math.pow(1 - av, Math.max(1, p.n));
      total *= eff;
      return { ...p, eff };
    });
    return { rows, total };
  }, [parts]);

  const sloA = Math.min(100, Math.max(0, Number(slo) || 0)) / 100;
  const budgetSec = (windowDays ?? 30) * DAY * (1 - sloA);
  const usedSec = (used ?? 0) * 60;
  const consumed = budgetSec > 0 ? usedSec / budgetSec : 0;
  const burn = elapsed && windowDays ? consumed / ((elapsed ?? 0) / windowDays) : 0;

  const setPart = (id: number, p: Partial<(typeof parts)[number]>) => setParts((ps) => ps.map((x) => (x.id === id ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={mode}
        onChange={setMode}
        options={(["uptime", "downtime", "composite", "budget"] as Mode[]).map((m) => ({ value: m, label: t[`m_${m}`] }))}
      />

      {mode === "uptime" && (
        <>
          <div className="panel space-y-3">
            <Input label={t.slaPct} value={sla} onChange={(e) => setSla(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" dir="ltr" />
            <div className="flex flex-wrap gap-2">
              {NINES.map((n) => (
                <Button key={n} size="sm" variant={sla === n ? "primary" : "secondary"} onClick={() => setSla(n)}>
                  <span dir="ltr">{n}%</span>
                </Button>
              ))}
            </div>
          </div>
          {slaOk && (
            <DataTable
              caption={t.allowedDowntime}
              head={[t.period, t.allowedDowntime, t.requiredUptime]}
              rows={(Object.keys(PERIODS) as Period[]).map((p) => [t[`p_${p}`], dur(PERIODS[p] * (1 - a)), dur(PERIODS[p] * a)])}
            />
          )}
          <p className="text-xs text-text-tertiary">{t.periodNote}</p>
        </>
      )}

      {mode === "downtime" && (
        <>
          <div className="panel grid gap-4 sm:grid-cols-2">
            <NumberField label={t.downtimeMinutes} value={down} onChange={setDown} min={0} step={1} />
            <Select label={t.per} value={downPeriod} onChange={(v) => setDownPeriod(v as Period)} options={(Object.keys(PERIODS) as Period[]).map((p) => ({ value: p, label: t[`p_${p}`] }))} />
          </div>
          <Stats>
            <Stat label={t.achieved} value={pct(Math.max(0, 1 - ((down ?? 0) * 60) / PERIODS[downPeriod]))} live />
            <Stat label={t.nines} value={(-Math.log10(Math.max(1e-12, ((down ?? 0) * 60) / PERIODS[downPeriod]))).toFixed(2)} />
          </Stats>
          <DataTable
            caption={t.equivalent}
            head={[t.period, t.sameRate]}
            rows={(Object.keys(PERIODS) as Period[]).map((p) => [t[`p_${p}`], dur(((down ?? 0) * 60 * PERIODS[p]) / PERIODS[downPeriod])])}
          />
        </>
      )}

      {mode === "composite" && (
        <>
          <div className="panel space-y-3">
            <p className="text-xs text-text-tertiary">{t.compositeHint}</p>
            {composite.rows.map((p, i) => (
              <div key={p.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.5fr_8rem_8rem_7rem_auto]">
                <div className="col-span-2 sm:col-span-1">
                  <Input aria-label={`${t.component} ${i + 1}`} placeholder={t.component} value={p.name} onChange={(e) => setPart(p.id, { name: e.target.value })} />
                </div>
                <Input aria-label={`${t.slaPct} ${i + 1}`} value={p.pct} onChange={(e) => setPart(p.id, { pct: e.target.value.replace(/[^\d.]/g, "") })} inputMode="decimal" dir="ltr" />
                <NumberField aria-label={`${t.replicas} ${i + 1}`} value={p.n} onChange={(v) => setPart(p.id, { n: v ?? 1 })} min={1} max={20} suffix="x" />
                <span className="self-center text-sm tabular-nums text-text-secondary" dir="ltr">
                  {pct(p.eff, 5)}
                </span>
                <IconButton label={`${t.remove} ${i + 1}`} onClick={() => setParts((ps) => ps.filter((x) => x.id !== p.id))}>
                  <Trash2 />
                </IconButton>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setParts((ps) => [...ps, { id: rid++, name: "", pct: "99.9", n: 1 }])}>
              <Plus className="me-1.5 h-4 w-4" />
              {t.addComponent}
            </Button>
          </div>
          <Stats>
            <Stat label={t.compositeSla} value={pct(composite.total, 5)} live />
            <Stat label={fmt(t.downtimePer, { period: t.p_month })} value={dur(PERIODS.month * (1 - composite.total))} />
            <Stat label={fmt(t.downtimePer, { period: t.p_year })} value={dur(PERIODS.year * (1 - composite.total))} />
          </Stats>
          <p className="text-xs text-text-tertiary">{t.compositeNote}</p>
        </>
      )}

      {mode === "budget" && (
        <>
          <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label={t.sloPct} value={slo} onChange={(e) => setSlo(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" dir="ltr" />
            <NumberField label={t.windowDays} value={windowDays} onChange={setWindowDays} min={1} max={366} />
            <NumberField label={t.usedMinutes} value={used} onChange={setUsed} min={0} step={0.5} />
            <NumberField label={t.elapsedDays} value={elapsed} onChange={setElapsed} min={0} max={windowDays ?? 366} />
          </div>
          <Stats>
            <Stat label={t.budget} value={dur(budgetSec)} />
            <Stat label={t.remaining} value={usedSec > budgetSec ? `-${dur(usedSec - budgetSec)}` : dur(budgetSec - usedSec)} live />
            <Stat label={t.consumed} value={`${(consumed * 100).toFixed(1)}%`} />
            <Stat label={t.burnRate} value={`${burn.toFixed(2)}x`} hint={burn > 1 ? t.burnFast : t.burnOk} />
          </Stats>
          <div className="panel">
            <div className="h-3 w-full overflow-hidden rounded-full bg-surface-elevated" role="progressbar" aria-label={t.consumed} aria-valuenow={Math.round(consumed * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${consumed > 1 ? "bg-semantic-error" : consumed > 0.75 ? "bg-semantic-warning" : "bg-semantic-success"}`} style={{ width: `${Math.min(100, consumed * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.budgetNote}</p>
          </div>
        </>
      )}
    </div>
  );
}
