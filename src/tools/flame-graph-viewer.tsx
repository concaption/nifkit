"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, DownloadButton, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { invert, parseProfile, selfTable, toCollapsed, type FNode } from "./_debug/flame";
import { LogInput, useLog } from "./_debug/LogInput";
import { COLLAPSED_STACKS } from "./_debug/samples";

const ROW = 20;

function hue(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}
/** Classic flame graph palette: warm hues; library and runtime frames slightly cooler. */
function colour(name: string, matched: boolean | null) {
  if (matched === false) return "hsl(0 0% 78%)";
  if (matched === true) return "hsl(280 70% 70%)";
  const h = hue(name);
  const lib = /^(?:java\.|javax\.|jdk\.|sun\.|node:|\(|\[|native |v8::|libc|libpthread|kernel|gc;|G1|PS)/.test(name) || /node_modules/.test(name);
  return lib ? `hsl(${190 + (h % 30)} 55% ${70 + (h % 10)}%)` : `hsl(${(h % 55) + 5} ${70 + (h % 20)}% ${58 + (h % 14)}%)`;
}

type Box = { n: FNode; x: number; w: number; d: number };

function layout(focus: FNode, minFrac: number): { boxes: Box[]; depth: number } {
  const boxes: Box[] = [];
  let depth = 0;
  const walk = (n: FNode, x: number, d: number) => {
    const w = n.value / (focus.value || 1);
    if (w < minFrac) return;
    boxes.push({ n, x, w, d });
    if (d > depth) depth = d;
    let cx = x;
    for (const c of n.children) {
      walk(c, cx, d + 1);
      cx += c.value / (focus.value || 1);
    }
  };
  walk(focus, 0, 0);
  return { boxes, depth };
}

export default function FlameGraphViewer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [mode, setMode] = useState<"flame" | "icicle" | "inverted">("flame");
  const [q, setQ] = useState("");
  const [focusPath, setFocusPath] = useState<string[]>([]);
  const [hover, setHover] = useState<FNode | null>(null);
  const [tiny, setTiny] = useState(false);
  const text = useDeferredValue(log.text);
  const dq = useDeferredValue(q);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    try {
      return { p: parseProfile(text), err: "" };
    } catch (e) {
      return { p: null, err: (e as Error).message === "NOT_PROFILE" ? t.notProfile : t.badJson };
    }
  }, [text, t]);
  const tree = useMemo(() => (parsed?.p ? (mode === "inverted" ? invert(parsed.p.root) : parsed.p.root) : null), [parsed, mode]);
  const focus = useMemo(() => {
    let n = tree;
    for (const name of focusPath) {
      const c = n?.children.find((x) => x.name === name);
      if (!c) break;
      n = c;
    }
    return n;
  }, [tree, focusPath]);
  const lay = useMemo(() => (focus ? layout(focus, tiny ? 0 : 0.0015) : null), [focus, tiny]);
  const re = useMemo(() => {
    if (!dq) return null;
    try {
      return new RegExp(dq, "i");
    } catch {
      return new RegExp(dq.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    }
  }, [dq]);
  const matchPct = useMemo(() => {
    if (!re || !focus) return 0;
    let sum = 0;
    const walk = (n: FNode) => {
      if (n.depth > 0 && re.test(n.name)) {
        sum += n.value;
        return;
      }
      n.children.forEach(walk);
    };
    walk(focus);
    return (sum / (focus.value || 1)) * 100;
  }, [re, focus]);
  const hot = useMemo(() => (tree ? selfTable(tree).sort((a, b) => b.self - a.self).slice(0, 15) : []), [tree]);

  const unit = parsed?.p?.unit === "ms" ? "ms" : t.samples;
  const val = (v: number) => (parsed?.p?.unit === "ms" ? `${v.toFixed(v >= 100 ? 0 : 1)} ms` : v.toLocaleString());
  const pathOf = (n: FNode) => {
    const p: string[] = [];
    let cur: FNode | undefined = n;
    while (cur && cur.depth > 0) {
      p.unshift(cur.name);
      cur = cur.parent;
    }
    return p;
  };
  const total = tree?.value || 1;
  const H = lay ? (lay.depth + 1) * ROW : 0;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.folded,.collapsed,.cpuprofile,.json,.perf,.out,text/plain,application/json" placeholder={t.placeholder} sample={COLLAPSED_STACKS} sampleLabel={t.sample} hint={t.dropHint} rows={8} />
      <ErrorText msg={parsed?.err} />
      {parsed?.p && tree && focus && lay && (
        <>
          <Stats>
            <Stat label={t.format} value={t[`fmt_${parsed.p.format}`]} />
            <Stat label={parsed.p.unit === "ms" ? t.totalTime : t.totalSamples} value={val(parsed.p.samples)} />
            <Stat label={t.functions} value={hot.length ? selfTable(tree).length.toLocaleString() : 0} />
            <Stat label={t.maxDepth} value={lay.depth} />
          </Stats>
          <Controls>
            <Segmented label={t.view} showLabel value={mode} onChange={(v) => (setMode(v), setFocusPath([]))} options={[{ value: "flame", label: t.flame }, { value: "icicle", label: t.icicle }, { value: "inverted", label: t.inverted }]} />
            <div className="w-60 max-w-full">
              <Input label={t.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} dir="ltr" />
            </div>
            <Check label={t.tiny} v={tiny} set={setTiny} />
            <DownloadButton data={toCollapsed(tree)} filename="stacks.folded" c={c} label={t.export} />
          </Controls>
          <div className="flex min-h-6 flex-wrap items-center gap-2 text-[12px] text-text-secondary">
            {focusPath.length > 0 && (
              <>
                <Button size="sm" variant="secondary" onClick={() => setFocusPath([])}>
                  {t.resetZoom}
                </Button>
                <span dir="ltr" className="min-w-0 truncate font-mono">
                  {focusPath.join(" > ")}
                </span>
              </>
            )}
            {re && <span>{fmt(t.matched, { p: matchPct.toFixed(2) })}</span>}
          </div>
          <Panel className="overflow-x-auto p-2">
            <div dir="ltr" className="relative min-w-[36rem]" style={{ height: H }} onMouseLeave={() => setHover(null)}>
              {lay.boxes.map((b, i) => {
                const top = mode === "flame" ? H - (b.d + 1) * ROW : b.d * ROW;
                const m = re ? (b.d === 0 ? null : re.test(b.n.name)) : null;
                return (
                  <button
                    key={i}
                    type="button"
                    title={`${b.n.name}\n${val(b.n.value)} (${((b.n.value / total) * 100).toFixed(2)}%)`}
                    onMouseEnter={() => setHover(b.n)}
                    onFocus={() => setHover(b.n)}
                    onClick={() => setFocusPath(b.d === 0 ? focusPath.slice(0, -1) : pathOf(b.n))}
                    className="absolute overflow-hidden whitespace-nowrap border-e border-b border-white/60 px-1 text-start font-mono text-[11px] leading-[19px] text-black hover:brightness-95"
                    style={{ left: `${b.x * 100}%`, width: `${b.w * 100}%`, top, height: ROW, background: b.d === 0 ? "hsl(0 0% 85%)" : colour(b.n.name, m) }}
                  >
                    {b.w * 100 > 1.5 ? (b.d === 0 ? (focusPath.length ? focusPath[focusPath.length - 1] : t.all) : b.n.name) : ""}
                  </button>
                );
              })}
            </div>
          </Panel>
          <div className="min-h-10 rounded-lg bg-surface-section px-3 py-2 text-[12px]" aria-live="polite">
            {hover ? (
              <span dir="ltr" className="font-mono text-text-primary">
                {hover.depth === 0 ? t.all : hover.name} <span className="text-text-secondary">{fmt(t.hoverInfo, { total: val(hover.value), pct: ((hover.value / total) * 100).toFixed(2), self: val(hover.self) })}</span>
              </span>
            ) : (
              <span className="text-text-tertiary">{t.hoverHint}</span>
            )}
          </div>
          <Panel className="overflow-x-auto p-0">
            <h3 className="px-3 pt-3 text-sm font-semibold text-text-primary">{t.hottest}</h3>
            <table className="mt-2 w-full min-w-[32rem] text-[12px]">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-1.5 text-start font-medium">{t.fn}</th>
                  <th className="px-3 py-1.5 text-end font-medium">{fmt(t.selfCol, { u: unit })}</th>
                  <th className="px-3 py-1.5 text-end font-medium">{fmt(t.totalCol, { u: unit })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {hot.map((h) => (
                  <tr key={h.name} className="cursor-pointer hover:bg-surface-section" onClick={() => setQ(h.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))}>
                    <td dir="ltr" className="max-w-[28rem] truncate px-3 py-1 font-mono text-text-primary">
                      {h.name}
                    </td>
                    <td className="px-3 py-1 text-end tabular-nums">
                      {val(h.self)} <span className="text-text-tertiary">({((h.self / total) * 100).toFixed(1)}%)</span>
                    </td>
                    <td className="px-3 py-1 text-end tabular-nums">
                      {val(h.total)} <span className="text-text-tertiary">({((h.total / total) * 100).toFixed(1)}%)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}
