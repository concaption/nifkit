"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { ChevronRight, FlaskConical, Minus, Plus, Shuffle, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmt, type ToolProps } from "./kit";
import { BY_SYM, COMPOUNDS, ELEMENTS, mix, suggestions, type Cat, type Compound } from "./_life-sc/chem";
import { randInt } from "./_random/rng";

const CAT_CLS: Record<Cat, string> = {
  am: "bg-red-500/15 border-red-500/30",
  ae: "bg-orange-500/15 border-orange-500/30",
  tm: "bg-amber-400/15 border-amber-500/30",
  pt: "bg-teal-500/15 border-teal-500/30",
  ml: "bg-lime-500/15 border-lime-500/30",
  nm: "bg-sky-500/15 border-sky-500/30",
  hg: "bg-cyan-500/15 border-cyan-500/30",
  ng: "bg-violet-500/15 border-violet-500/30",
  ln: "bg-pink-500/15 border-pink-500/30",
  ac: "bg-fuchsia-500/15 border-fuchsia-500/30",
};
/** Whether the periodic table still hides columns past the end edge (phones), for the scroll hint. */
function useMoreEnd() {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 2);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  return { ref, more, measure };
}

// Element category tints are data colours (the periodic table key), not UI chrome.
const CATS: Cat[] = ["am", "ae", "tm", "pt", "ml", "nm", "hg", "ng", "ln", "ac"];

/** "C6H12O6" with subscript digits. */
function Formula({ f, className }: { f: string; className?: string }) {
  return (
    <span className={cn("font-semibold tabular-nums", className)} dir="ltr">
      {f.split(/(\d+)/).map((p, i) => (/^\d+$/.test(p) ? <sub key={i}>{p}</sub> : <span key={i}>{p}</span>))}
    </span>
  );
}

export default function ElementMixer({ t }: ToolProps) {
  const [lab, setLab] = useState<Record<string, number>>({ H: 2, O: 1 });
  const table = useMoreEnd();
  const add = (s: string, d = 1) => setLab((l) => {
    const n = Math.max(0, Math.min(20, (l[s] ?? 0) + d));
    const next = { ...l, [s]: n };
    if (!n) delete next[s];
    return Object.keys(next).length > 6 ? l : next;
  });
  const res = useMemo(() => mix(lab), [lab]);
  const sugg = useMemo(() => suggestions(lab), [lab]);
  const load = (c: Compound) => setLab({ ...c.els });
  const syms = Object.keys(lab);

  const result = () => {
    switch (res.type) {
      case "empty":
        return <p className="text-text-secondary">{t.empty}</p>;
      case "exact":
        return (
          <>
            <div className="flex flex-wrap items-baseline justify-center gap-3">
              <Formula f={res.compound.f} className="text-4xl text-text-primary" />
              <Badge variant="brand">{t[`k_${res.compound.kind}`]}</Badge>
            </div>
            <div className="mt-2 text-xl font-semibold text-text-primary">{res.compound.name}</div>
            <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">{res.compound.fact}</p>
            {res.others.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
                <span className="text-text-tertiary">{t.alsoFrom}</span>
                {res.others.map((c) => (
                  <Button key={c.f} size="sm" variant="secondary" onClick={() => load(c)}>
                    <Formula f={c.f} /> {c.name}
                  </Button>
                ))}
              </div>
            )}
          </>
        );
      case "same":
        return (
          <>
            <p className="text-text-primary">{t.wrongRatio}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {res.compounds.map((c) => (
                <Button key={c.f} size="sm" variant="secondary" onClick={() => load(c)}>
                  <Formula f={c.f} /> {c.name}
                </Button>
              ))}
            </div>
          </>
        );
      case "predicted":
        return (
          <>
            <div className="flex flex-wrap items-baseline justify-center gap-3">
              <Formula f={res.f} className="text-4xl text-text-primary" />
              <Badge variant="info">{t.ionic}</Badge>
            </div>
            <div className="mt-2 text-xl font-semibold text-text-primary">{res.name}</div>
            <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">{t.predicted}</p>
            {Object.entries(res.els).some(([s, n]) => lab[s] !== n) && (
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => setLab({ ...res.els })}>
                {t.useRatio}
              </Button>
            )}
          </>
        );
      case "noble":
        return <p className="text-text-primary">{fmt(t.noble, { e: res.el.name })}</p>;
      case "unstable":
        return <p className="text-text-primary">{fmt(t.unstable, { e: res.el.name })}</p>;
      case "metal":
        return <p className="text-text-primary">{fmt(t.alloy, { e: res.els.map((e) => e.name).join(" + ") })}</p>;
      case "single":
        return <p className="text-text-primary">{fmt(t.single, { e: res.el.name })}</p>;
      default:
        return <p className="text-text-primary">{t.none}</p>;
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Select
            label={t.addElement}
            value=""
            onChange={(v) => v && add(v)}
            searchable
            containerClassName="w-full sm:w-64"
            placeholder={t.pick}
            options={ELEMENTS.map((e) => ({ value: e.sym, label: `${e.sym} - ${e.name}`, description: String(e.z) }))}
          />
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => load(COMPOUNDS[randInt(COMPOUNDS.length)])}>
            <Shuffle size={15} aria-hidden="true" />
            {t.surprise}
          </Button>
        </div>
        <div className="relative" dir="ltr">
          <div ref={table.ref} onScroll={table.measure} className="overflow-x-auto overscroll-x-contain pb-1">
          <div className="grid min-w-[680px] grid-cols-[repeat(18,minmax(0,1fr))] gap-0.5" role="group" aria-label={t.table}>
            {ELEMENTS.map((e) => (
              <button
                key={e.z}
                type="button"
                title={`${e.z} ${e.name}`}
                aria-label={fmt(t.addOne, { e: e.name })}
                onClick={() => add(e.sym)}
                style={{ gridRow: e.row, gridColumn: e.col }}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center rounded-sm border text-[11px] font-semibold leading-none text-text-primary transition-transform hover:z-10 hover:scale-110 focus-visible:shadow-focus focus-visible:outline-none",
                  CAT_CLS[e.cat],
                  lab[e.sym] && "ring-2 ring-brand-primary",
                )}
              >
                <span className="text-[10px] font-normal text-text-tertiary">{e.z}</span>
                {e.sym}
              </button>
            ))}
            <div style={{ gridRow: 8, gridColumn: "1 / span 18" }} className="h-2" />
          </div>
          </div>
          {/* Scroll hint on phones: fade and chevron while the table hides columns past the right edge. */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 end-0 flex w-10 items-center justify-end bg-linear-to-l from-surface-card via-surface-card/80 to-transparent text-text-tertiary transition-opacity duration-150",
              table.more ? "opacity-100" : "opacity-0",
            )}
          >
            <ChevronRight size={16} />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
          {CATS.map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className={cn("h-2.5 w-2.5 rounded-sm border", CAT_CLS[k])} aria-hidden="true" />
              {t[`cat_${k}`]}
            </span>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-medium text-text-primary">
            <FlaskConical size={16} aria-hidden="true" />
            {t.lab}
          </span>
          <Button size="sm" variant="ghost" className="gap-1.5" disabled={!syms.length} onClick={() => setLab({})}>
            <Trash2 size={15} aria-hidden="true" />
            {t.empty_}
          </Button>
        </div>
        {syms.length === 0 ? (
          <p className="text-sm text-text-tertiary">{t.labHint}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {syms.map((s) => (
              <div key={s} className={cn("flex items-center gap-1 rounded-xl border px-1.5 py-1", CAT_CLS[BY_SYM.get(s)!.cat])}>
                <IconButton label={fmt(t.removeOne, { e: BY_SYM.get(s)!.name })} size="sm" onClick={() => add(s, -1)}>
                  <Minus size={14} aria-hidden="true" />
                </IconButton>
                <span className="min-w-12 text-center text-sm font-semibold text-text-primary" dir="ltr">
                  {s}
                  <sub>{lab[s] > 1 ? lab[s] : ""}</sub>
                </span>
                <IconButton label={fmt(t.addOne, { e: BY_SYM.get(s)!.name })} size="sm" onClick={() => add(s)}>
                  <Plus size={14} aria-hidden="true" />
                </IconButton>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-text-tertiary">{t.limits}</p>
      </div>

      <div aria-live="polite" className="panel border-brand-primary/30 bg-brand-primary-light/30 px-5 py-8 text-center">
        {result()}
      </div>

      {sugg.length > 0 && res.type !== "exact" && (
        <div className="panel">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.ideas}</div>
          <div className="flex flex-wrap gap-2">
            {sugg.map((c) => (
              <Button key={c.f} size="sm" variant="secondary" onClick={() => load(c)}>
                <Formula f={c.f} /> {c.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{fmt(t.note, { n: COMPOUNDS.length })}</p>
    </div>
  );
}
