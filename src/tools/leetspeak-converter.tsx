"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Button } from "@/components/ui/Button";
import { Check, Segmented, TextTransform, type ToolProps } from "./kit";
import { LEET_MAPS, fromLeet, toLeet, type LeetLevel } from "./_text-3/logic";

export default function LeetspeakConverter({ t, c }: ToolProps) {
  const [dir, setDir] = useState<"to" | "from">("to");
  const [level, setLevel] = useState<LeetLevel>("basic");
  const [density, setDensity] = useState(100);
  const [seed, setSeed] = useState(7);
  const [keepNumbers, setKeepNumbers] = useState(true);
  const map = LEET_MAPS[level];
  return (
    <div className="space-y-4">
      <TextTransform
        key={dir}
        c={c}
        initial={dir === "to" ? "Elite hackers speak leet in 2026" : "3l173 h4ck3r5 5p34k l337 1n 2026"}
        outName={dir === "to" ? "leet.txt" : "plain.txt"}
        placeholder={t.placeholder}
        transform={(s) => (dir === "to" ? toLeet(s, level, density / 100, seed) : fromLeet(s, keepNumbers))}
        controls={
          <>
            <Segmented label={t.direction} showLabel value={dir} onChange={setDir} options={[{ value: "to", label: t.toLeet }, { value: "from", label: t.fromLeet }]} />
            {dir === "to" ? (
              <>
                <Segmented label={t.level} showLabel value={level} onChange={setLevel} options={[{ value: "basic", label: t.basic }, { value: "advanced", label: t.advanced }]} />
                <div className="w-56">
                  <Slider label={t.density} value={density} onChange={setDensity} min={10} max={100} step={5} showValue formatValue={(n) => `${n}%`} thumbLabel={t.density} />
                </div>
                {density < 100 && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setSeed((x) => x + 1)}>
                    {t.shuffle}
                  </Button>
                )}
              </>
            ) : (
              <Check label={t.keepNumbers} v={keepNumbers} set={setKeepNumbers} />
            )}
          </>
        }
      />
      {dir === "to" && (
        <div className="panel">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.table}</h2>
          <div dir="ltr" className="flex flex-wrap gap-1.5">
            {Object.entries(map).map(([k, v]) => (
              <span key={k} className="rounded-lg border border-border bg-surface-section px-2 py-1 font-mono text-xs text-text-primary">
                {k} → {v}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
