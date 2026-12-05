"use client";
import { useState } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Controls, Panel, type ToolProps } from "./kit";
import { contrast, hex, parseColor, setLightness, rgbToHsl, type RGB } from "./_design/color";
import { ColorField } from "./_design/ui";

/** Nudge fg lightness until it reaches target contrast on bg (or null). */
function suggest(fg: RGB, bg: RGB, target: number): RGB | null {
  const l0 = rgbToHsl(fg).l;
  for (let d = 1; d <= 100; d++)
    for (const l of [l0 - d, l0 + d]) {
      if (l < 0 || l > 100) continue;
      const cand = setLightness(fg, l);
      if (contrast(cand, bg) >= target) return cand;
    }
  return null;
}

export default function ContrastChecker({ t }: ToolProps) {
  const [fg, setFg] = useState("#1f2937");
  const [bg, setBg] = useState("#ffffff");
  const F = parseColor(fg),
    B = parseColor(bg);
  const r = F && B ? contrast(F, B) : 0;
  const checks: [string, number][] = [
    [t.aaNormal, 4.5],
    [t.aaLarge, 3],
    [t.aaaNormal, 7],
    [t.aaaLarge, 4.5],
    [t.uiComponents, 3],
  ];
  const fixAA = F && B && r < 4.5 ? suggest(F, B, 4.5) : null;
  const fixAAA = F && B && r < 7 ? suggest(F, B, 7) : null;
  return (
    <div className="space-y-4">
      <Controls>
        <ColorField label={t.text} value={fg} onChange={setFg} className="min-w-48 flex-1" />
        <ColorField label={t.background} value={bg} onChange={setBg} className="min-w-48 flex-1" />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => (setFg(bg), setBg(fg))}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4 rounded-2xl border border-border p-6" style={{ background: B ? hex(B) : undefined, color: F ? hex(F) : undefined }}>
          <p className="text-[28px] font-semibold leading-9">{t.sampleLarge}</p>
          <p className="text-[15px] leading-6">{t.sampleSmall}</p>
          <span className="inline-block rounded-lg border-2 px-4 py-2 text-sm font-medium" style={{ borderColor: F ? hex(F) : undefined }}>
            {t.sampleButton}
          </span>
        </div>
        <Panel>
          <div className="text-xs text-text-secondary">{t.ratio}</div>
          <div className="mt-1 flex items-baseline gap-3" aria-live="polite">
            <span className="text-4xl font-semibold tabular-nums" dir="ltr">
              {r ? r.toFixed(2) : "-"}:1
            </span>
            {r > 0 && <span className={`text-sm font-medium ${r >= 7 ? "text-semantic-success" : r >= 4.5 ? "text-semantic-success" : r >= 3 ? "text-semantic-warning" : "text-semantic-error"}`}>{r >= 7 ? t.great : r >= 4.5 ? t.good : r >= 3 ? t.largeOnly : t.poor}</span>}
          </div>
          <div className="relative mt-3 h-1.5 rounded-full bg-surface-section" aria-hidden="true">
            <div className={`h-full rounded-full ${r >= 4.5 ? "bg-semantic-success" : r >= 3 ? "bg-semantic-warning" : "bg-semantic-error"}`} style={{ width: `${Math.min(100, (Math.log(Math.max(r, 1)) / Math.log(21)) * 100)}%` }} />
            {[3, 4.5, 7].map((m) => (
              <span key={m} className="absolute top-[-3px] h-3 w-px bg-text-tertiary" style={{ insetInlineStart: `${(Math.log(m) / Math.log(21)) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {checks.map(([k, min]) => (
              <li key={k} className="flex items-center justify-between gap-2">
                <span>
                  {k} <span className="text-xs text-text-tertiary tabular-nums">{min}:1</span>
                </span>
                <Badge variant={r >= min ? "success" : "error"}>{r >= min ? t.pass : t.fail}</Badge>
              </li>
            ))}
          </ul>
          {(fixAA || fixAAA) && (
            <div className="mt-4 space-y-2 border-t border-border pt-3">
              <div className="text-xs font-medium text-text-secondary">{t.suggestions}</div>
              {[
                ["AA", fixAA],
                ["AAA", fixAAA],
              ].map(([lvl, col]) =>
                col ? (
                  <button key={lvl as string} type="button" onClick={() => setFg(hex(col as RGB))} className="flex w-full items-center gap-2 rounded-lg border border-border p-2 text-start text-sm hover:border-border-hover">
                    <span className="h-6 w-6 shrink-0 rounded-md border border-border" style={{ background: hex(col as RGB) }} />
                    <span className="flex-1 font-mono" dir="ltr">
                      {hex(col as RGB)}
                    </span>
                    <span className="text-xs text-text-tertiary">{lvl as string}</span>
                  </button>
                ) : null,
              )}
              <p className="text-xs text-text-tertiary">{t.suggestHint}</p>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
