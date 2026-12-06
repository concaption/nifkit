"use client";
// One converter UI for every unit family: value + from/to with swap, the headline answer,
// and the value in every other unit of the family (click a tile to make it the target).
import { useState } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, fmt, useUrlState, type Common } from "../kit";
import { cn } from "@/lib/utils";
import { parseNum, plain, sig } from "./num";
import { GROUPS, convert } from "./units";
import { ModeSwitch, Num } from "./ui";
import { useUnitPreset } from "@/lib/unit-preset";

/** Feet and inches typed as 5'9", 5' 9, 5ft 9in or 5 ft 9.5 in, returned in feet. null when the text is not that form. */
export function parseFtIn(raw: string): number | null {
  const m = raw.trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:'|′|ft|feet|foot)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:"|″|''|in|inch|inches)?)?$/i);
  if (!m) return null;
  return Number(m[1].replace(",", ".")) + (m[2] ? Number(m[2].replace(",", ".")) / 12 : 0);
}

/** Nearest 1/16 inch as a tape-measure fraction: 3.937 -> "3 15/16". */
function inchFraction(x: number): string | null {
  const sixteenths = Math.round(x * 16);
  if (sixteenths <= 0 || Math.abs(sixteenths / 16 - x) < 1e-9) return null;
  const whole = Math.floor(sixteenths / 16);
  let num = sixteenths % 16,
    den = 16;
  if (!num) return null;
  while (num % 2 === 0) (num /= 2), (den /= 2);
  return `${whole ? `${whole.toLocaleString()} ` : ""}${num}/${den}`;
}

export function Converter({
  groups,
  t,
  c,
  initial = "1",
  from: defFrom,
  to: defTo,
}: {
  groups: string[];
  t: Record<string, string>;
  c: Common;
  initial?: string;
  /** Default units for this page when the URL or a unit-pair page does not set them (e.g. cm to in on length-converter). */
  from?: string;
  to?: string;
}) {
  // ?from=&to= (or a unit-pair page preset) picks the first group that has both units, else the one with either.
  const has = (k: string, id: string) => GROUPS[k].units.some((u) => u.id === id);
  const preset = useUnitPreset((id) => groups.some((k) => has(k, id)));
  const [gid, setGid] = useState(() => {
    const { from: a, to: b } = preset;
    return groups.find((k) => (!a || has(k, a)) && (!b || has(k, b))) ?? groups.find((k) => (a && has(k, a)) || (b && has(k, b))) ?? groups[0];
  });
  const g = GROUPS[gid];
  const [from, setFrom] = useState(() => (preset.from && has(gid, preset.from) ? preset.from : defFrom && has(gid, defFrom) && !preset.to ? defFrom : g.from));
  const [to, setTo] = useState(() => (preset.to && has(gid, preset.to) && preset.to !== from ? preset.to : defTo && has(gid, defTo) && defTo !== from && !preset.from ? defTo : g.to));
  const [val, setVal] = useState(initial);
  // ?v= sets the value; the URL then follows value and units so the page link reopens this conversion.
  // Units are written only once they differ from what the page opened with (unit-pair pages keep clean
  // URLs), or when the URL already had them; ?from/?to are read by useUnitPreset above.
  const [opened] = useState(() => ({ f: from, t: to }));
  useUrlState({
    v: { value: val.trim(), set: setVal, default: initial, parse: (v) => (Number.isFinite(parseNum(v)) || parseFtIn(v) != null ? v.slice(0, 40) : null) },
    from: { value: from, default: opened.f, sticky: true },
    to: { value: to, default: opened.t, sticky: true },
  });
  const ids = g.units.map((u) => u.id);
  // 5'9" style input counts as feet whatever the From unit says.
  const ftIn = gid === "length" ? parseFtIn(val) : null;
  const f = ftIn != null && ids.includes("ft") ? "ft" : ids.includes(from) ? from : g.from;
  const tt = ids.includes(to) ? to : g.to;
  const name = (id: string) => {
    const u = g.units.find((x) => x.id === id)!;
    const n = t["u_" + id];
    return n ? `${n} (${u.sym})` : u.sym;
  };
  const sym = (id: string) => g.units.find((x) => x.id === id)!.sym;
  const opts = g.units.map((u) => ({ value: u.id, label: name(u.id) }));
  const n = ftIn ?? parseNum(val);
  const valid = Number.isFinite(n);
  const res = valid ? convert(gid, n, f, tt) : NaN;
  const belowZero = gid === "temperature" && valid && convert(gid, n, f, "K") < 0;
  // Everyday mixed units: 2 lb 3.3 oz, 11 st 0.3 lb, 5 ft 9 in.
  const mixed = (() => {
    if (!valid || !Number.isFinite(res) || res <= 0) return null;
    const split = (big: string, small: string, per: number, bigVal: number) => {
      let whole = Math.floor(bigVal + 1e-9);
      let rest = Math.round((bigVal - whole) * per * 10) / 10;
      if (rest >= per) (whole += 1), (rest = 0);
      return whole >= 1 ? `${whole.toLocaleString()} ${big} ${rest.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${small}` : null;
    };
    if (gid === "weight" && tt === "lb") return split("lb", "oz", 16, res);
    if (gid === "weight" && tt === "st") return split("st", "lb", 14, res);
    if (gid === "length" && (tt === "ft" || tt === "in")) return split("ft", "in", 12, tt === "ft" ? res : res / 12);
    return null;
  })();
  const frac = gid === "length" && tt === "in" && valid && res > 0 && res < 1e5 ? inchFraction(res) : null;
  // The arithmetic with the user's own numbers.
  const worked = (() => {
    if (gid !== "temperature" || !valid || !Number.isFinite(res)) return null;
    const a = `${sig(n)} ${sym(f)}`,
      b = `${sig(res)} ${sym(tt)}`;
    const k = `${f}>${tt}`;
    if (k === "C>F") return `${a} × 9/5 + 32 = ${b}`;
    if (k === "F>C") return `(${a} - 32) × 5/9 = ${b}`;
    if (k === "C>K") return `${a} + 273.15 = ${b}`;
    if (k === "K>C") return `${a} - 273.15 = ${b}`;
    if (k === "F>K") return `(${a} - 32) × 5/9 + 273.15 = ${b}`;
    if (k === "K>F") return `(${a} - 273.15) × 9/5 + 32 = ${b}`;
    return null;
  })();
  const common = gid === "temperature" ? [-40, -10, 0, 10, 20, 25, 30, 37, 40, 100] : [1, 2, 5, 10, 20, 50, 100, 1000];

  const switchGroup = (k: string) => {
    setGid(k);
    setFrom(GROUPS[k].from);
    setTo(GROUPS[k].to);
  };

  return (
    <div className="space-y-4">
      {groups.length > 1 && (
        <ModeSwitch value={gid} onChange={switchGroup} label={t.category ?? ""} options={groups.map((k) => ({ value: k, label: t[k] ?? k }))} />
      )}
      <div className="panel grid items-end gap-4 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Num label={t.value} value={val} onChange={setVal} />
        <Select className="py-2.5 text-sm" label={t.from} value={f} onChange={setFrom} options={opts} searchable={opts.length > 12} />
        <div className="-my-2 flex justify-center sm:my-0 sm:pb-px">
          <IconButton
            label={t.swap}
            variant="secondary"
            size="md"
            className="h-[42px] w-[42px]"
            onClick={() => {
              setFrom(tt);
              setTo(f);
              if (valid) setVal(plain(res));
            }}
          >
            <ArrowLeftRight size={16} aria-hidden="true" className="rotate-90 sm:rotate-0" />
          </IconButton>
        </div>
        <Select className="py-2.5 text-sm" label={t.to} value={tt} onChange={setTo} options={opts} searchable={opts.length > 12} />
      </div>
      <ErrorText msg={belowZero ? t.belowAbsZero : null} />
      <div className="panel flex flex-wrap items-center justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30">
        <div className="min-w-0 break-words text-[26px] font-semibold leading-9 tracking-tight tabular-nums text-text-primary" dir="ltr">
          {valid ? (
            <>
              <span className="text-text-secondary">
                {sig(n)} {sym(f)} =
              </span>{" "}
              {sig(res)} {sym(tt)}
            </>
          ) : (
            "-"
          )}
        </div>
        <CopyButton text={valid ? plain(res) : ""} c={c} />
        {(mixed || frac) && (
          <p className="w-full text-sm text-text-secondary tabular-nums" dir="ltr">
            {mixed && <>= {mixed}</>}
            {mixed && frac && <span className="mx-2 text-text-tertiary">·</span>}
            {frac && <>≈ {frac} in</>}
          </p>
        )}
      </div>
      {worked && (
        <p className="text-sm tabular-nums text-text-secondary" dir="ltr">
          {worked}
        </p>
      )}
      {gid === "temperature" && t.formula && valid && <p className="text-sm text-text-tertiary">{fmt(t.formula, {})}</p>}
      {gid === "length" && t.ftInHint && <p className="text-sm text-text-tertiary">{t.ftInHint}</p>}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.allUnits}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {g.units
            .filter((x) => x.id !== f)
            .map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setTo(x.id)}
                aria-pressed={x.id === tt}
                className={cn(
                  "min-w-0 rounded-xl border bg-surface-card p-3 text-start shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none",
                  x.id === tt ? "border-brand-primary" : "border-border",
                )}
              >
                <div className="truncate text-xs text-text-secondary">{name(x.id)}</div>
                <div className="break-all font-mono text-[15px] tabular-nums text-text-primary" dir="ltr">
                  {valid ? sig(convert(gid, n, f, x.id)) : "-"}
                </div>
              </button>
            ))}
        </div>
      </div>
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{fmt(t.commonValues ?? c.commonValues ?? "{from} to {to}", { from: sym(f), to: sym(tt) })}</h2>
        <div className="grid grid-cols-2 gap-x-6 rounded-xl border border-border bg-surface-card px-3 py-1 text-sm tabular-nums shadow-xs sm:grid-cols-4" dir="ltr">
          {common.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => setVal(String(x))}
              className="flex justify-between gap-2 border-b border-border py-1.5 text-start last:border-b-0 hover:text-brand-primary focus-visible:shadow-focus focus-visible:outline-none"
            >
              <span className="text-text-secondary">
                {x.toLocaleString()} {sym(f)}
              </span>
              <span className="text-text-primary">
                {sig(convert(gid, x, f, tt), 6)} {sym(tt)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
