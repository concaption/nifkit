"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, Panel, PaneHeader, Segmented, type ToolProps } from "./kit";
import { unicodeToLatex, type ToLatexOpts } from "./_latex/unicode";
import { MathSpan, useKatex } from "./_latex/ui";

const MATH_SAMPLE = `α² + β² = γ²
∑ xᵢ ≤ √n
∀ε > 0 ∃δ > 0
f: ℝⁿ → ℝ, ½ ≈ 0.5
x̄ ± σ, 𝐯 ⋅ 𝐰 = 0`;
const TEXT_SAMPLE = `Café naïve résumé: 50% of the “sample” costs £3 & up.
We show that x² + y² ≤ r² for all θ ∈ [0, 2π).`;

export default function UnicodeToLatex({ t, c }: ToolProps) {
  const k = useKatex();
  const [mode, setMode] = useState<ToLatexOpts["mode"]>("math");
  const [src, setSrc] = useState(MATH_SAMPLE);
  const [wrapMath, setWrapMath] = useState(false);
  const out = useMemo(() => src.split("\n").map((l) => (l.trim() ? unicodeToLatex(l, { mode, wrapMath }) : l)).join("\n"), [src, mode, wrapMath]);

  function switchMode(m: ToLatexOpts["mode"]) {
    if (src === MATH_SAMPLE || src === TEXT_SAMPLE) setSrc(m === "math" ? MATH_SAMPLE : TEXT_SAMPLE);
    setMode(m);
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={switchMode}
          options={[
            { value: "math", label: t.modeMath },
            { value: "text", label: t.modeText },
          ]}
        />
        {mode === "math" && <Check label={t.wrapMath} v={wrapMath} set={setWrapMath} />}
      </Controls>
      <p className="text-xs text-text-tertiary">{mode === "math" ? t.mathHint : t.textHint}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="u2l-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="u2l-in" className="code-field min-h-64 text-base" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="α² + β²" />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-64 bg-surface-section" dir="ltr" spellCheck={false} value={out} aria-label={t.output} />
        </div>
      </div>
      {mode === "math" && out.trim() && (
        <Panel className="space-y-2 overflow-x-auto">
          <p className="text-sm font-medium text-text-primary">{t.preview}</p>
          <div className="space-y-2 rounded-md bg-white p-3 text-black" dir="ltr">
            {out.split("\n").map((l, i) => (l.trim() ? <div key={i}><MathSpan k={k} tex={l.replace(/^\$|\$$/g, "")} /></div> : null))}
          </div>
        </Panel>
      )}
    </div>
  );
}
