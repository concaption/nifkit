"use client";
// Equations and symbolic math: solve, systems, polynomial roots, simplify/expand/factor, derivatives,
// integrals and limits. Each form builds one worksheet-style call and shows the pretty result.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CopyButton } from "../kit";
import { useCalc, useEvaluated } from "./ctx";
import { loadPart, savePart } from "./store";
import { Tex } from "./Tex";
import { resultText } from "./Worksheet";
import type { Line } from "./worksheet";

/* eslint-disable @typescript-eslint/no-explicit-any */

type Op = "solve" | "system" | "roots" | "simplify" | "expand" | "factor" | "diff" | "integrate" | "limit";
type EqState = { op: Op; expr: string; system: string; v: string; order: number; a: string; b: string; point: string };
const DEFAULT: EqState = { op: "solve", expr: "x^3 - 6x^2 + 11x - 6 = 0", system: "2x + 3y = 7\nx - y = 1", v: "x", order: 1, a: "", b: "", point: "0" };
const SAMPLES: Record<Op, string> = {
  solve: "x^3 - 6x^2 + 11x - 6 = 0",
  system: "",
  roots: "x^4 - 5x^2 + 4",
  simplify: "(x^2 - 1) / (x - 1) + 2x + 3x",
  expand: "(x + 2)^3 * (x - 1)",
  factor: "x^4 - 16",
  diff: "x^3 * sin(x)",
  integrate: "x^2 * e^x",
  limit: "sin(x) / x",
};

function buildLine(s: EqState): string {
  const v = s.v.trim() || "x";
  switch (s.op) {
    case "solve":
      return s.a.trim() && s.b.trim() ? `nsolve(${s.expr}, ${v}, ${s.a}, ${s.b})` : `solve(${s.expr}, ${v})`;
    case "system": {
      const eqs = s.system.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      return `solve(${eqs.join(", ")})`;
    }
    case "roots":
      return `roots(${s.expr}, ${v})`;
    case "simplify":
      return `simplify(${s.expr})`;
    case "expand":
    case "factor":
      return `${s.op}(${s.expr})`;
    case "diff":
      return `diff(${s.expr}, ${v}, ${Math.max(1, Math.round(s.order))})`;
    case "integrate":
      return s.a.trim() && s.b.trim() ? `integrate(${s.expr}, ${v}, ${s.a}, ${s.b})` : `integrate(${s.expr}, ${v})`;
    case "limit":
      return `limit(${s.expr}, ${v}, ${s.point || 0})`;
  }
}

/** TeX of what the user is asking, for the preview line. */
function previewTex(m: any, s: EqState, t: Record<string, string>): string | undefined {
  const tex = (src: string) => {
    const sides = src.split("=");
    return sides.map((x) => m.parse(x.trim() || "0").toTex({ parenthesis: "auto", implicit: "hide" })).join(" = ");
  };
  try {
    const v = s.v.trim() || "x";
    switch (s.op) {
      case "system":
        return `\\begin{cases} ${s.system
          .split(/\r?\n/)
          .filter((l) => l.trim())
          .map(tex)
          .join(" \\\\ ")} \\end{cases}`;
      case "diff":
        return s.order > 1 ? `\\frac{d^{${s.order}}}{d${v}^{${s.order}}}\\left(${tex(s.expr)}\\right)` : `\\frac{d}{d${v}}\\left(${tex(s.expr)}\\right)`;
      case "integrate":
        return s.a.trim() && s.b.trim() ? `\\int_{${tex(s.a)}}^{${tex(s.b)}} ${tex(s.expr)} \\, d${v}` : `\\int ${tex(s.expr)} \\, d${v}`;
      case "limit":
        return `\\lim_{${v} \\to ${tex(s.point || "0")}} ${tex(s.expr)}`;
      default:
        return tex(s.expr);
    }
  } catch {
    void t;
    return undefined;
  }
}

export function EquationsPanel() {
  const { t, c, m, pushHistory, sendToSheet } = useCalc();
  const [st, setSt] = useState<EqState>(DEFAULT);
  const [submitted, setSubmitted] = useState<Line[]>([]);
  const [loaded, setLoaded] = useState(false);
  const out = useEvaluated(submitted);
  const pushed = useRef("");

  useEffect(() => {
    setSt(loadPart("equations", DEFAULT));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) savePart("equations", st);
  }, [st, loaded]);

  const line = buildLine(st);
  const preview = useMemo(() => (m ? previewTex(m, st, t) : undefined), [m, st, t]);
  const run = () => setSubmitted([{ id: "eq", src: line }]);
  const r = out?.results[0];
  const text = resultText(r);

  useEffect(() => {
    if (!r || !submitted.length) return;
    if (r.kind === "cas" && r.pending) return;
    if (r.kind === "error" || pushed.current === submitted[0].src) return;
    pushed.current = submitted[0].src;
    pushHistory(submitted[0].src, text, "equations");
  }, [r, text, submitted, pushHistory]);

  const set = (patch: Partial<EqState>) => setSt((s) => ({ ...s, ...patch }));
  const ops: { value: Op; label: string }[] = (["solve", "system", "roots", "simplify", "expand", "factor", "diff", "integrate", "limit"] as Op[]).map((o) => ({ value: o, label: t["eop_" + o] }));
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      run();
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run();
  };
  const field = (label: string, value: string, onChange: (v: string) => void, cls = "", placeholder?: string) => (
    <label className={`flex min-w-0 flex-col gap-1 ${cls}`}>
      <span className="label">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="field h-10 font-mono" dir="ltr" spellCheck={false} autoComplete="off" autoCapitalize="off" />
    </label>
  );

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4" onKeyDown={onEnter}>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t.operation}
          value={st.op}
          onChange={(v) => {
            const op = v as Op;
            set({ op, expr: op === "system" ? st.expr : op === st.op ? st.expr : SAMPLES[op] });
            setSubmitted([]);
          }}
          options={ops}
          containerClassName="w-full sm:w-64"
        />
        <p className="min-w-0 flex-1 text-[12.5px] text-text-tertiary">{t["ehint_" + st.op]}</p>
      </div>

      {st.op === "system" ? (
        <Textarea label={t.equationsOnePerLine} value={st.system} onChange={(e) => set({ system: e.target.value })} rows={4} className="font-mono" dir="ltr" spellCheck={false} />
      ) : (
        field(st.op === "solve" ? t.equation : st.op === "roots" ? t.polynomial : t.expression, st.expr, (v) => set({ expr: v }))
      )}

      <div className="flex flex-wrap items-end gap-3">
        {st.op !== "system" && st.op !== "simplify" && st.op !== "expand" && st.op !== "factor" && field(t.variable, st.v, (v) => set({ v }), "w-24")}
        {st.op === "diff" && <NumberField value={st.order} onChange={(v) => set({ order: v ?? 1 })} label={t.order} min={1} max={20} step={1} className="w-24" />}
        {(st.op === "integrate" || st.op === "solve") && (
          <>
            {field(st.op === "integrate" ? t.lowerBound : t.searchFrom, st.a, (a) => set({ a }), "w-28", t.optional)}
            {field(st.op === "integrate" ? t.upperBound : t.searchTo, st.b, (b) => set({ b }), "w-28", t.optional)}
          </>
        )}
        {st.op === "limit" && field(t.approaches, st.point, (point) => set({ point }), "w-32", "0, Infinity")}
        <Button onClick={run} disabled={!m} isLoading={r?.kind === "cas" && r.pending}>
          {t.calculate}
        </Button>
      </div>

      {preview && (
        <div className="overflow-x-auto rounded-xl border border-dashed border-border px-3 py-2 text-[15px]" dir="ltr">
          <Tex tex={preview} fallback={line} display />
        </div>
      )}

      {r && (
        <section className="space-y-2 rounded-xl border border-border bg-surface-card p-3" aria-live="polite">
          {r.kind === "error" ? (
            <p className="text-[13px] text-semantic-error">{r.error}</p>
          ) : r.kind === "cas" && r.pending ? (
            <p className="animate-pulse text-[13px] text-text-tertiary">{t.working}</p>
          ) : (
            <>
              <div className="space-y-1.5 overflow-x-auto text-[16px]" dir="ltr">
                {r.kind === "cas" &&
                  r.items.map((it, k) => (
                    <div key={k} className="flex flex-wrap items-baseline gap-2">
                      <Tex tex={it.tex} fallback={it.text} display={false} />
                      {it.note && <span className="font-mono text-[12px] text-text-tertiary">{it.note}</span>}
                    </div>
                  ))}
                {r.kind === "value" && <Tex tex={r.shown.tex} fallback={r.shown.text} />}
                {r.kind === "func" && <Tex tex={r.tex} fallback={r.text} />}
              </div>
              {r.kind === "cas" && r.note && <p className="text-[11.5px] text-text-tertiary">{r.note}</p>}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <CopyButton text={text} c={c} />
                <Button size="sm" variant="ghost" onClick={() => sendToSheet(submitted[0]?.src ?? line)}>
                  {t.sendToSheet}
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      <p className="text-[11.5px] text-text-tertiary">{t.casNote}</p>
    </div>
  );
}
