"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { CopyButton, DownloadButton, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CalcError, evaluate, isInt, toPlain, toSci, type D } from "./_utilities-3/bigcalc";
import { CodeArea } from "./_utilities-3/ui";

const SAMPLE = `2^256
100!
x = 12345678901234567890 * 98765432109876543210
x / 7
sqrt(2)
0.1 + 0.2`;

type Line = { src: string; ok: true; value: D; plain: string; assigned?: string } | { src: string; ok: false; err: string };

export default function BigNumberCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [prec, setPrec] = useState<number | null>(50);
  const [sel, setSel] = useState<number | null>(null);

  const lines = useMemo(() => {
    const vars = new Map<string, D>();
    const out: Line[] = [];
    for (const raw of text.split("\n")) {
      const src = raw.replace(/(#|\/\/).*$/, "").trim();
      if (!src) continue;
      try {
        const r = evaluate(src, Math.max(0, Math.min(5000, prec ?? 50)), vars);
        vars.set("ans", r.value);
        out.push({ src, ok: true, value: r.value, plain: toPlain(r.value), assigned: r.assigned });
      } catch (e) {
        const ce = e as CalcError;
        out.push({ src, ok: false, err: ce.key && t[ce.key] ? fmt(t[ce.key], ce.vars ?? {}) : String((e as Error).message) });
      }
      if (out.length >= 200) break;
    }
    return out;
  }, [text, prec, t]);

  const okLines = lines.filter((l) => l.ok) as Extract<Line, { ok: true }>[];
  const focus = (sel !== null && lines[sel]?.ok ? lines[sel] : okLines[okLines.length - 1]) as Extract<Line, { ok: true }> | undefined;
  const intFocus = focus && isInt(focus.value) ? focus.value.n : null;
  const digitCount = focus ? focus.plain.replace(/[-.]/g, "").replace(/^0+(?=\d)/, "").length : 0;
  const absInt = intFocus !== null ? (intFocus < 0n ? -intFocus : intFocus) : null;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <CodeArea id="bigcalc-in" label={t.input} value={text} onChange={setText} rows={7} placeholder="2^512, 50!, sqrt(3), 1/7" />
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-44">
            <NumberField label={t.precision} value={prec} onChange={setPrec} min={0} max={5000} step={10} />
          </div>
          <p className="min-w-0 flex-1 text-xs text-text-tertiary">{t.funcsHint}</p>
        </div>
      </div>

      {lines.length > 0 && (
        <ul className="panel divide-y divide-border p-0">
          {lines.map((l, i) => (
            <li key={i} className={`space-y-1 px-4 py-3 ${focus === l ? "bg-surface-section" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setSel(i)} className="min-w-0 flex-1 text-start">
                  <code dir="ltr" className="block truncate font-mono text-xs text-text-secondary">
                    {l.src}
                  </code>
                </button>
                {l.ok && <CopyButton c={c} text={l.plain} />}
              </div>
              {l.ok ? (
                <pre dir="ltr" className="max-h-40 overflow-y-auto whitespace-pre-wrap break-all text-start font-mono text-sm text-text-primary">
                  {l.plain}
                </pre>
              ) : (
                <p className="text-sm text-semantic-error-muted-foreground">{l.err}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {focus && (
        <>
          <Stats>
            <Stat label={t.digits} value={digitCount.toLocaleString()} />
            <Stat label={t.scientific} value={<span dir="ltr">{toSci(focus.value, 12)}</span>} />
            {absInt !== null && <Stat label={t.digitSum} value={[...absInt.toString()].reduce((s, d) => s + Number(d), 0).toLocaleString()} />}
            {absInt !== null && <Stat label={t.bits} value={absInt === 0n ? "0" : absInt.toString(2).length.toLocaleString()} />}
          </Stats>
          {intFocus !== null && (
            <div className="panel space-y-3">
              {[
                ["Hex", (intFocus < 0n ? "-0x" : "0x") + absInt!.toString(16).toUpperCase()],
                [t.binary, (intFocus < 0n ? "-0b" : "0b") + absInt!.toString(2)],
              ].map(([label, v]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-text-secondary">{label}</span>
                    <CopyButton c={c} text={v} />
                  </div>
                  <pre dir="ltr" className="max-h-28 overflow-y-auto whitespace-pre-wrap break-all rounded-lg bg-surface-section px-2.5 py-1.5 text-start font-mono text-xs text-text-primary">
                    {v}
                  </pre>
                </div>
              ))}
            </div>
          )}
          <DownloadButton c={c} data={okLines.map((l) => `${l.src} = ${l.plain}`).join("\n\n")} filename="results.txt" label={t.downloadAll} />
        </>
      )}
    </div>
  );
}
