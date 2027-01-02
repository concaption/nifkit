"use client";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { AlertCircle, Check as CheckIcon, Plus, Trash2, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, Controls, CopyButton, DataTable, Panel, ResultHero, Segmented, Stat, Stats, fmt, useUrlState, type Common, type ToolProps } from "./kit";
import { Note, Qty, Working } from "./_eng-electrical/ui";
import { DEFAULT_DOD, buildPack, capacity, changeCapacityUnit, chargePlan, flightTier, leadAcidHours, loadTotals, readNumber, realWatts, runtimeHours, splitHours, usableWh, type CapacityUnit, type Chemistry, type FlightTier } from "./_eng-electrical/power-budget";

type T = Record<string, string>;
type Mode = "convert" | "runtime" | "charge" | "pack";
const MODES: Mode[] = ["convert", "runtime", "charge", "pack"];
const UNITS: CapacityUnit[] = ["mAh", "Ah", "Wh"];
const VOLTS = ["3.2", "3.7", "7.4", "12", "24", "48"];
const COMMON_MAH = [3000, 5000, 10000, 20000, 27000, 30000];
/** The month the airline limits below describe. Update it whenever the rules are looked up again. */
const FLIGHT_RULES_DATE = Date.UTC(2026, 9, 1);

/* ------------------------------------------------------------------ numbers ------------------------------------------------------------------ */

const lang = () => (typeof document !== "undefined" && document.documentElement.lang) || "en";

/** The decimal sign typed in the page language. */
const decimalSign = () => (new Intl.NumberFormat(lang()).formatToParts(1.5).some((p) => p.type === "decimal" && p.value === ",") ? "," : ".");

/** A number for reading, in the page language with Latin digits. */
function show(n: number): string {
  if (!Number.isFinite(n)) return "-";
  const opts: Intl.NumberFormatOptions = Math.abs(n) < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: Math.abs(n) >= 1000 ? 1 : 2 };
  return new Intl.NumberFormat(lang(), { numberingSystem: "latn", ...opts }).format(n);
}

function duration(t: T, hours: number): string {
  const { d, h, m } = splitHours(hours);
  if (d) return fmt(h ? t.durDH : t.durD, { d: show(d), h });
  if (h) return fmt(m ? t.durHM : t.durH, { h, m });
  return m ? fmt(t.durM, { m }) : t.durUnder;
}

type Rule = { max: number; zero?: boolean; int?: boolean };
type Num = { v: number; err: string | null };

/** Read one field: its value, or what is wrong with it. */
function check(t: T, text: string, { max, zero, int }: Rule): Num {
  const v = readNumber(text, decimalSign());
  const err = !text.trim()
    ? t.errEmpty
    : Number.isNaN(v)
      ? t.errNumber
      : v < 0 || (v === 0 && !zero)
        ? t.errPositive
        : v > max
          ? fmt(t.errMax, { n: show(max) })
          : int && !Number.isInteger(v)
            ? t.errWhole
            : null;
  return { v, err };
}
const allOk = (...f: Num[]) => f.every((x) => !x.err);

const AMOUNT: Rule = { max: 1e9 };
const VOLT: Rule = { max: 10000 };
const PERCENT: Rule = { max: 100 };
const COUNT: Rule = { max: 1000, int: true };

/* ---------------------------------------------------------------- shared parts ---------------------------------------------------------------- */

function NumInput({ label, num, text, set, suffix, hint, className }: { label: string; num: Num; text: string; set: (s: string) => void; suffix?: ReactNode; hint?: ReactNode; className?: string }) {
  return <Qty label={label} value={text} onChange={set} suffix={suffix} invalid={!!num.err} hint={num.err ? <span className="text-semantic-error">{num.err}</span> : hint} className={className} />;
}

const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;

function Warn({ children }: { children: ReactNode }) {
  return (
    <div role="status">
      <Note tone="warn">{children}</Note>
    </div>
  );
}

/** Battery type, depth of discharge and efficiency. Picking a type fills in its usual depth of discharge. */
function useReserve(t: T, dodHint: string) {
  const [chem, setChem] = useState<Chemistry>("lead");
  const [dodText, setDod] = useState(String(DEFAULT_DOD.lead * 100));
  const [effText, setEff] = useState("90");
  const dod = check(t, dodText, PERCENT);
  const eff = check(t, effText, PERCENT);
  const fields = (
    <>
      <ChipGroup
        label={t.chemistry}
        showLabel
        value={chem}
        onChange={(v) => {
          setChem(v);
          setDod(String(DEFAULT_DOD[v] * 100));
        }}
        options={[
          { value: "lead", label: t.lead },
          { value: "lifepo4", label: "LiFePO4", dir: "ltr" },
          { value: "liion", label: "Li-ion", dir: "ltr" },
        ]}
      />
      <NumInput label={t.dod} num={dod} text={dodText} set={setDod} suffix="%" hint={dodHint} />
      <NumInput label={t.inverterEff} num={eff} text={effText} set={setEff} suffix="%" hint={t.inverterEffHint} />
    </>
  );
  return { chem, dod, eff, fields };
}

/** Runtime headline, with the shorter lead-acid figure when the load is high for the battery. */
function RuntimeHero({ t, c, hours, wh, drain, chem }: { t: T; c: Common; hours: number; wh: number; drain: number; chem: Chemistry }) {
  const real = chem === "lead" ? leadAcidHours(hours, wh, drain) : hours;
  const text = duration(t, hours);
  const lower = duration(t, real);
  return <ResultHero live label={t.runtime} value={text} valueDir="auto" sub={lower !== text ? fmt(t.leadEstimate, { time: lower }) : undefined} action={<CopyButton text={text} c={c} />} />;
}

/* ------------------------------------------------------------------- convert ------------------------------------------------------------------- */

function Flight({ t, wh }: { t: T; wh: number }) {
  const tier = flightTier(wh);
  const tiers: { id: FlightTier; range: string; text: string; icon: ReactNode; on: string }[] = [
    { id: "ok", range: t.flyOkRange, text: t.flyOk, icon: <CheckIcon size={16} aria-hidden="true" />, on: "border-semantic-success/50 bg-semantic-success-muted text-semantic-success-muted-foreground" },
    { id: "approval", range: t.flyApprovalRange, text: t.flyApproval, icon: <AlertCircle size={16} aria-hidden="true" />, on: "border-semantic-warning/50 bg-semantic-warning-muted text-semantic-warning-muted-foreground" },
    { id: "no", range: t.flyNoRange, text: t.flyNo, icon: <X size={16} aria-hidden="true" />, on: "border-semantic-error/50 bg-semantic-error-muted text-semantic-error-muted-foreground" },
  ];
  const date = new Intl.DateTimeFormat(lang(), { year: "numeric", month: "long", timeZone: "UTC", calendar: "gregory", numberingSystem: "latn" }).format(FLIGHT_RULES_DATE);
  return (
    <Panel className="space-y-3" data-flight={tier}>
      <h2 className="text-sm font-medium text-text-primary">{t.flyTitle}</h2>
      <ul className="grid gap-2 sm:grid-cols-3">
        {tiers.map((x) => {
          const on = x.id === tier;
          return (
            <li key={x.id} aria-current={on || undefined} className={cn("rounded-xl border p-3 text-sm", on ? x.on : "border-border text-text-secondary")}>
              <div className="flex items-center gap-2 font-semibold">
                {x.icon}
                {x.range}
              </div>
              <p className="mt-1">{x.text}</p>
              {on && <p className="mt-2 text-xs font-semibold">{fmt(t.flyYours, { wh: show(wh) })}</p>}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-text-primary">{t.flyCarryOn}</p>
      <p className="text-xs text-text-tertiary">{fmt(t.flyDate, { date })}</p>
    </Panel>
  );
}

function Convert({ t, c }: { t: T; c: Common }) {
  const [text, setText] = useState("20000");
  const [unit, setUnit] = useState<CapacityUnit>("mAh");
  const [voltText, setVolt] = useState("3.7");
  useUrlState({
    amount: { value: text, default: "20000", set: setText, maxLen: 20 },
    unit: { value: unit as string, default: "mAh", set: (v: string) => UNITS.includes(v as CapacityUnit) && setUnit(v as CapacityUnit) },
    volts: { value: voltText, default: "3.7", set: setVolt, maxLen: 20 },
  });
  const amount = check(t, text, AMOUNT);
  const volts = check(t, voltText, VOLT);
  const ok = allOk(amount, volts);
  const r = capacity(amount.v, unit, volts.v);
  const byUnit: Record<CapacityUnit, string> = { mAh: `${show(r.mah)} mAh`, Ah: `${show(r.ah)} Ah`, Wh: `${show(r.wh)} Wh` };
  const main: CapacityUnit = unit === "Wh" ? "mAh" : "Wh";
  const V = `${show(volts.v)} V`;

  // Keep describing the same battery when the unit changes.
  function changeUnit(u: CapacityUnit) {
    setText(changeCapacityUnit(text, unit, u, volts.err ? NaN : volts.v, decimalSign()));
    setUnit(u);
  }

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <NumInput label={t.capacity} num={amount} text={text} set={setText} suffix={unit} />
          <Segmented label={t.unit} showLabel value={unit} onChange={changeUnit} options={UNITS.map((u) => ({ value: u, label: u }))} />
          <NumInput label={t.voltage} num={volts} text={voltText} set={setVolt} suffix="V" />
        </div>
        <ChipGroup label={t.commonVolts} showLabel="inline" value={VOLTS.find((v) => Number(v) === volts.v) ?? null} onChange={setVolt} options={VOLTS.map((v) => ({ value: v, label: `${show(Number(v))} V`, dir: "ltr" as const }))} />
        <p className="text-xs text-text-tertiary">{t.voltsHint}</p>
      </Panel>
      {ok ? (
        <>
          <ResultHero live label={main === "Wh" ? t.energy : t.capacity} value={byUnit[main]} sub={<Ltr>{UNITS.filter((u) => u !== main).map((u) => byUnit[u]).join(" = ")}</Ltr>} action={<CopyButton text={byUnit[main]} c={c} />} />
          <Flight t={t} wh={r.wh} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Working
              title={t.working}
              lines={
                unit === "mAh"
                  ? ["Wh = mAh ÷ 1000 × V", `${byUnit.mAh} ÷ 1000 = ${byUnit.Ah}`, `${byUnit.Ah} × ${V} = ${byUnit.Wh}`]
                  : unit === "Ah"
                    ? ["Wh = Ah × V", `${byUnit.Ah} × ${V} = ${byUnit.Wh}`, `${byUnit.Ah} × 1000 = ${byUnit.mAh}`]
                    : ["mAh = Wh ÷ V × 1000", `${byUnit.Wh} ÷ ${V} = ${byUnit.Ah}`, `${byUnit.Ah} × 1000 = ${byUnit.mAh}`]
              }
            />
            <DataTable
              dense
              maxHeight={null}
              title={fmt(t.commonSizes, { v: show(volts.v) })}
              columns={[
                { header: "mAh", numeric: true, align: "start" },
                { header: "Ah", numeric: true },
                { header: "Wh", numeric: true },
              ]}
              rows={COMMON_MAH.map((m) => {
                const x = capacity(m, "mAh", volts.v);
                return [show(m), show(x.ah), show(x.wh)];
              })}
            />
          </div>
        </>
      ) : (
        <Warn>{t.fix}</Warn>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- runtime ------------------------------------------------------------------- */

type Row = { id: number; name: string; watts: string; qty: string; use: string };
type Use = "duty" | "hours";
/** Common devices: watts while running and the share of time they run. */
const DEVICES: [string, number, number][] = [
  ["d_led", 10, 100],
  ["d_router", 20, 100],
  ["d_laptop", 60, 100],
  ["d_tv", 100, 100],
  ["d_fan", 50, 100],
  ["d_fridge", 150, 35],
  ["d_cpap", 40, 100],
  ["d_phone", 10, 100],
  ["d_pc", 300, 100],
];

function LoadRuntime({ t, c }: { t: T; c: Common }) {
  const [voltText, setVolt] = useState("12");
  const [capText, setCap] = useState("100");
  const [unit, setUnit] = useState<CapacityUnit>("Ah");
  const reserve = useReserve(t, t.dodHint);
  const nextId = useRef(3);
  const [use, setUse] = useState<Use>("duty");
  const [rows, setRows] = useState<Row[]>([
    { id: 1, name: t.d_led, watts: "10", qty: "4", use: "100" },
    { id: 2, name: t.d_router, watts: "20", qty: "1", use: "100" },
  ]);
  const volts = check(t, voltText, VOLT);
  const cap = check(t, capText, AMOUNT);
  const full = use === "duty" ? 100 : 24;
  const useRule: Rule = { max: full, zero: true };
  const loads = rows.map((r) => ({ watts: check(t, r.watts, { max: 1e7, zero: true }), qty: check(t, r.qty, { max: 1000, zero: true, int: true }), use: check(t, r.use, useRule) }));
  const ok = allOk(volts, cap, reserve.dod, reserve.eff, ...loads.flatMap((l) => [l.watts, l.qty, l.use]));
  const total = loadTotals(loads.map((l) => ({ watts: l.watts.v, qty: l.qty.v, duty: l.use.v / full })));
  const wh = capacity(cap.v, unit, volts.v).wh;
  const usable = usableWh(wh, reserve.dod.v / 100, reserve.eff.v / 100);
  const hours = runtimeHours(usable, total.average);
  const drain = (w: number) => w / (reserve.eff.v / 100);

  const setRow = (id: number, patch: Partial<Row>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (name: string, watts: number, duty: number) => setRows((l) => [...l, { id: nextId.current++, name, watts: String(watts), qty: "1", use: String(use === "duty" ? duty : Number((duty * 0.24).toFixed(1))) }]);
  function changeUse(u: Use) {
    if (u === use) return;
    const k = u === "hours" ? 0.24 : 1 / 0.24;
    setRows((l) =>
      l.map((r, i) => {
        const x = loads[i].use;
        return x.err ? r : { ...r, use: String(Number((x.v * k).toFixed(2))) };
      }),
    );
    setUse(u);
  }

  return (
    <>
      <Panel className="space-y-4">
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <NumInput label={t.batteryVolts} num={volts} text={voltText} set={setVolt} suffix="V" />
          <NumInput label={t.capacity} num={cap} text={capText} set={setCap} suffix={unit} />
          <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={UNITS.map((u) => ({ value: u, label: u }))} />
          {reserve.fields}
        </div>
      </Panel>
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-text-primary">{t.loads}</h2>
          <Segmented
            label={t.useAs}
            value={use}
            onChange={changeUse}
            options={[
              { value: "duty", label: t.useDuty },
              { value: "hours", label: t.useHours },
            ]}
          />
        </div>
        {rows.length === 0 && <p className="py-4 text-center text-sm text-text-tertiary">{t.noLoads}</p>}
        {rows.map((r, i) => (
          <div key={r.id} data-load="" className="grid grid-cols-2 items-start gap-3 border-b border-border pb-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div className="col-span-2 sm:col-span-1">
              <Input label={t.device} value={r.name} onChange={(e) => setRow(r.id, { name: e.target.value })} maxLength={80} dir="auto" autoComplete="off" />
            </div>
            <NumInput label={t.watts} num={loads[i].watts} text={r.watts} set={(s) => setRow(r.id, { watts: s })} suffix="W" />
            <NumInput label={t.qty} num={loads[i].qty} text={r.qty} set={(s) => setRow(r.id, { qty: s })} />
            <NumInput label={use === "duty" ? t.onTime : t.hoursDay} num={loads[i].use} text={r.use} set={(s) => setRow(r.id, { use: s })} suffix={use === "duty" ? "%" : t.h} />
            <IconButton label={`${c.remove} ${r.name}`.trim()} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} className="mt-7 justify-self-end">
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="md" variant="secondary" className="gap-1.5" onClick={() => add("", 50, 100)}>
            <Plus size={15} aria-hidden="true" />
            {t.addLoad}
          </Button>
          <Select
            aria-label={t.addCommon}
            placeholder={t.addCommon}
            value=""
            onChange={(v) => {
              const d = DEVICES.find((x) => x[0] === v);
              if (d) add(t[d[0]], d[1], d[2]);
            }}
            containerClassName="w-full sm:w-64"
            options={DEVICES.map(([k, w]) => ({ value: k, label: t[k], description: `${w} W` }))}
          />
        </div>
        <p className="text-xs text-text-tertiary">{t.loadHint}</p>
      </Panel>
      {!ok ? (
        <Warn>{t.fix}</Warn>
      ) : !(total.average > 0) ? (
        <Warn>{t.needLoad}</Warn>
      ) : (
        <>
          <RuntimeHero t={t} c={c} hours={hours} wh={wh} drain={drain(total.average)} chem={reserve.chem} />
          <Stats>
            <Stat label={t.usable} value={<Ltr>{show(usable)} Wh</Ltr>} hint={fmt(t.ofTotal, { wh: show(wh) })} />
            <Stat label={t.average} value={<Ltr>{show(total.average)} W</Ltr>} hint={fmt(t.perDay, { wh: show(total.whPerDay) })} />
            <Stat label={t.allOn} value={<Ltr>{show(total.peak)} W</Ltr>} hint={fmt(t.allOnHint, { time: duration(t, runtimeHours(usable, total.peak)) })} />
            <Stat label={t.batteryAmps} value={<Ltr>{show(drain(total.peak) / volts.v)} A</Ltr>} hint={t.batteryAmpsHint} />
          </Stats>
          <Working
            title={t.working}
            lines={[
              unit === "Wh" ? null : unit === "mAh" ? `${show(cap.v)} mAh ÷ 1000 × ${show(volts.v)} V = ${show(wh)} Wh` : `${show(cap.v)} Ah × ${show(volts.v)} V = ${show(wh)} Wh`,
              `${show(wh)} Wh × ${show(reserve.dod.v)}% × ${show(reserve.eff.v)}% = ${show(usable)} Wh`,
              `${show(usable)} Wh ÷ ${show(total.average)} W = ${show(hours)} h`,
            ]}
          />
        </>
      )}
      {reserve.chem === "lead" && <Note>{t.leadNote}</Note>}
    </>
  );
}

function UpsRuntime({ t, c }: { t: T; c: Common }) {
  const [voltText, setVolt] = useState("12");
  const [ahText, setAh] = useState("9");
  const [countText, setCount] = useState("2");
  const [loadText, setLoad] = useState("200");
  const [unit, setUnit] = useState<"W" | "VA">("W");
  const [pfText, setPf] = useState("0.6");
  const reserve = useReserve(t, t.upsDodHint);
  const volts = check(t, voltText, VOLT);
  const ah = check(t, ahText, AMOUNT);
  const count = check(t, countText, COUNT);
  const load = check(t, loadText, { max: 1e7 });
  const pf = check(t, pfText, { max: 1 });
  const ok = allOk(volts, ah, count, load, reserve.dod, reserve.eff) && (unit === "W" || !pf.err);
  const watts = realWatts(load.v, unit, pf.v);
  const wh = volts.v * ah.v * count.v;
  const usable = usableWh(wh, reserve.dod.v / 100, reserve.eff.v / 100);
  const hours = runtimeHours(usable, watts);
  return (
    <>
      <Panel>
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <NumInput label={t.eachVolts} num={volts} text={voltText} set={setVolt} suffix="V" />
          <NumInput label={t.eachAh} num={ah} text={ahText} set={setAh} suffix="Ah" />
          <NumInput label={t.batteries} num={count} text={countText} set={setCount} hint={t.batteriesHint} />
          <NumInput label={t.upsLoad} num={load} text={loadText} set={setLoad} suffix={unit} />
          <Segmented
            label={t.loadUnit}
            showLabel
            value={unit}
            onChange={setUnit}
            options={[
              { value: "W", label: "W" },
              { value: "VA", label: "VA" },
            ]}
          />
          {unit === "VA" ? <NumInput label={t.pf} num={pf} text={pfText} set={setPf} hint={t.pfHint} /> : <div className="max-sm:hidden" />}
          {reserve.fields}
        </div>
      </Panel>
      {ok ? (
        <>
          <RuntimeHero t={t} c={c} hours={hours} wh={wh} drain={watts / (reserve.eff.v / 100)} chem={reserve.chem} />
          <Stats className="lg:grid-cols-3">
            <Stat label={t.totalEnergy} value={<Ltr>{show(wh)} Wh</Ltr>} />
            <Stat label={t.usable} value={<Ltr>{show(usable)} Wh</Ltr>} />
            <Stat label={t.realLoad} value={<Ltr>{show(watts)} W</Ltr>} />
          </Stats>
          <Working
            title={t.working}
            lines={[
              `${show(volts.v)} V × ${show(ah.v)} Ah × ${show(count.v)} = ${show(wh)} Wh`,
              unit === "VA" && `${show(load.v)} VA × ${show(pf.v)} = ${show(watts)} W`,
              `${show(wh)} Wh × ${show(reserve.dod.v)}% × ${show(reserve.eff.v)}% = ${show(usable)} Wh`,
              `${show(usable)} Wh ÷ ${show(watts)} W = ${show(hours)} h`,
            ]}
          />
        </>
      ) : (
        <Warn>{t.fix}</Warn>
      )}
      {reserve.chem === "lead" && <Note>{t.leadNote}</Note>}
    </>
  );
}

function Runtime({ t, c }: { t: T; c: Common }) {
  const [kind, setKind] = useState<"loads" | "ups">("loads");
  return (
    <div className="space-y-4">
      <Segmented
        label={t.runtimeFor}
        value={kind}
        onChange={setKind}
        options={[
          { value: "loads", label: t.kindLoads },
          { value: "ups", label: t.kindUps },
        ]}
      />
      <div hidden={kind !== "loads"} className="space-y-4">
        <LoadRuntime t={t} c={c} />
      </div>
      <div hidden={kind !== "ups"} className="space-y-4">
        <UpsRuntime t={t} c={c} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- charge -------------------------------------------------------------------- */

function Charge({ t, c }: { t: T; c: Common }) {
  const [capText, setCap] = useState("20000");
  const [unit, setUnit] = useState<CapacityUnit>("mAh");
  const [voltText, setVolt] = useState("3.7");
  const [chargerText, setCharger] = useState("18");
  const [by, setBy] = useState<"W" | "A">("W");
  const [fromText, setFrom] = useState("0");
  const [toText, setTo] = useState("100");
  const [effText, setEff] = useState("85");
  const cap = check(t, capText, AMOUNT);
  const volts = check(t, voltText, VOLT);
  const charger = check(t, chargerText, { max: 1e7 });
  const from = check(t, fromText, { max: 100, zero: true });
  const to = check(t, toText, PERCENT);
  const eff = check(t, effText, PERCENT);
  const ok = allOk(cap, volts, charger, from, to, eff);
  const size = capacity(cap.v, unit, volts.v);
  const watts = by === "W" ? charger.v : charger.v * volts.v;
  const r = chargePlan(size.wh, watts, from.v / 100, to.v / 100, eff.v / 100);
  const text = ok ? duration(t, r.hours) : "";
  return (
    <div className="space-y-4">
      <Panel>
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <NumInput label={t.capacity} num={cap} text={capText} set={setCap} suffix={unit} />
          <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={UNITS.map((u) => ({ value: u, label: u }))} />
          <NumInput label={t.batteryVolts} num={volts} text={voltText} set={setVolt} suffix="V" />
          <NumInput label={t.charger} num={charger} text={chargerText} set={setCharger} suffix={by} hint={by === "W" ? t.chargerWHint : t.chargerAHint} />
          <Segmented
            label={t.chargerUnit}
            showLabel
            value={by}
            onChange={setBy}
            options={[
              { value: "W", label: t.wattsW },
              { value: "A", label: t.ampsA },
            ]}
          />
          <NumInput label={t.chargeEff} num={eff} text={effText} set={setEff} suffix="%" hint={t.chargeEffHint} />
          <NumInput label={t.from} num={from} text={fromText} set={setFrom} suffix="%" />
          <NumInput label={t.to} num={to} text={toText} set={setTo} suffix="%" />
        </div>
      </Panel>
      {!ok ? (
        <Warn>{t.fix}</Warn>
      ) : from.v >= to.v ? (
        <Warn>{t.fromTo}</Warn>
      ) : (
        <>
          <ResultHero live label={t.chargeTime} value={text} valueDir="auto" sub={fmt(t.chargeSub, { from: show(from.v), to: show(to.v) })} action={<CopyButton text={text} c={c} />} />
          <Stats className="lg:grid-cols-3">
            <Stat label={t.toAdd} value={<Ltr>{show(r.whAdded)} Wh</Ltr>} hint={<Ltr>{unit === "mAh" ? `${show((r.whAdded / volts.v) * 1000)} mAh` : `${show(r.whAdded / volts.v)} Ah`}</Ltr>} />
            <Stat label={t.chargePower} value={<Ltr>{show(watts)} W</Ltr>} hint={<Ltr>{`${show(watts / volts.v)} A × ${show(volts.v)} V`}</Ltr>} />
            <Stat label={t.cRate} value={<Ltr>{show(r.cRate)} C</Ltr>} hint={t.cRateHint} />
          </Stats>
          {r.cRate > 1 && <Warn>{t.fastCharge}</Warn>}
          <Working
            title={t.working}
            lines={[
              unit === "mAh" && `${show(cap.v)} mAh ÷ 1000 × ${show(volts.v)} V = ${show(size.wh)} Wh`,
              unit === "Ah" && `${show(cap.v)} Ah × ${show(volts.v)} V = ${show(size.wh)} Wh`,
              `${show(size.wh)} Wh × (${show(to.v)}% - ${show(from.v)}%) = ${show(r.whAdded)} Wh`,
              by === "A" && `${show(charger.v)} A × ${show(volts.v)} V = ${show(watts)} W`,
              `${show(r.whAdded)} Wh ÷ (${show(watts)} W × ${show(eff.v)}%) = ${show(r.hours)} h`,
            ]}
          />
          <Note>{t.chargeNote}</Note>
        </>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- pack --------------------------------------------------------------------- */

/** Typical cells: volts, mAh, maximum amps. */
const CELLS: Record<string, [string, string, string]> = {
  cell_18650: ["3.6", "3000", "10"],
  cell_21700: ["3.6", "5000", "10"],
  cell_lfp: ["3.2", "100000", "100"],
  cell_aa: ["1.2", "2000", "2"],
};
const DRAW_S = 20;
const DRAW_P = 8;

function PackDrawing({ t, s, p }: { t: T; s: number; p: number }) {
  const label = fmt(t.packDrawing, { s: show(s), p: show(p) });
  const groups = Math.min(s, DRAW_S);
  const cells = Math.min(p, DRAW_P);
  return (
    <Panel className="min-w-0">
      <h2 className="mb-3 text-sm font-medium text-text-primary">{t.layout}</h2>
      <div dir="ltr" tabIndex={0} role="group" aria-label={t.layout} className="overflow-x-auto rounded-lg pb-2 focus-visible:shadow-focus focus-visible:outline-none">
        <div role="img" aria-label={label} className="flex w-max items-center text-sm font-semibold text-text-secondary">
          <span className="me-2">-</span>
          {Array.from({ length: groups }, (_, i) => (
            <div key={i} className="flex items-center">
              {i > 0 && <span className="h-0.5 w-3 bg-text-tertiary" />}
              <div className="flex flex-col gap-1 rounded-xl border border-border bg-surface-section p-1.5">
                {Array.from({ length: cells }, (_, j) => (
                  <div key={j} className="flex items-center">
                    <span className="h-5 w-9 rounded-md border border-brand-primary/50 bg-brand-primary/15" />
                    <span className="h-2 w-1 rounded-e-sm bg-brand-primary/50" />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <span className="ms-2">+</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-text-tertiary">
        {label}
        {(groups < s || cells < p) && ` ${fmt(t.packCut, { s: groups, p: cells })}`}
      </p>
    </Panel>
  );
}

function Pack({ t, c }: { t: T; c: Common }) {
  const [voltText, setVolt] = useState("3.6");
  const [capText, setCap] = useState("3000");
  const [unit, setUnit] = useState<"mAh" | "Ah">("mAh");
  const [ampText, setAmp] = useState("10");
  const [sText, setS] = useState("4");
  const [pText, setP] = useState("2");
  const volts = check(t, voltText, VOLT);
  const cap = check(t, capText, AMOUNT);
  const amps = check(t, ampText, { max: 100000 });
  const s = check(t, sText, COUNT);
  const p = check(t, pText, COUNT);
  const ok = allOk(volts, cap, amps, s, p);
  const ah = capacity(cap.v, unit, volts.v).ah;
  const r = buildPack({ volts: volts.v, ah, amps: amps.v }, s.v, p.v);
  const name = `${s.v}S${p.v}P`;
  const summary = `${name}: ${show(r.volts)} V, ${show(r.ah)} Ah, ${show(r.wh)} Wh, ${show(r.amps)} A`;
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <ChipGroup
          label={t.cellPresets}
          showLabel="inline"
          onPick={(k: string) => {
            const [v, m, a] = CELLS[k];
            setVolt(v);
            setCap(m);
            setUnit("mAh");
            setAmp(a);
          }}
          options={Object.keys(CELLS).map((k) => ({ value: k, label: t[k], dir: "auto" as const }))}
        />
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <NumInput label={t.cellVolts} num={volts} text={voltText} set={setVolt} suffix="V" />
          <NumInput label={t.cellCap} num={cap} text={capText} set={setCap} suffix={unit} />
          <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={(["mAh", "Ah"] as const).map((u) => ({ value: u, label: u }))} />
          <NumInput label={t.cellAmps} num={amps} text={ampText} set={setAmp} suffix="A" hint={t.cellAmpsHint} />
          <NumInput label={t.series} num={s} text={sText} set={setS} suffix="S" hint={t.seriesHint} />
          <NumInput label={t.parallel} num={p} text={pText} set={setP} suffix="P" hint={t.parallelHint} />
        </div>
      </Panel>
      {ok ? (
        <>
          <ResultHero live label={fmt(t.packOf, { name })} value={`${show(r.volts)} V, ${show(r.ah)} Ah`} sub={<Ltr>{show(r.wh)} Wh</Ltr>} action={<CopyButton text={summary} c={c} />} />
          <Stats>
            <Stat label={t.energy} value={<Ltr>{show(r.wh)} Wh</Ltr>} />
            <Stat label={t.cells} value={<Ltr>{show(r.cells)}</Ltr>} hint={<Ltr>{`${show(s.v)} × ${show(p.v)}`}</Ltr>} />
            <Stat label={t.maxAmps} value={<Ltr>{show(r.amps)} A</Ltr>} />
            <Stat label={t.maxWatts} value={<Ltr>{show(r.watts)} W</Ltr>} />
          </Stats>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <PackDrawing t={t} s={s.v} p={p.v} />
            <Working
              title={t.working}
              lines={[
                `${show(volts.v)} V × ${show(s.v)} = ${show(r.volts)} V`,
                `${show(ah)} Ah × ${show(p.v)} = ${show(r.ah)} Ah`,
                `${show(r.volts)} V × ${show(r.ah)} Ah = ${show(r.wh)} Wh`,
                `${show(amps.v)} A × ${show(p.v)} = ${show(r.amps)} A`,
              ]}
            />
          </div>
        </>
      ) : (
        <Warn>{t.fix}</Warn>
      )}
      <Note tone="warn">{t.packNote}</Note>
    </div>
  );
}

/* --------------------------------------------------------------------- tool --------------------------------------------------------------------- */

export default function BatteryCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("convert");
  useUrlState({ mode: { value: mode as string, default: "convert", set: (v: string) => MODES.includes(v as Mode) && setMode(v as Mode) } });
  // Every mode stays mounted, so switching back and forth keeps what was typed.
  const views: Record<Mode, ReactNode> = { convert: <Convert t={t} c={c} />, runtime: <Runtime t={t} c={c} />, charge: <Charge t={t} c={c} />, pack: <Pack t={t} c={c} /> };
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: t[`m_${m}`] }))} />
      </Controls>
      {MODES.map((m) => (
        <div key={m} hidden={m !== mode} data-mode={m}>
          {views[m]}
        </div>
      ))}
    </div>
  );
}
