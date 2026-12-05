"use client";
// One converter UI for every unit family in this pack: one value converts to every unit live,
// with from/to + swap, a precision control, the headline answer and a tile per unit.
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Copy, Check as CheckIcon } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, copyText, type Common } from "../kit";
import { cn } from "@/lib/utils";
import { parseNum, parsePrecision, plainP, safeGet, safeSet, show, type Precision } from "./num";
import { fromBase, toBase, type Unit } from "./units";
import { Num, PrecisionSelect } from "./ui";
import { useUnitPreset } from "@/lib/unit-preset";

const PREC_KEY = "nifkit:conv2:precision";

export function usePrecision() {
  const [p, setP] = useState("auto");
  useEffect(() => {
    const s = safeGet(PREC_KEY);
    if (s) setP(s);
  }, []);
  return [p, (v: string) => (setP(v), safeSet(PREC_KEY, v))] as const;
}

function TileCopy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={label}
      size="sm"
      variant="ghost"
      disabled={!text}
      onClick={(e) => {
        e.stopPropagation();
        copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <CheckIcon size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </IconButton>
  );
}

export function UnitConverter({
  units,
  t,
  c,
  initial = "1",
  from: from0,
  to: to0,
  validate,
  extra,
  note,
}: {
  units: Unit[];
  t: Record<string, string>;
  c: Common;
  initial?: string;
  from: string;
  to: string;
  /** Returns an error message for a value (in the "from" unit) that makes no sense, or null. */
  validate?: (n: number, from: Unit) => string | null;
  /** Extra panel below, given the value in base units (NaN when invalid) and the precision. */
  extra?: (base: number, p: Precision) => ReactNode;
  note?: ReactNode;
}) {
  // ?from=&to= (or a unit-pair page preset) overrides the defaults when the ids exist here.
  const preset = useUnitPreset((id) => units.some((x) => x.id === id));
  const [from, setFrom] = useState(preset.from ?? from0);
  const [to, setTo] = useState(preset.to ?? to0);
  const [val, setVal] = useState(initial);
  const [ps, setPs] = usePrecision();
  const p = parsePrecision(ps);
  const U = (id: string) => units.find((x) => x.id === id) ?? units[0];
  const name = (x: Unit) => {
    const n = t["u_" + x.id];
    return n ? `${n} (${x.sym})` : x.sym;
  };
  const opts = units.map((x) => ({ value: x.id, label: name(x) }));
  const n = parseNum(val);
  const err = Number.isFinite(n) && validate ? validate(n, U(from)) : null;
  const base = Number.isFinite(n) && !err ? toBase(U(from), n) : NaN;
  const conv = (id: string) => (Number.isFinite(base) ? fromBase(U(id), base) : NaN);
  const res = conv(to);
  const oneTo = fromBase(U(to), toBase(U(from), 1));

  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,0.7fr)]">
        <Num label={t.value} value={val} onChange={setVal} invalid={!!val.trim() && !Number.isFinite(n)} />
        <Select className="py-2.5 text-sm" label={t.from} value={from} onChange={setFrom} options={opts} searchable={opts.length > 12} />
        <div className="-my-2 flex justify-center sm:hidden lg:my-0 lg:flex lg:pb-px">
          <IconButton
            label={t.swap}
            variant="secondary"
            size="md"
            className="h-[42px] w-[42px]"
            onClick={() => {
              setFrom(to);
              setTo(from);
              if (Number.isFinite(res)) setVal(plainP(res, "auto"));
            }}
          >
            <ArrowLeftRight size={16} aria-hidden="true" className="rotate-90 lg:rotate-0" />
          </IconButton>
        </div>
        <Select className="py-2.5 text-sm" label={t.to} value={to} onChange={setTo} options={opts} searchable={opts.length > 12} />
        <PrecisionSelect value={ps} onChange={setPs} t={t} />
      </div>
      <ErrorText msg={err ?? (val.trim() && !Number.isFinite(n) ? t.invalid : null)} />
      <div className="panel flex flex-wrap items-center justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
        <div className="min-w-0">
          <div className="break-words text-[26px] font-semibold leading-9 tracking-tight tabular-nums text-text-primary [overflow-wrap:anywhere]" dir="ltr">
            {Number.isFinite(base) ? (
              <>
                <span className="text-text-secondary">
                  {show(n, "auto")} {U(from).sym} =
                </span>{" "}
                {show(res, p)} {U(to).sym}
              </>
            ) : (
              "-"
            )}
          </div>
          {Number.isFinite(oneTo) && U(from).f && U(to).f && (
            <div className="mt-1 text-sm text-text-secondary" dir="ltr">
              1 {U(from).sym} = {show(oneTo, "auto")} {U(to).sym}
            </div>
          )}
        </div>
        <CopyButton text={plainP(res, p)} c={c} />
      </div>
      {note}
      {extra?.(base, p)}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.allUnits}</h2>
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {units
            .filter((x) => x.id !== from)
            .map((x) => {
              const v = conv(x.id);
              return (
                <div
                  key={x.id}
                  className={cn(
                    "flex min-w-0 items-center gap-1 rounded-xl border bg-surface-card shadow-xs transition-colors hover:border-border-hover",
                    x.id === to ? "border-brand-primary" : "border-border",
                  )}
                >
                  <button type="button" onClick={() => setTo(x.id)} aria-pressed={x.id === to} className="min-w-0 flex-1 rounded-xl p-3 text-start focus-visible:shadow-focus focus-visible:outline-none">
                    <div className="truncate text-xs text-text-secondary">{name(x)}</div>
                    <div className="break-all font-mono text-[15px] tabular-nums text-text-primary" dir="ltr">
                      {show(v, p)}
                    </div>
                  </button>
                  <div className="pe-2">
                    <TileCopy text={plainP(v, p)} label={`${c.copy} ${name(x)}`} />
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
