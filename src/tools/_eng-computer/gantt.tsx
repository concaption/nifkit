"use client";
// Gantt chart for the scheduling simulators (drawn with the shared Diagram frame for PNG/SVG export).
import { Diagram } from "../eng-plot";
import { HUES } from "./ui";

export type GanttSlice = { id: string | null; kind: "run" | "idle" | "cs"; start: number; end: number };

const num = (v: number) => String(Math.round(v * 1000) / 1000);

export function Gantt({ slices, ids, idleLabel, csLabel, exportName, ariaLabel }: { slices: GanttSlice[]; ids: string[]; idleLabel: string; csLabel: string; exportName: string; ariaLabel: string }) {
  if (!slices.length) return null;
  const W = 820, padX = 14, barY = 10, barH = 46;
  const t0 = slices[0].start, t1 = slices[slices.length - 1].end;
  const span = t1 - t0 || 1;
  const x = (v: number) => padX + ((v - t0) / span) * (W - 2 * padX);
  // Time labels: every boundary, skipping ones that would collide with the previous label.
  const marks: number[] = [];
  const bounds = [t0, ...slices.map((s) => s.end)];
  for (const b of bounds) {
    if (marks.length && Math.abs(b - marks[marks.length - 1]) < 1e-9) continue;
    if (marks.length && x(b) - x(marks[marks.length - 1]) < 18 && b !== t1) continue;
    if (marks.length && b === t1 && x(b) - x(marks[marks.length - 1]) < 18) marks.pop();
    marks.push(b);
  }
  return (
    <Diagram width={W} height={barY + barH + 30} exportName={exportName} ariaLabel={ariaLabel}>
      <defs>
        <pattern id="gantt-idle" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-border)" strokeWidth="2" />
        </pattern>
      </defs>
      {slices.map((s, i) => {
        const xa = x(s.start), xb = x(s.end), w = xb - xa;
        const color = s.kind === "run" ? HUES[Math.max(0, ids.indexOf(s.id ?? "")) % HUES.length] : undefined;
        const label = s.kind === "run" ? s.id ?? "" : s.kind === "cs" ? csLabel : idleLabel;
        return (
          <g key={i}>
            <rect x={xa} y={barY} width={Math.max(w, 0.5)} height={barH} fill={s.kind === "idle" ? "url(#gantt-idle)" : s.kind === "cs" ? "var(--color-text-tertiary)" : color} fillOpacity={s.kind === "run" ? 0.85 : s.kind === "cs" ? 0.5 : 1} stroke="var(--color-surface-card)" strokeWidth={1} />
            {w > Math.max(14, label.length * 7) && (
              <text x={xa + w / 2} y={barY + barH / 2 + 5} textAnchor="middle" fontSize="13" fontWeight="600" fill={s.kind === "run" ? "#fff" : "var(--color-text-secondary)"}>
                {label}
              </text>
            )}
          </g>
        );
      })}
      <rect x={x(t0)} y={barY} width={x(t1) - x(t0)} height={barH} fill="none" stroke="var(--color-border)" />
      {marks.map((m) => (
        <g key={m}>
          <line x1={x(m)} x2={x(m)} y1={barY + barH} y2={barY + barH + 5} stroke="var(--color-text-tertiary)" />
          <text x={x(m)} y={barY + barH + 19} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">
            {num(m)}
          </text>
        </g>
      ))}
    </Diagram>
  );
}
