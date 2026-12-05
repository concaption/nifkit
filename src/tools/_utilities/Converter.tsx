"use client";
// One converter UI for every unit family: value + from/to with swap, the headline answer,
// and the value in every other unit of the family (click a tile to make it the target).
import { useState } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, fmt, type Common } from "../kit";
import { cn } from "@/lib/utils";
import { parseNum, plain, sig } from "./num";
import { GROUPS, convert } from "./units";
import { ModeSwitch, Num } from "./ui";
import { useUnitPreset } from "@/lib/unit-preset";

export function Converter({ groups, t, c, initial = "1" }: { groups: string[]; t: Record<string, string>; c: Common; initial?: string }) {
  // ?from=&to= (or a unit-pair page preset) picks the first group that has both units, else the one with either.
  const has = (k: string, id: string) => GROUPS[k].units.some((u) => u.id === id);
  const preset = useUnitPreset((id) => groups.some((k) => has(k, id)));
  const [gid, setGid] = useState(() => {
    const { from: a, to: b } = preset;
    return groups.find((k) => (!a || has(k, a)) && (!b || has(k, b))) ?? groups.find((k) => (a && has(k, a)) || (b && has(k, b))) ?? groups[0];
  });
  const g = GROUPS[gid];
  const [from, setFrom] = useState(() => (preset.from && has(gid, preset.from) ? preset.from : g.from));
  const [to, setTo] = useState(() => (preset.to && has(gid, preset.to) && preset.to !== from ? preset.to : g.to));
  const [val, setVal] = useState(initial);
  const ids = g.units.map((u) => u.id);
  const f = ids.includes(from) ? from : g.from;
  const tt = ids.includes(to) ? to : g.to;
  const name = (id: string) => {
    const u = g.units.find((x) => x.id === id)!;
    const n = t["u_" + id];
    return n ? `${n} (${u.sym})` : u.sym;
  };
  const sym = (id: string) => g.units.find((x) => x.id === id)!.sym;
  const opts = g.units.map((u) => ({ value: u.id, label: name(u.id) }));
  const n = parseNum(val);
  const valid = Number.isFinite(n);
  const res = valid ? convert(gid, n, f, tt) : NaN;
  const belowZero = gid === "temperature" && valid && convert(gid, n, f, "K") < 0;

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
      </div>
      {gid === "temperature" && t.formula && valid && <p className="text-sm text-text-tertiary">{fmt(t.formula, {})}</p>}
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
    </div>
  );
}
