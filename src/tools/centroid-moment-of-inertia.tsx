"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtEng } from "./eng-plot";
import { NumIn, ResultTable, Working } from "./_eng-structures/ui";
import { type Part, composite } from "./_eng-structures/sections";
import { SectionDrawing } from "./_eng-structures/SectionDrawing";

type Kind = Part["kind"];
type Row = Part & { id: number };
let uid = 1;
const R = (x: number, y: number, b: number, h: number, hole = false): Row => ({ id: uid++, kind: "rect", x, y, b, h, hole });

const PRESETS: Record<string, () => Row[]> = {
  tee: () => [R(0, 180, 200, 20), R(90, 0, 20, 180)],
  ibeam: () => [R(0, 0, 160, 15), R(72.5, 15, 15, 220), R(20, 235, 120, 15)],
  channel: () => [R(0, 0, 80, 12), R(0, 12, 10, 176), R(0, 188, 80, 12)],
  angle: () => [R(0, 0, 12, 120), R(12, 0, 68, 12)],
  plateHole: () => [R(0, 0, 200, 120), { id: uid++, kind: "circle", cx: 60, cy: 60, d: 50, hole: true }],
  arch: () => [R(0, 0, 120, 80), { id: uid++, kind: "semi", cx: 60, cy: 80, r: 60, dir: "up" }, { id: uid++, kind: "semi", cx: 60, cy: 0, r: 30, dir: "up", hole: true }],
  triangle: () => [R(0, 0, 100, 60), { id: uid++, kind: "tri", x1: 100, y1: 0, x2: 160, y2: 0, x3: 100, y3: 60 }, { id: uid++, kind: "quarter", cx: 0, cy: 60, r: 40, q: 2 }],
};

function defaults(kind: Kind, id: number): Row {
  switch (kind) {
    case "rect":
      return { id, kind, x: 0, y: 0, b: 50, h: 50 };
    case "circle":
      return { id, kind, cx: 25, cy: 25, d: 30 };
    case "tri":
      return { id, kind, x1: 0, y1: 0, x2: 60, y2: 0, x3: 0, y3: 40 };
    case "semi":
      return { id, kind, cx: 0, cy: 0, r: 30, dir: "up" };
    case "quarter":
      return { id, kind, cx: 0, cy: 0, r: 30, q: 1 };
  }
}

export default function CentroidMomentOfInertia({ t }: ToolProps) {
  const [unit, setUnit] = useState("mm");
  const [preset, setPreset] = useState("tee");
  const [rows, setRows] = useState<Row[]>(PRESETS.tee);
  const [hi, setHi] = useState<number | null>(null);
  const set = (id: number, p: Record<string, number | string | boolean>) => setRows((rs) => rs.map((r) => (r.id === id ? ({ ...r, ...p } as Row) : r)));
  const res = useMemo(() => composite(rows), [rows]);
  const u = unit;
  const kindOpts = [
    { value: "rect", label: t.rect },
    { value: "circle", label: t.circle },
    { value: "tri", label: t.tri },
    { value: "semi", label: t.semi },
    { value: "quarter", label: t.quarter },
  ];
  const field = (r: Row, key: string, label: string, min?: number) => (
    <NumIn key={key} compact className="w-24" label={label} value={(r as unknown as Record<string, number>)[key]} onChange={(v) => set(r.id, { [key]: v })} unit={u} min={min} />
  );

  const lines: (string | [string, string])[] = [];
  if (res) {
    const sumA = res.parts.reduce((s, p) => s + p.s * p.A, 0);
    lines.push("# " + t.stepCentroid);
    lines.push(`A = Σ Aᵢ = ${res.parts.map((p) => (p.s < 0 ? "- " : "") + fmtEng(p.A)).join(" + ").replace(/\+ -/g, "-")} = ${fmtEng(sumA)} ${u}²`);
    lines.push(`x̄ = Σ Aᵢxᵢ / A = ${fmtEng(res.parts.reduce((s, p) => s + p.s * p.A * p.cx, 0))} / ${fmtEng(sumA)} = ${fmtEng(res.cx)} ${u}`);
    lines.push(`ȳ = Σ Aᵢyᵢ / A = ${fmtEng(res.parts.reduce((s, p) => s + p.s * p.A * p.cy, 0))} / ${fmtEng(sumA)} = ${fmtEng(res.cy)} ${u}`);
    lines.push("# " + t.stepParallel);
    lines.push("Ix = Σ (Ixc,ᵢ + Aᵢ·dyᵢ²),  Iy = Σ (Iyc,ᵢ + Aᵢ·dxᵢ²),  Ixy = Σ (Ixyc,ᵢ + Aᵢ·dxᵢ·dyᵢ)   (holes subtract)");
    res.parts.forEach((p, i) => {
      lines.push(`${i + 1}: ${p.s < 0 ? "-" : "+"}[${fmtEng(p.Ixc)} + ${fmtEng(p.A)} × (${fmtEng(p.dy)})²] = ${fmtEng(p.s * (p.Ixc + p.A * p.dy * p.dy))} ${u}⁴`);
    });
    lines.push(`Ix = ${fmtEng(res.Ix)} ${u}⁴,  Iy = ${fmtEng(res.Iy)} ${u}⁴,  Ixy = ${fmtEng(res.Ixy)} ${u}⁴`);
    lines.push("# " + t.stepPrincipal);
    lines.push(`I1,2 = (Ix + Iy)/2 ± √[((Ix - Iy)/2)² + Ixy²] = ${fmtEng(res.I1)}, ${fmtEng(res.I2)} ${u}⁴`);
    lines.push(`tan 2θp = -2Ixy/(Ix - Iy)  ->  θp = ${fmtEng((res.thetaP * 180) / Math.PI)}°`);
  }

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select
            label={t.preset}
            value={preset}
            onChange={(p) => {
              setPreset(p);
              setRows(PRESETS[p]());
            }}
            options={Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] }))}
          />
        </div>
        <div className="w-28">
          <Select label={t.unit} value={unit} onChange={setUnit} options={["mm", "cm", "m", "in", "ft"].map((v) => ({ value: v, label: v }))} />
        </div>
      </Controls>

      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.parts}</h3>
          <Button size="sm" variant="secondary" onClick={() => setRows((rs) => [...rs, defaults("rect", uid++)])}>
            <Plus size={14} aria-hidden="true" />
            {t.addPart}
          </Button>
        </div>
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-3 last:border-0" onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(i)}>
            <span className="h-9 w-5 pt-2 text-sm font-medium text-text-secondary">{i + 1}</span>
            <Select containerClassName="w-36" size="sm" aria-label={fmt(t.partN, { n: i + 1 })} value={r.kind} onChange={(v) => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...defaults(v as Kind, r.id), hole: r.hole } : x)))} options={kindOpts} />
            {r.kind === "rect" && [field(r, "x", "x"), field(r, "y", "y"), field(r, "b", "b", 0), field(r, "h", "h", 0)]}
            {r.kind === "circle" && [field(r, "cx", "xc"), field(r, "cy", "yc"), field(r, "d", "d", 0)]}
            {r.kind === "tri" && [field(r, "x1", "x1"), field(r, "y1", "y1"), field(r, "x2", "x2"), field(r, "y2", "y2"), field(r, "x3", "x3"), field(r, "y3", "y3")]}
            {r.kind === "semi" && [
              field(r, "cx", "xc"),
              field(r, "cy", "yc"),
              field(r, "r", "r", 0),
              <Select
                key="dir"
                containerClassName="w-28"
                size="sm"
                aria-label={t.direction}
                value={r.dir}
                onChange={(v) => set(r.id, { dir: v })}
                options={[
                  { value: "up", label: t.up },
                  { value: "down", label: t.down },
                  { value: "left", label: t.left },
                  { value: "right", label: t.right },
                ]}
              />,
            ]}
            {r.kind === "quarter" && [
              field(r, "cx", "xc"),
              field(r, "cy", "yc"),
              field(r, "r", "r", 0),
              <Select key="q" containerClassName="w-32" size="sm" aria-label={t.quadrant} value={String(r.q)} onChange={(v) => set(r.id, { q: Number(v) })} options={[1, 2, 3, 4].map((q) => ({ value: String(q), label: fmt(t.quadrantN, { n: q }) }))} />,
            ]}
            <Check label={t.hole} v={!!r.hole} set={(b) => set(r.id, { hole: b })} />
            <IconButton label={t.remove} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
              <Trash2 size={15} />
            </IconButton>
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{t.partsHint}</p>
      </Panel>

      {!res && <ErrorText msg={t.errArea} />}
      {res && (
        <>
          <Stats>
            <Stat label={t.area} value={`${fmtEng(res.A)} ${u}²`} />
            <Stat label="x̄" value={`${fmtEng(res.cx)} ${u}`} />
            <Stat label="ȳ" value={`${fmtEng(res.cy)} ${u}`} />
            <Stat label="Ix" value={`${fmtEng(res.Ix)} ${u}⁴`} hint={t.aboutCentroid} />
            <Stat label="Iy" value={`${fmtEng(res.Iy)} ${u}⁴`} hint={t.aboutCentroid} />
            <Stat label="Ixy" value={`${fmtEng(res.Ixy)} ${u}⁴`} />
            <Stat label="I1 / I2" value={`${fmtEng(res.I1)} / ${fmtEng(res.I2)}`} hint={`θp = ${fmtEng((res.thetaP * 180) / Math.PI)}°`} />
            <Stat label="rx / ry" value={`${fmtEng(Math.sqrt(res.Ix / res.A))} / ${fmtEng(Math.sqrt(res.Iy / res.A))} ${u}`} />
            <Stat label="J = Ix + Iy" value={`${fmtEng(res.Ix + res.Iy)} ${u}⁴`} hint={t.polarHint} />
            <Stat label={t.ixBase} value={`${fmtEng(res.Ix + res.A * res.cy * res.cy)} ${u}⁴`} hint={t.ixBaseHint} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <SectionDrawing parts={rows} cx={res.cx} cy={res.cy} thetaP={res.thetaP} ariaLabel={t.drawing} exportName="composite-section" dims highlight={hi} />
              <p className="mt-2 text-xs text-text-tertiary">{t.drawingHint}</p>
            </Panel>
            <ResultTable
              className="self-start"
              head={["#", `A (${u}²)`, "xᵢ", "yᵢ", `Ixc (${u}⁴)`, `Iyc (${u}⁴)`, "dy", `A·dy²`]}
              rows={res.parts.map((p, i) => [
                `${i + 1}${p.s < 0 ? ` (${t.hole})` : ""}`,
                fmtEng(p.s * p.A),
                fmtEng(p.cx),
                fmtEng(p.cy),
                fmtEng(p.s * p.Ixc),
                fmtEng(p.s * p.Iyc),
                fmtEng(p.dy),
                fmtEng(p.s * p.A * p.dy * p.dy),
              ])}
            />
          </div>
          <Working title={t.working} lines={lines} />
        </>
      )}
    </div>
  );
}
