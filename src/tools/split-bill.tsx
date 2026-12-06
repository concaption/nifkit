"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nfx, num } from "./_utilities-2/num";

type Person = { name: string; share: number };

export default function SplitBill({ t, c }: ToolProps) {
  const [bill, setBill] = useState("120");
  const [tax, setTax] = useState("");
  const [tip, setTip] = useState(15);
  const [preTax, setPreTax] = useState(true);
  const [people, setPeople] = useState<number | null>(4);
  const [roundUp, setRoundUp] = useState(false);
  const [mode, setMode] = useState<"equal" | "custom">("equal");
  const [list, setList] = useState<Person[]>([
    { name: "", share: 1 },
    { name: "", share: 1 },
  ]);

  const b = num(bill) || 0;
  const tx = num(tax) || 0;
  const tipAmt = ((preTax ? b : b + tx) * tip) / 100;
  const total = b + tx + tipAmt;
  const n = Math.max(1, people ?? 1);
  const raw = total / n;
  const each = roundUp ? Math.ceil(raw) : raw;
  const collected = each * n;

  const shares = list.reduce((s, p) => s + Math.max(0, p.share), 0) || 1;
  const custom = list.map((p) => {
    const amt = (total * Math.max(0, p.share)) / shares;
    return roundUp ? Math.ceil(amt) : amt;
  });

  const summary =
    mode === "equal"
      ? fmt(t.summaryEqual, { total: nfx(total), n, each: nfx(each) })
      : list.map((p, i) => `${p.name || fmt(t.personN, { n: i + 1 })}: ${nfx(custom[i])}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-[calc(50%-0.5rem)] sm:w-40">
          <Input label={t.bill} value={bill} onChange={(e) => setBill(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
        <div className="w-[calc(50%-0.5rem)] sm:w-40">
          <Input label={t.tax} value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0" />
        </div>
        <div className="min-w-56 flex-1">
          <Slider label={t.tip} value={tip} onChange={setTip} min={0} max={40} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tip} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[0, 10, 15, 18, 20, 25].map((p) => (
              <Button key={p} size="sm" variant={tip === p ? "primary" : "secondary"} onClick={() => setTip(p)}>
                {p}%
              </Button>
            ))}
          </div>
        </div>
      </Controls>
      <Controls>
        <Field label={t.split}>
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.split}
            options={[
              { value: "equal", label: t.equal },
              { value: "custom", label: t.custom },
            ]}
          />
        </Field>
        {mode === "equal" && (
          <div className="w-[calc(50%-0.5rem)] sm:w-40">
            <NumberField label={t.people} value={people} onChange={setPeople} min={1} max={1000} />
          </div>
        )}
        <Check label={t.tipPreTax} v={preTax} set={setPreTax} disabled={!tx} />
        <Check label={t.roundUp} v={roundUp} set={setRoundUp} />
      </Controls>

      <Stats>
        <Stat label={t.tipAmount} value={nfx(tipAmt)} />
        <Stat label={t.total} value={nfx(total)} />
        {mode === "equal" ? (
          <>
            <Stat label={t.perPerson} value={nfx(each)} hint={roundUp && collected !== total ? fmt(t.extra, { x: nfx(collected - total) }) : undefined} />
            <Stat label={t.tipPerPerson} value={nfx(tipAmt / n)} />
          </>
        ) : (
          <Stat label={t.people} value={list.length} />
        )}
      </Stats>

      {mode === "custom" && (
        <Panel className="space-y-3">
          <p className="text-sm text-text-secondary">{t.customHint}</p>
          {list.map((p, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <Input
                  label={t.name}
                  value={p.name}
                  placeholder={fmt(t.personN, { n: i + 1 })}
                  dir="auto"
                  onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                />
              </div>
              <div className="w-32">
                <NumberField label={t.share} value={p.share} min={0} max={100} step={0.5} onChange={(v) => setList((l) => l.map((x, j) => (j === i ? { ...x, share: v ?? 0 } : x)))} />
              </div>
              <p className="min-w-24 pb-3 text-end font-mono text-sm font-semibold text-text-primary" dir="ltr">
                {nfx(custom[i])}
              </p>
              <IconButton label={c.remove} disabled={list.length < 2} onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="mb-1">
                <Trash2 size={16} />
              </IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setList((l) => [...l, { name: "", share: 1 }])}>
            <Plus size={15} aria-hidden="true" />
            {t.addPerson}
          </Button>
        </Panel>
      )}
      <div className="flex justify-end">
        <CopyButton text={summary} c={c} />
      </div>
    </div>
  );
}
