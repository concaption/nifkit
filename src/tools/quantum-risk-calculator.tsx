"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Controls, fmt, Panel, type ToolProps } from "./kit";

type Asset = { id: number; name: string; x: number | null; y: number | null };
const NOW = new Date().getFullYear();

export default function QuantumRiskCalculator({ t }: ToolProps) {
  const [z, setZ] = useState(12);
  const [assets, setAssets] = useState<Asset[]>([
    { id: 1, name: t.ex1, x: 25, y: 5 },
    { id: 2, name: t.ex2, x: 7, y: 3 },
    { id: 3, name: t.ex3, x: 0.1, y: 2 },
  ]);
  const upd = (id: number, patch: Partial<Asset>) => setAssets((a) => a.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const max = Math.max(z, ...assets.map((a) => (a.x ?? 0) + (a.y ?? 0))) * 1.1 || 1;
  const pct = (v: number) => `${(v / max) * 100}%`;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full max-w-md">
          <Slider label={fmt(t.z, { year: NOW + z })} min={1} max={40} value={z} onChange={setZ} formatValue={(v) => fmt(t.yearsN, { n: v })} />
          <p className="mt-1 text-xs text-text-tertiary">{t.zHint}</p>
        </div>
      </Controls>
      <Panel className="space-y-3">
        {assets.map((a) => {
          const x = a.x ?? 0;
          const y = a.y ?? 0;
          const gap = x + y - z;
          const risk = gap > 0;
          const tight = !risk && gap > -3;
          return (
            <div key={a.id} className="space-y-2 border-b border-border pb-3 last:border-0 last:pb-0">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 basis-48">
                  <label className="label" htmlFor={`as-${a.id}`}>
                    {t.asset}
                  </label>
                  <input id={`as-${a.id}`} className="field" value={a.name} onChange={(e) => upd(a.id, { name: e.target.value })} dir="auto" />
                </div>
                <div className="w-36">
                  <NumberField label={t.x} value={a.x} onChange={(v) => upd(a.id, { x: v })} min={0} max={100} step={1} suffix={t.yrs} />
                </div>
                <div className="w-36">
                  <NumberField label={t.y} value={a.y} onChange={(v) => upd(a.id, { y: v })} min={0} max={50} step={1} suffix={t.yrs} />
                </div>
                <IconButton label={t.remove} onClick={() => setAssets((list) => list.filter((v) => v.id !== a.id))} variant="ghost">
                  <Trash2 size={16} />
                </IconButton>
              </div>
              <div className="relative h-7 overflow-hidden rounded-lg bg-surface-section" aria-hidden="true">
                <div className="absolute inset-y-0 start-0 bg-brand-primary/70" style={{ width: pct(y) }} />
                <div className="absolute inset-y-0 bg-brand-primary/35" style={{ insetInlineStart: pct(y), width: pct(x) }} />
                <div className="absolute inset-y-0 w-0.5 bg-semantic-error" style={{ insetInlineStart: pct(z) }} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {risk ? <Badge variant="error">{t.atRisk}</Badge> : tight ? <Badge variant="warning">{t.tight}</Badge> : <Badge variant="success">{t.safe}</Badge>}
                <span className="text-text-secondary">
                  {risk ? fmt(t.riskText, { n: +gap.toFixed(1), year: NOW + Math.max(0, Math.ceil(z - x)) }) : fmt(t.safeText, { n: +(-gap).toFixed(1), year: NOW + Math.floor(z - x - y) })}
                </span>
              </div>
            </div>
          );
        })}
        <Button variant="secondary" className="gap-1.5" onClick={() => setAssets((a) => [...a, { id: Date.now(), name: t.newAsset, x: 10, y: 3 }])}>
          <Plus size={15} aria-hidden="true" />
          {t.add}
        </Button>
        <div className="flex flex-wrap gap-4 text-xs text-text-tertiary">
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-brand-primary/70" />{t.legY}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-brand-primary/35" />{t.legX}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 bg-semantic-error" />{t.legZ}</span>
        </div>
      </Panel>
      <Panel className="space-y-2 text-sm text-text-secondary">
        <h2 className="text-base font-semibold text-text-primary">{t.aboutTitle}</h2>
        <p>{t.about1}</p>
        <p>{t.about2}</p>
        <p>{t.about3}</p>
        <ul className="list-disc space-y-1 ps-5 text-xs">
          <li>M. Mosca, Cybersecurity in an era with quantum computers: will we be ready?, IEEE Security &amp; Privacy 16(5), 2018.</li>
          <li>M. Mosca, M. Piani, Quantum Threat Timeline Report, Global Risk Institute (yearly expert survey).</li>
          <li>NIST IR 8547 (draft), Transition to Post-Quantum Cryptography Standards, 2024.</li>
        </ul>
      </Panel>
    </div>
  );
}
