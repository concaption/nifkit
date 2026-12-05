"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable } from "./_eng-structures/ui";
import { GRADES, IT, SHAFT_LETTERS, fit, holeLimits, shaftLimits } from "./_eng-structures/iso286";

const PRESETS: [string, string, string, string, string][] = [
  // key, hole letter, hole grade, shaft letter, shaft grade
  ["H11/c11", "H", "11", "c", "11"],
  ["H9/d9", "H", "9", "d", "9"],
  ["H8/f7", "H", "8", "f", "7"],
  ["H7/g6", "H", "7", "g", "6"],
  ["H7/h6", "H", "7", "h", "6"],
  ["H7/k6", "H", "7", "k", "6"],
  ["H7/n6", "H", "7", "n", "6"],
  ["H7/p6", "H", "7", "p", "6"],
  ["H7/s6", "H", "7", "s", "6"],
  ["H7/u6", "H", "7", "u", "6"],
  ["C11/h11", "C", "11", "h", "11"],
  ["F8/h7", "F", "8", "h", "7"],
  ["G7/h6", "G", "7", "h", "6"],
  ["K7/h6", "K", "7", "h", "6"],
  ["P7/h6", "P", "7", "h", "6"],
];

export default function FitsAndTolerances({ t }: ToolProps) {
  const [size, setSize] = useState(25);
  const [hl, setHl] = useState("H");
  const [hg, setHg] = useState("7");
  const [sl, setSl] = useState("g");
  const [sg, setSg] = useState("6");
  const preset = PRESETS.find((p) => p[1] === hl && p[2] === hg && p[3] === sl && p[4] === sg)?.[0] ?? "custom";
  const okSize = size > 0 && size <= 500;
  const hole = okSize ? holeLimits(hl, hg, size) : null;
  const shaft = okSize ? shaftLimits(sl, sg, size) : null;
  const f = hole && shaft ? fit(hole, shaft) : null;
  const letterOpts = (upper: boolean) => SHAFT_LETTERS.map((l) => ({ value: upper ? l.toUpperCase() : l, label: upper ? l.toUpperCase() : l }));
  const gradeOpts = GRADES.map((g) => ({ value: g, label: `IT${g}` }));
  const um = (v: number) => `${v > 0 ? "+" : ""}${fmtEng(v)} µm`;
  const mm = (v: number) => (size + v / 1000).toFixed(4);
  const itRows = useMemo(() => (okSize ? GRADES.slice(2, 17).map((g) => [`IT${g}`, `${fmtEng(IT(g, size))} µm`, `${(IT(g, size) / 1000).toFixed(4)} mm`]) : []), [size, okSize]);

  // Tolerance zone diagram.
  const zone = (() => {
    if (!hole || !shaft) return null;
    const W = 520, H = 260, zy = 130;
    const vals = [hole.upper, hole.lower, shaft.upper, shaft.lower, 0];
    const top = Math.max(...vals), bot = Math.min(...vals);
    const sc = (H - 60) / Math.max(top - bot, 1);
    const Y = (v: number) => zy - (v - (top + bot) / 2) * sc;
    const bar = (x: number, l: NonNullable<typeof hole>, color: string, label: string) => (
      <g>
        <rect x={x} y={Y(l.upper)} width={120} height={Math.max(2, (l.upper - l.lower) * sc)} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.4} />
        <text x={x + 60} y={Y(l.upper) - 6} textAnchor="middle" fontSize="11" fill="var(--color-text-primary)">
          {um(l.upper)}
        </text>
        <text x={x + 60} y={Y(l.lower) + 15} textAnchor="middle" fontSize="11" fill="var(--color-text-primary)">
          {um(l.lower)}
        </text>
        <text x={x + 60} y={(Y(l.upper) + Y(l.lower)) / 2 + 4} textAnchor="middle" fontSize="12" fontWeight={600} fill={color}>
          {label}
        </text>
      </g>
    );
    return (
      <Diagram width={W} height={H} ariaLabel={t.zoneDiagram} exportName={`fit-${hl}${hg}-${sl}${sg}`}>
        <line x1={20} x2={W - 20} y1={Y(0)} y2={Y(0)} stroke="var(--color-text-secondary)" strokeWidth={1.4} />
        <text x={24} y={Y(0) - 5} fontSize="11" fill="var(--color-text-secondary)">
          {t.zeroLine} ({fmtEng(size)} mm)
        </text>
        {bar(130, hole, "var(--color-brand-primary)", `${hl}${hg}`)}
        {bar(290, shaft, "#0ea5e9", `${sl}${sg}`)}
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <NumIn className="w-36" label={t.size} value={size} onChange={setSize} unit="mm" min={0} max={500} />
        <div className="min-w-44 flex-1">
          <Select
            label={t.preset}
            value={preset}
            onChange={(v) => {
              const p = PRESETS.find((x) => x[0] === v);
              if (!p) return;
              setHl(p[1]);
              setHg(p[2]);
              setSl(p[3]);
              setSg(p[4]);
            }}
            options={[...PRESETS.map((p) => ({ value: p[0], label: `${p[0]} - ${t["fit_" + p[0].replace("/", "_")] ?? ""}` })), { value: "custom", label: t.custom }]}
          />
        </div>
      </Controls>
      <Panel className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Select label={t.holeLetter} value={hl} onChange={setHl} options={letterOpts(true)} />
        <Select label={t.holeGrade} value={hg} onChange={setHg} options={gradeOpts} />
        <Select label={t.shaftLetter} value={sl} onChange={setSl} options={letterOpts(false)} />
        <Select label={t.shaftGrade} value={sg} onChange={setSg} options={gradeOpts} />
      </Panel>
      {!okSize && <ErrorText msg={t.errSize} />}
      {okSize && (!hole || !shaft) && <ErrorText msg={fmt(t.errUndefined, { code: !hole ? hl + hg : sl + sg })} />}
      {hole && shaft && f && (
        <>
          <Stats>
            <Stat label={t.fitType} value={t[f.kind]} />
            <Stat label={f.maxC >= 0 ? t.maxClearance : t.minInterference} value={`${fmtEng(Math.abs(f.maxC))} µm`} />
            <Stat label={f.minC >= 0 ? t.minClearance : t.maxInterference} value={`${fmtEng(Math.abs(f.minC))} µm`} />
            <Stat label={t.fitTol} value={`${fmtEng(hole.it + shaft.it)} µm`} hint={`IT${hg} + IT${sg}`} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <ResultTable
              className="self-start"
              head={["", `${t.hole} ${hl}${hg}`, `${t.shaft} ${sl}${sg}`]}
              rows={[
                [t.upperDev, um(hole.upper), um(shaft.upper)],
                [t.lowerDev, um(hole.lower), um(shaft.lower)],
                [t.tolerance, `${fmtEng(hole.it)} µm`, `${fmtEng(shaft.it)} µm`],
                [t.maxSize, `${mm(hole.upper)} mm`, `${mm(shaft.upper)} mm`],
                [t.minSize, `${mm(hole.lower)} mm`, `${mm(shaft.lower)} mm`],
                [t.notation, `Ø${fmtEng(size)} ${hl}${hg} (${um(hole.upper)} / ${um(hole.lower)})`, `Ø${fmtEng(size)} ${sl}${sg} (${um(shaft.upper)} / ${um(shaft.lower)})`],
              ]}
            />
            <Panel>{zone}</Panel>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.itTable, { size: fmtEng(size) })}</h3>
            <ResultTable head={[t.grade, "µm", "mm"]} rows={itRows} />
          </div>
          <div className="panel space-y-1 text-[12.5px] text-text-secondary" dir="ltr">
            <p className="font-mono">i = 0.45·∛D + 0.001·D (µm), D = √(D_min·D_max) {t.sizeStep}</p>
            <p className="font-mono">IT5..IT18 = 7, 10, 16, 25, 40, 64, 100, 160, 250, 400, 640, 1000, 1600, 2500 × i</p>
            <p className="font-mono">{t.holeRule}</p>
          </div>
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
