"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, Panel, Stat, Stats, type ToolProps } from "./kit";
import { num } from "./_utilities-2/num";

const f = (x: number) => {
  if (!isFinite(x)) return "-";
  const r = Number(x.toPrecision(10));
  return String(Object.is(r, -0) ? 0 : r);
};
const signed = (x: number) => (x < 0 ? `- ${f(-x)}` : `+ ${f(x)}`);

function Plot({ a, b, c, roots }: { a: number; b: number; c: number; roots: number[] }) {
  const vx = -b / (2 * a);
  const span = Math.max(4, ...roots.map((r) => Math.abs(r - vx) * 1.6));
  const x0 = vx - span, x1 = vx + span;
  const N = 120;
  const pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    pts.push([x, a * x * x + b * x + c]);
  }
  const ys = pts.map((p) => p[1]).concat(0);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 1e-9) (y0 -= 1), (y1 += 1);
  const pad = (y1 - y0) * 0.08;
  y0 -= pad;
  y1 += pad;
  const W = 600, H = 300;
  const sx = (x: number) => ((x - x0) / (x1 - x0)) * W;
  const sy = (y: number) => H - ((y - y0) / (y1 - y0)) * H;
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full text-text-tertiary" role="img" aria-label="y = ax² + bx + c">
      {y0 < 0 && y1 > 0 && <line x1={0} x2={W} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeWidth={1} />}
      {x0 < 0 && x1 > 0 && <line y1={0} y2={H} x1={sx(0)} x2={sx(0)} stroke="currentColor" strokeWidth={1} />}
      <line y1={0} y2={H} x1={sx(vx)} x2={sx(vx)} stroke="currentColor" strokeDasharray="4 4" strokeWidth={1} />
      <path d={d} fill="none" className="stroke-brand-primary" strokeWidth={2.5} />
      {roots.map((r, i) => (
        <circle key={i} cx={sx(r)} cy={sy(0)} r={5} className="fill-brand-primary" />
      ))}
      <circle cx={sx(vx)} cy={sy(a * vx * vx + b * vx + c)} r={4} fill="currentColor" />
    </svg>
  );
}

export default function QuadraticSolver({ t }: ToolProps) {
  const [sa, setA] = useState("1");
  const [sb, setB] = useState("-3");
  const [sc, setC] = useState("2");
  const a = num(sa), b = num(sb), c = num(sc);
  const valid = [a, b, c].every(isFinite);
  let err: string | null = null;
  if (!valid) err = t.invalid;
  else if (a === 0) err = t.notQuadratic;
  const ok = valid && a !== 0;

  const D = b * b - 4 * a * c;
  const vx = -b / (2 * a);
  const vy = c - (b * b) / (4 * a);
  let r1 = "", r2 = "", kind = "";
  const real: number[] = [];
  if (ok) {
    if (D > 0) {
      // Numerically stable form avoids cancellation when b is large.
      const q = -0.5 * (b + Math.sign(b || 1) * Math.sqrt(D));
      const x1 = q / a, x2 = c / q;
      const [lo, hi] = x1 < x2 ? [x1, x2] : [x2, x1];
      real.push(lo, hi);
      r1 = f(lo);
      r2 = f(hi);
      kind = t.twoReal;
    } else if (D === 0) {
      real.push(vx);
      r1 = r2 = f(vx);
      kind = t.oneReal;
    } else {
      const im = Math.sqrt(-D) / (2 * Math.abs(a));
      r1 = `${f(vx)} + ${f(im)}i`;
      r2 = `${f(vx)} - ${f(im)}i`;
      kind = t.complex;
    }
  }
  const eq = ok ? `${f(a)}x² ${signed(b)}x ${signed(c)} = 0` : "";
  const factored = ok && real.length ? `${f(a) === "1" ? "" : f(a)}(x ${signed(-real[0])})${real.length === 2 ? `(x ${signed(-real[1])})` : "²"}` : "";
  const vertexForm = ok ? `${f(a) === "1" ? "" : f(a)}(x ${signed(-vx)})² ${signed(vy)}` : "";

  return (
    <div className="space-y-4">
      <Controls>
        {(
          [
            ["a", sa, setA],
            ["b", sb, setB],
            ["c", sc, setC],
          ] as const
        ).map(([k, v, set]) => (
          <div key={k} className="w-[calc(33.333%-0.667rem)] sm:w-28">
            <Input label={k} value={v} onChange={(e) => set(e.target.value)} inputMode="decimal" dir="ltr" className="font-mono" />
          </div>
        ))}
        <p className="pb-3 font-mono text-sm text-text-secondary" dir="ltr">
          {eq || "ax² + bx + c = 0"}
        </p>
      </Controls>
      <ErrorText msg={err} />
      {ok && (
        <>
          <Stats>
            <Stat label="x₁" value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{r1}</span>} hint={kind} />
            <Stat label="x₂" value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{r2}</span>} />
            <Stat label={t.discriminant} value={<span dir="ltr" className="font-mono">{f(D)}</span>} hint="b² - 4ac" />
            <Stat label={t.vertex} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">({f(vx)}, {f(vy)})</span>} hint={a > 0 ? t.minimum : t.maximum} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-2 text-sm">
              <p className="font-medium text-text-primary">{t.steps}</p>
              <ol className="list-decimal space-y-1.5 ps-5 font-mono text-[13px] text-text-secondary" dir="ltr">
                <li>D = ({f(b)})² - 4·{f(a)}·{f(c)} = {f(D)}</li>
                <li>x = (-b ± √D) / 2a = ({f(-b)} ± √{f(D)}) / {f(2 * a)}</li>
                <li>
                  x₁ = {r1}, x₂ = {r2}
                </li>
                <li>
                  {t.sum}: {f(-b / a)} · {t.product}: {f(c / a)}
                </li>
              </ol>
              <p className="pt-2 font-medium text-text-primary">{t.forms}</p>
              <ul className="space-y-1 font-mono text-[13px] text-text-secondary" dir="ltr">
                <li>{eq}</li>
                {factored && <li>{factored} = 0</li>}
                <li>y = {vertexForm}</li>
                <li>
                  {t.axis}: x = {f(vx)} · {t.yIntercept}: (0, {f(c)})
                </li>
              </ul>
            </Panel>
            <Panel>
              <Plot a={a} b={b} c={c} roots={real} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
