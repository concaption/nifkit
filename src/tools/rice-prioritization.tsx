"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { CopyButton, DownloadButton, Panel, fmt, type ToolProps } from "./kit";
import { nf, parseNum, toCsv } from "./_tk-finance/ui";

type Item = { id: number; name: string; reach: string; impact: string; conf: string; effort: string };
type Key = "name" | "reach" | "impact" | "conf" | "effort" | "score";
const KEY = "nifkit:rice";
let iid = 1;
const I = (name: string, reach: string, impact: string, conf: string, effort: string): Item => ({ id: iid++, name, reach, impact, conf, effort });

const score = (x: Item) => {
  const r = parseNum(x.reach),
    i = Number(x.impact),
    c = Number(x.conf) / 100,
    e = parseNum(x.effort);
  return r >= 0 && e > 0 ? (r * i * c) / e : NaN;
};

export default function RicePrioritization({ t, c }: ToolProps) {
  const sample = () => [I(t.ex1, "2000", "2", "80", "2"), I(t.ex2, "500", "3", "50", "4"), I(t.ex3, "8000", "0.5", "100", "1"), I(t.ex4, "1200", "1", "80", "0.5")];
  const [items, setItems] = useState<Item[]>(sample);
  const [sort, setSort] = useState<{ k: Key; desc: boolean }>({ k: "score", desc: true });
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const arr = JSON.parse(raw) as Partial<Item>[];
        if (Array.isArray(arr)) setItems(arr.map((x) => I(String(x.name ?? ""), String(x.reach ?? ""), String(x.impact ?? "1"), String(x.conf ?? "80"), String(x.effort ?? ""))));
      }
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items.map(({ id: _id, ...x }) => x)));
    } catch {}
  }, [items]);

  const up = (id: number, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const sorted = useMemo(() => {
    const val = (x: Item): number | string => (sort.k === "score" ? score(x) : sort.k === "name" ? x.name.toLowerCase() : sort.k === "impact" || sort.k === "conf" ? Number(x[sort.k]) : parseNum(x[sort.k]));
    return [...items].sort((a, b) => {
      const va = val(a),
        vb = val(b);
      if (typeof va === "number" && typeof vb === "number") {
        const na = Number.isFinite(va) ? va : -Infinity,
          nb = Number.isFinite(vb) ? vb : -Infinity;
        return sort.desc ? nb - na : na - nb;
      }
      return sort.desc ? String(vb).localeCompare(String(va)) : String(va).localeCompare(String(vb));
    });
  }, [items, sort]);
  const ranks = useMemo(() => {
    const byScore = [...items].filter((x) => Number.isFinite(score(x))).sort((a, b) => score(b) - score(a));
    return new Map(byScore.map((x, i) => [x.id, i + 1]));
  }, [items]);

  const impactOpts = [
    { value: "3", label: t.i3 },
    { value: "2", label: t.i2 },
    { value: "1", label: t.i1 },
    { value: "0.5", label: t.i05 },
    { value: "0.25", label: t.i025 },
  ];
  const confOpts = [
    { value: "100", label: t.c100 },
    { value: "80", label: t.c80 },
    { value: "50", label: t.c50 },
  ];
  const csv = toCsv([[t.rank, t.name, t.reach, t.impact, t.conf, t.effort, t.score], ...sorted.map((x) => [ranks.get(x.id) ?? "", x.name, x.reach, x.impact, x.conf + "%", x.effort, Number.isFinite(score(x)) ? score(x).toFixed(1) : ""])]);
  const md = [`| # | ${t.name} | ${t.score} |`, "|---|---|---|", ...sorted.map((x) => `| ${ranks.get(x.id) ?? "-"} | ${x.name.replace(/\|/g, "/")} | ${Number.isFinite(score(x)) ? nf(score(x), 1) : "-"} |`)].join("\n");

  const Head = ({ k, label, num = true }: { k: Key; label: string; num?: boolean }) => (
    <th scope="col" className={"px-2 py-2 font-medium " + (num ? "text-end" : "text-start")} aria-sort={sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1 rounded hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "name" }))}>
        {label}
        {sort.k === k && (sort.desc ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />)}
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      <Panel className="overflow-x-auto p-0">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="border-b border-border text-xs text-text-secondary">
            <tr>
              <th scope="col" className="w-10 px-2 py-2 text-start font-medium">#</th>
              <Head k="name" label={t.name} num={false} />
              <Head k="reach" label={t.reach} />
              <Head k="impact" label={t.impact} />
              <Head k="conf" label={t.conf} />
              <Head k="effort" label={t.effort} />
              <Head k="score" label={t.score} />
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((x) => {
              const s = score(x);
              return (
                <tr key={x.id} className="border-b border-border last:border-0">
                  <td className="px-2 py-1.5 tabular-nums text-text-tertiary">{ranks.get(x.id) ?? "-"}</td>
                  <td className="px-2 py-1.5">
                    <input className="field w-full min-w-40" dir="auto" aria-label={t.name} value={x.name} onChange={(e) => up(x.id, { name: e.target.value })} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input className="field w-24 text-end" inputMode="decimal" dir="ltr" aria-label={t.reach} value={x.reach} onChange={(e) => up(x.id, { reach: e.target.value })} />
                  </td>
                  <td className="w-36 px-2 py-1.5">
                    <Select aria-label={t.impact} size="sm" value={x.impact} onChange={(v) => up(x.id, { impact: v })} options={impactOpts} />
                  </td>
                  <td className="w-32 px-2 py-1.5">
                    <Select aria-label={t.conf} size="sm" value={x.conf} onChange={(v) => up(x.id, { conf: v })} options={confOpts} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input className="field w-20 text-end" inputMode="decimal" dir="ltr" aria-label={t.effort} value={x.effort} onChange={(e) => up(x.id, { effort: e.target.value })} />
                  </td>
                  <td className="px-2 py-1.5 text-end text-base font-semibold tabular-nums text-text-primary" dir="ltr">
                    {Number.isFinite(s) ? nf(s, 1) : "-"}
                  </td>
                  <td className="px-2 py-1.5">
                    <IconButton label={fmt(t.remove, { n: x.name || "" })} variant="danger" onClick={() => setItems((xs) => xs.filter((y) => y.id !== x.id))}>
                      <Trash2 size={16} aria-hidden="true" />
                    </IconButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" className="gap-1.5" onClick={() => setItems((xs) => [...xs, I("", "", "1", "80", "1")])}>
          <Plus size={16} aria-hidden="true" />
          {t.add}
        </Button>
        <DownloadButton data={csv} filename="rice-scores.csv" type="text/csv;charset=utf-8" c={c} label="CSV" size="md" />
        <CopyButton text={md} c={c} size="md" label={t.copyMd} />
        <Button variant="ghost" onClick={() => setItems(sample())}>
          {t.reset}
        </Button>
        <Button variant="ghost" onClick={() => setItems([])}>
          {c.clear}
        </Button>
      </div>
      <p className="text-xs leading-5 text-text-tertiary">{t.how}</p>
      <p className="text-xs leading-5 text-text-tertiary">{t.saved}</p>
    </div>
  );
}
