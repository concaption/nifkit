"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Panel, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { money, nf, parseNum } from "./_utilities/num";
import { Num } from "./_utilities/ui";

// Each unit in its family's base: grams, millilitres, pieces, metres.
const UNITS: Record<string, { fam: "mass" | "vol" | "count" | "len"; f: number }> = {
  g: { fam: "mass", f: 1 },
  kg: { fam: "mass", f: 1000 },
  oz: { fam: "mass", f: 28.349523125 },
  lb: { fam: "mass", f: 453.59237 },
  ml: { fam: "vol", f: 1 },
  l: { fam: "vol", f: 1000 },
  "fl oz": { fam: "vol", f: 29.5735295625 },
  gal: { fam: "vol", f: 3785.411784 },
  pcs: { fam: "count", f: 1 },
  m: { fam: "len", f: 1 },
  ft: { fam: "len", f: 0.3048 },
};
// What "per" means for each family, in base units.
const PER: Record<string, { label: string; f: number }[]> = {
  mass: [
    { label: "100 g", f: 100 },
    { label: "kg", f: 1000 },
    { label: "oz", f: 28.349523125 },
    { label: "lb", f: 453.59237 },
  ],
  vol: [
    { label: "100 ml", f: 100 },
    { label: "l", f: 1000 },
    { label: "fl oz", f: 29.5735295625 },
    { label: "gal", f: 3785.411784 },
  ],
  count: [{ label: "pcs", f: 1 }],
  len: [
    { label: "m", f: 1 },
    { label: "ft", f: 0.3048 },
  ],
};

type Item = { id: number; name: string; price: string; size: string; unit: string; packs: string };
let seq = 3;

export default function UnitPrice({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([
    { id: 1, name: "", price: "3.49", size: "500", unit: "g", packs: "1" },
    { id: 2, name: "", price: "5.99", size: "1", unit: "kg", packs: "1" },
  ]);
  const [perIdx, setPerIdx] = useState("0");
  const set = (id: number, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const fam = UNITS[items[0]?.unit ?? "g"].fam;
  const per = PER[fam][Math.min(+perIdx, PER[fam].length - 1)];
  const calc = items.map((x) => {
    const p = parseNum(x.price),
      s = parseNum(x.size),
      k = parseNum(x.packs) || 1;
    const u = UNITS[x.unit];
    const base = s * u.f * k;
    const ok = p >= 0 && base > 0 && u.fam === fam;
    return { ...x, ok, mismatch: u.fam !== fam, unitPrice: ok ? (p / base) * per.f : NaN };
  });
  const valid = calc.filter((x) => x.ok);
  const best = valid.length ? Math.min(...valid.map((x) => x.unitPrice)) : NaN;
  const worst = valid.length ? Math.max(...valid.map((x) => x.unitPrice)) : NaN;
  const unitOpts = Object.keys(UNITS).map((u) => ({ value: u, label: u === "pcs" ? t.pieces : u }));

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {calc.map((x, i) => (
          <Panel key={x.id} className={cn("space-y-3", x.ok && x.unitPrice === best && valid.length > 1 && "border-brand-primary")}>
            <div className="flex items-center justify-between gap-2">
              <input
                className="field max-w-xs"
                dir="auto"
                value={x.name}
                placeholder={fmt(t.itemN, { n: i + 1 })}
                aria-label={t.name}
                onChange={(e) => set(x.id, { name: e.target.value })}
              />
              <div className="flex items-center gap-2">
                {x.ok && x.unitPrice === best && valid.length > 1 && <Badge variant="success">{t.best}</Badge>}
                {items.length > 1 && (
                  <IconButton label={c.remove} variant="danger" onClick={() => setItems((l) => l.filter((y) => y.id !== x.id))}>
                    <Trash2 size={15} aria-hidden="true" />
                  </IconButton>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Num label={t.price} value={x.price} onChange={(v) => set(x.id, { price: v })} />
              <Num label={t.size} value={x.size} onChange={(v) => set(x.id, { size: v })} />
              <Select className="py-2.5 text-sm" label={t.unit} value={x.unit} onChange={(v) => set(x.id, { unit: v })} options={unitOpts} />
              <Num label={t.packs} value={x.packs} onChange={(v) => set(x.id, { packs: v })} />
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <span className="label">{fmt(t.perUnit, { u: per.label === "pcs" ? t.pieces : per.label })}</span>
                <div className="flex h-10 items-center text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
                  {x.mismatch ? <span className="text-sm font-normal text-semantic-error">{t.mismatch}</span> : x.ok ? money(x.unitPrice) : "-"}
                </div>
              </div>
            </div>
            {x.ok && valid.length > 1 && x.unitPrice > best && <p className="text-xs text-text-tertiary">{fmt(t.moreExpensive, { p: nf(((x.unitPrice - best) / best) * 100, 1) })}</p>}
          </Panel>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Button type="button" variant="secondary" size="sm" className="gap-1.5" onClick={() => setItems((l) => [...l, { id: seq++, name: "", price: "", size: "", unit: l[0]?.unit ?? "g", packs: "1" }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addItem}
        </Button>
        {PER[fam].length > 1 && (
          <Select className="py-2.5 text-sm" label={t.compareBy} value={String(Math.min(+perIdx, PER[fam].length - 1))} onChange={setPerIdx} containerClassName="w-40" options={PER[fam].map((p, i) => ({ value: String(i), label: p.label }))} />
        )}
      </div>
      {valid.length > 1 && worst > best && (
        <Panel className="border-brand-primary/30 bg-brand-primary-light/30 text-sm text-text-primary">
          {fmt(t.summary, { name: calc.find((x) => x.ok && x.unitPrice === best)?.name || fmt(t.itemN, { n: calc.findIndex((x) => x.ok && x.unitPrice === best) + 1 }), p: nf(((worst - best) / worst) * 100, 1) })}
        </Panel>
      )}
    </div>
  );
}
