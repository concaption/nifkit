"use client";
// High-school GPA with course levels: unweighted (4.0) and weighted GPA side by side. Honors, AP, IB and
// dual-enrollment bonuses are editable (common defaults: Honors +0.5, AP/IB/dual +1.0). Used by
// high-school-gpa-calculator and weighted-gpa-calculator; courses are saved in this browser.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, CopyButton, MoreOptions, ResultHero, Stat, Stats, fmt, type ToolProps } from "../kit";
import { Num } from "../_utilities/ui";
import { US_BANDS, bandOf } from "./convert";

type Level = "reg" | "hon" | "ap" | "ib" | "de";
const LEVELS: Level[] = ["reg", "hon", "ap", "ib", "de"];
type Course = { id: number; name: string; grade: string; credits: string; level: Level };
let uid = 0;
const mk = (name: string, grade: string, level: Level, credits = "1"): Course => ({ id: ++uid, name, grade, credits, level });
const LETTERS = US_BANDS.map((b) => b.g);

/** Grade points for a letter or a percentage. */
function points(g: string): number | null {
  const s = g.trim().toUpperCase();
  const band = US_BANDS.find((b) => b.g === s);
  if (band) return band.p;
  const n = Number(s.replace("%", ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 && s !== "" ? bandOf(n).p : null;
}

export default function HsGpa({ t, c, variant }: ToolProps & { variant: "hs" | "weighted" }) {
  const key = `nifkit:hs-gpa:${variant}`;
  const sample = () =>
    variant === "weighted"
      ? [mk("AP Calculus", "A-", "ap"), mk("Honors English", "B+", "hon"), mk("AP Biology", "B", "ap"), mk("Spanish III", "A", "reg"), mk("US History", "A-", "reg"), mk("IB Art SL", "A", "ib")]
      : [mk("Algebra II", "B+", "reg"), mk("English 10", "A-", "reg"), mk("Chemistry", "B", "hon"), mk("World History", "A", "reg"), mk("Spanish II", "A-", "reg"), mk("PE", "A", "reg", "0.5")];
  const [rows, setRows] = useState<Course[]>(sample);
  const [bonus, setBonus] = useState<Record<Level, string>>({ reg: "0", hon: "0.5", ap: "1", ib: "1", de: "1" });
  const [noBonusF, setNoBonusF] = useState(true);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const d = JSON.parse(raw) as { rows: Course[]; bonus?: Record<Level, string> };
        if (d.rows?.length) setRows(d.rows.map((r) => ({ ...r, id: ++uid })));
        if (d.bonus) setBonus(d.bonus);
      }
    } catch {}
  }, [key]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ rows, bonus }));
    } catch {}
  }, [key, rows, bonus]);

  const patch = (id: number, p: Partial<Course>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const res = useMemo(() => {
    let cr = 0,
      uw = 0,
      w = 0,
      counted = 0;
    for (const r of rows) {
      const p = points(r.grade),
        k = Number(r.credits);
      if (p === null || !Number.isFinite(k) || k <= 0) continue;
      const b = Number(bonus[r.level]) || 0;
      cr += k;
      uw += p * k;
      w += (p > 0 || !noBonusF ? p + b : p) * k;
      counted++;
    }
    return cr ? { uw: uw / cr, w: w / cr, cr, counted } : null;
  }, [rows, bonus, noBonusF]);
  const levelOpts = LEVELS.map((l) => ({ value: l, label: t[`l_${l}`] }));
  const gradeOpts = LETTERS.map((g) => ({ value: g, label: g }));

  const headline = variant === "weighted" ? "w" : "uw";
  return (
    <div className="space-y-4">
      {res && (
        <div className="grid gap-4 sm:grid-cols-2" aria-live="polite">
          <ResultHero label={t.weighted} value={res.w.toFixed(2)} sub={t.weightedSub} tone={headline === "w" ? "brand" : "neutral"} action={<CopyButton text={res.w.toFixed(2)} c={c} />} />
          <ResultHero label={t.unweighted} value={res.uw.toFixed(2)} sub={fmt(t.unweightedSub, { g: bandOf(res.uw * 25).g })} tone={headline === "uw" ? "brand" : "neutral"} action={<CopyButton text={res.uw.toFixed(2)} c={c} />} />
        </div>
      )}
      <section className="panel space-y-3">
        <div className="hidden grid-cols-[minmax(0,1fr)_6rem_5rem_9rem_2.25rem] gap-2 text-xs font-medium text-text-tertiary sm:grid">
          <span>{t.course}</span>
          <span>{t.grade}</span>
          <span>{t.credits}</span>
          <span>{t.level}</span>
          <span />
        </div>
        <ul className="space-y-3 sm:space-y-2">
          {rows.map((r, i) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_5.5rem_4.5rem_2.25rem] gap-2 border-b border-border pb-3 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_9rem_2.25rem] sm:border-0 sm:pb-0">
              <input className="field col-span-4 sm:col-span-1" dir="auto" aria-label={fmt(t.courseN, { n: i + 1 })} placeholder={fmt(t.courseN, { n: i + 1 })} value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} />
              <Select aria-label={t.grade} value={LETTERS.includes(r.grade) ? r.grade : ""} onChange={(v) => patch(r.id, { grade: v })} options={gradeOpts} placeholder="-" />
              <Num ariaLabel={t.credits} value={r.credits} onChange={(v) => patch(r.id, { credits: v })} />
              <Select aria-label={t.level} containerClassName="max-sm:order-last max-sm:col-span-3" value={r.level} onChange={(v) => patch(r.id, { level: v as Level })} options={levelOpts} />
              <IconButton label={c.remove} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((rs) => [...rs, mk("", "", "reg")])}>
            <Plus size={15} aria-hidden="true" />
            {t.addCourse}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRows(sample())}>
            {c.trySample}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRows([mk("", "", "reg"), mk("", "", "reg"), mk("", "", "reg")])}>
            {c.clear}
          </Button>
        </div>
      </section>
      {res && (
        <Stats>
          <Stat label={t.totalCredits} value={res.cr} />
          <Stat label={t.courses} value={res.counted} />
          <Stat label={t.boost} value={`+${(res.w - res.uw).toFixed(2)}`} />
        </Stats>
      )}
      <MoreOptions c={c} defaultOpen={variant === "weighted"}>
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">{t.bonusTitle}</p>
          <div className="flex flex-wrap gap-3">
            {LEVELS.filter((l) => l !== "reg").map((l) => (
              <Num key={l} className="w-28" label={t[`l_${l}`]} value={bonus[l]} onChange={(v) => setBonus((b) => ({ ...b, [l]: v }))} prefix="+" />
            ))}
          </div>
          <Check label={t.noBonusF} v={noBonusF} set={setNoBonusF} />
          <p className="text-xs text-text-tertiary">{t.bonusNote}</p>
        </div>
      </MoreOptions>
    </div>
  );
}
