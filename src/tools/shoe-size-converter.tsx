"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, DownloadButton, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { parseNum, toCsv } from "./_utilities/num";
import { cn } from "@/lib/utils";

type Cat = "men" | "women" | "kids";
type Sys = "us" | "uk" | "eu" | "cm";
type Row = { us: string; uk: string; eu: string; cm: number };

// Typical brand-average charts. cm is foot length (also the Japanese / Mondopoint size).
const MEN: Row[] = [
  ["6", "5.5", "38.5", 24], ["6.5", "6", "39", 24.5], ["7", "6.5", "40", 25], ["7.5", "7", "40.5", 25.5], ["8", "7.5", "41", 26], ["8.5", "8", "42", 26.5],
  ["9", "8.5", "42.5", 27], ["9.5", "9", "43", 27.5], ["10", "9.5", "44", 28], ["10.5", "10", "44.5", 28.5], ["11", "10.5", "45", 29], ["11.5", "11", "45.5", 29.5],
  ["12", "11.5", "46", 30], ["13", "12.5", "47.5", 31], ["14", "13.5", "48.5", 32], ["15", "14.5", "49.5", 33],
].map(([us, uk, eu, cm]) => ({ us: String(us), uk: String(uk), eu: String(eu), cm: Number(cm) }));
const WOMEN: Row[] = [
  ["4", "2", "34.5", 21], ["4.5", "2.5", "35", 21.5], ["5", "3", "35.5", 22], ["5.5", "3.5", "36", 22.5], ["6", "4", "36.5", 23], ["6.5", "4.5", "37.5", 23.5],
  ["7", "5", "38", 24], ["7.5", "5.5", "38.5", 24.5], ["8", "6", "39", 25], ["8.5", "6.5", "40", 25.5], ["9", "7", "40.5", 26], ["9.5", "7.5", "41", 26.5],
  ["10", "8", "42", 27], ["10.5", "8.5", "42.5", 27.5], ["11", "9", "43", 28], ["12", "10", "44", 29],
].map(([us, uk, eu, cm]) => ({ us: String(us), uk: String(uk), eu: String(eu), cm: Number(cm) }));
const KIDS: Row[] = [
  ["4C", "3.5", "19.5", 10.5], ["5C", "4.5", "21", 11.5], ["6C", "5.5", "22", 12], ["7C", "6.5", "23.5", 13], ["8C", "7.5", "25", 14], ["9C", "8.5", "26", 15],
  ["10C", "9.5", "27", 16], ["11C", "10.5", "28", 17], ["12C", "11.5", "29.5", 18], ["13C", "12.5", "31", 19], ["1Y", "13.5", "32", 20], ["2Y", "1", "33.5", 21],
  ["3Y", "2", "35", 22], ["4Y", "3", "36", 23], ["5Y", "4", "37.5", 23.5], ["6Y", "5", "38.5", 24], ["7Y", "6", "40", 25],
].map(([us, uk, eu, cm]) => ({ us: String(us), uk: String(uk), eu: String(eu), cm: Number(cm) }));
const CHARTS: Record<Cat, Row[]> = { men: MEN, women: WOMEN, kids: KIDS };

const val = (r: Row, s: Sys) => (s === "cm" ? String(r.cm) : r[s]);

export default function ShoeSizeConverter({ t, c }: ToolProps) {
  const [cat, setCat] = useState<Cat>("men");
  const [from, setFrom] = useState<Sys>("us");
  const [size, setSize] = useState("9");
  const [foot, setFoot] = useState("");
  const chart = CHARTS[cat];
  const sysLabel: Record<Sys, string> = { us: t.us, uk: t.uk, eu: t.eu, cm: t.cm };

  const footCm = parseNum(foot);
  const idx = useMemo(() => {
    if (Number.isFinite(footCm) && footCm > 0) {
      // Smallest size whose foot length is at least the measured foot (round up for comfort).
      const i = chart.findIndex((r) => r.cm >= footCm - 0.05);
      return i < 0 ? chart.length - 1 : i;
    }
    const i = chart.findIndex((r) => val(r, from) === size);
    return i < 0 ? 0 : i;
  }, [chart, from, size, footCm]);
  const row = chart[idx];
  const line = `${t[cat]}: ${t.us} ${row.us}, ${t.uk} ${row.uk}, ${t.eu} ${row.eu}, ${t.jp} ${row.cm} cm`;
  const csv = toCsv([[t.us, t.uk, t.eu, `${t.jp} (cm)`, "in"], ...chart.map((r) => [r.us, r.uk, r.eu, r.cm, +(r.cm / 2.54).toFixed(2)])]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.category}>
          <Segmented size="field"
            value={cat}
            onChange={(v) => {
              setCat(v);
              setSize(val(CHARTS[v][Math.floor(CHARTS[v].length / 2)], from));
            }}
            label={t.category}
            options={[
              { value: "men", label: t.men },
              { value: "women", label: t.women },
              { value: "kids", label: t.kids },
            ]}
          />
        </Field>
        <Field label={t.system}>
          <Segmented size="field"
            value={from}
            onChange={(v) => {
              setFrom(v);
              setSize(val(row, v));
            }}
            label={t.system}
            options={(["us", "uk", "eu", "cm"] as Sys[]).map((s) => ({ value: s, label: sysLabel[s] }))}
          />
        </Field>
        <Select
          label={t.size}
          value={val(row, from)}
          onChange={(v) => {
            setFoot("");
            setSize(v);
          }}
          options={chart.map((r) => ({ value: val(r, from), label: val(r, from) }))}
          containerClassName="w-32"
        />
        <Num label={t.footLength} value={foot} onChange={setFoot} suffix="cm" hint={t.footHint} className="w-full sm:w-44" />
      </Controls>
      <Headline label={fmt(t.yourSize, { cat: t[cat] })} value={`${t.us} ${row.us} · ${t.uk} ${row.uk} · ${t.eu} ${row.eu}`} sub={`${t.jp} ${row.cm} cm · ${(row.cm / 2.54).toFixed(2)} in`} copy={line} c={c} />
      <div className="panel p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="text-sm font-medium text-text-primary">{fmt(t.chart, { cat: t[cat] })}</div>
          <div className="flex gap-1.5">
            <DownloadButton data={csv} filename={`shoe-sizes-${cat}.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
            <CopyButton text={csv} c={c} />
          </div>
        </div>
        <div className="max-h-[28rem] overflow-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-surface-section text-text-secondary">
              <tr>
                {[t.us, t.uk, t.eu, `${t.jp} (cm)`, "in"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.map((r, i) => (
                <tr
                  key={r.us}
                  className={cn("cursor-pointer border-t border-border hover:bg-surface-section", i === idx && "bg-brand-primary-light font-medium")}
                  onClick={() => {
                    setFoot("");
                    setSize(val(r, from));
                  }}
                >
                  <td className="px-4 py-1.5">
                    <button
                      type="button"
                      className="text-start focus-visible:underline focus-visible:outline-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFoot("");
                        setSize(val(r, from));
                      }}
                    >
                      {r.us}
                    </button>
                  </td>
                  <td className="px-4 py-1.5">{r.uk}</td>
                  <td className="px-4 py-1.5">{r.eu}</td>
                  <td className="px-4 py-1.5">{r.cm}</td>
                  <td className="px-4 py-1.5">{(r.cm / 2.54).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
