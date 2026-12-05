"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Minus, Plus, RotateCcw } from "@/components/icons";
import { Panel, fmt, type ToolProps } from "./kit";
import { Chips, CodeOut, Sl } from "./_frontend/ui";

type C = { direction: string; wrap: string; justify: string; align: string; alignContent: string; rowGap: number; colGap: number; height: number };
type I = { grow: number; shrink: number; basis: string; order: number; alignSelf: string; w: string; h: string };

const DEF_C: C = { direction: "row", wrap: "nowrap", justify: "flex-start", align: "stretch", alignContent: "normal", rowGap: 12, colGap: 12, height: 260 };
const DEF_I: I = { grow: 0, shrink: 1, basis: "auto", order: 0, alignSelf: "auto", w: "", h: "" };
const items = (n: number, p: Partial<I> = {}) => Array.from({ length: n }, () => ({ ...DEF_I, ...p }));

const PRESETS: Record<string, { c: Partial<C>; i: I[] }> = {
  center: { c: { justify: "center", align: "center" }, i: items(1, { w: "120px", h: "120px" }) },
  navbar: { c: { justify: "space-between", align: "center", height: 90 }, i: [{ ...DEF_I, w: "100px" }, { ...DEF_I, grow: 1, h: "40px" }, { ...DEF_I, w: "80px" }] },
  cards: { c: { wrap: "wrap", alignContent: "flex-start" }, i: items(7, { grow: 1, basis: "140px", h: "70px" }) },
  sidebar: { c: { align: "stretch" }, i: [{ ...DEF_I, basis: "180px", shrink: 0 }, { ...DEF_I, grow: 1 }] },
  column: { c: { direction: "column", align: "stretch" }, i: [{ ...DEF_I, h: "50px" }, { ...DEF_I, grow: 1 }, { ...DEF_I, h: "40px" }] },
  equal: { c: {}, i: items(4, { grow: 1, basis: "0" }) },
};

const COLORS = ["#f97316", "#3b82f6", "#10b981", "#a855f7", "#ef4444", "#eab308", "#06b6d4", "#ec4899", "#64748b", "#84cc16", "#f43f5e", "#6366f1"];
const o = (vals: string[]) => vals.map((v) => ({ value: v, label: v }));

export default function FlexboxPlayground({ t, c }: ToolProps) {
  const [box, setBox] = useState<C>(DEF_C);
  const [list, setList] = useState<I[]>(items(4));
  const [sel, setSel] = useState<number | null>(0);
  const [preset, setPreset] = useState<string | undefined>();
  const up = (p: Partial<C>) => setBox({ ...box, ...p });
  const cur = sel !== null && sel < list.length ? list[sel] : null;
  const upI = (p: Partial<I>) => sel !== null && setList(list.map((it, i) => (i === sel ? { ...it, ...p } : it)));

  const cont: [string, string, string][] = [
    ["display", "flex", ""],
    ["flex-direction", box.direction, DEF_C.direction],
    ["flex-wrap", box.wrap, DEF_C.wrap],
    ["justify-content", box.justify, DEF_C.justify],
    ["align-items", box.align, DEF_C.align],
    ["align-content", box.alignContent, DEF_C.alignContent],
    ["gap", box.rowGap === box.colGap ? `${box.rowGap}px` : `${box.rowGap}px ${box.colGap}px`, "0px"],
  ];
  const containerCss = `.container {\n${cont.filter(([, v, d]) => v !== d).map(([p, v]) => `  ${p}: ${v};`).join("\n")}\n}`;
  const itemCss = list
    .map((it, i) => {
      const props: string[] = [];
      if (it.grow !== 0 || it.shrink !== 1 || it.basis !== "auto") props.push(`flex: ${it.grow} ${it.shrink} ${it.basis || "auto"};`);
      if (it.order) props.push(`order: ${it.order};`);
      if (it.alignSelf !== "auto") props.push(`align-self: ${it.alignSelf};`);
      if (it.w) props.push(`width: ${it.w};`);
      if (it.h) props.push(`height: ${it.h};`);
      return props.length ? `.item:nth-child(${i + 1}) {\n${props.map((p) => "  " + p).join("\n")}\n}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
  const html = `<div class="container">\n${list.map((_, i) => `  <div class="item">${i + 1}</div>`).join("\n")}\n</div>`;

  function load(p: string) {
    setPreset(p);
    setBox({ ...DEF_C, ...PRESETS[p].c });
    setList(PRESETS[p].i.map((x) => ({ ...x })));
    setSel(0);
  }

  return (
    <div className="space-y-4">
      <Panel className="flex flex-wrap items-end justify-between gap-3">
        <Chips label={t.presets} items={Object.keys(PRESETS).map((p) => ({ v: p, name: t[p] ?? p }))} onPick={load} active={preset} />
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => (setBox(DEF_C), setList(items(4)), setSel(0), setPreset(undefined))}>
          <RotateCcw size={14} aria-hidden="true" />
          {t.reset}
        </Button>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Panel className="space-y-3 lg:self-start">
          <p className="text-sm font-semibold text-text-primary">{t.container}</p>
          <Select label="flex-direction" value={box.direction} onChange={(v) => up({ direction: v })} options={o(["row", "row-reverse", "column", "column-reverse"])} />
          <Select label="flex-wrap" value={box.wrap} onChange={(v) => up({ wrap: v })} options={o(["nowrap", "wrap", "wrap-reverse"])} />
          <Select label="justify-content" value={box.justify} onChange={(v) => up({ justify: v })} options={o(["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"])} />
          <Select label="align-items" value={box.align} onChange={(v) => up({ align: v })} options={o(["stretch", "flex-start", "center", "flex-end", "baseline"])} />
          <Select label="align-content" value={box.alignContent} onChange={(v) => up({ alignContent: v })} options={o(["normal", "flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly", "stretch"])} />
          <Sl label={t.rowGap} v={box.rowGap} set={(rowGap) => up({ rowGap })} min={0} max={64} unit="px" />
          <Sl label={t.colGap} v={box.colGap} set={(colGap) => up({ colGap })} min={0} max={64} unit="px" />
          <Sl label={t.height} v={box.height} set={(height) => up({ height })} min={80} max={600} unit="px" />
        </Panel>
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary">{fmt(t.itemCount, { n: list.length })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" disabled={list.length <= 1} onClick={() => (setList(list.slice(0, -1)), setSel(sel !== null && sel >= list.length - 1 ? list.length - 2 : sel))}>
                <Minus size={14} aria-hidden="true" />
                {t.removeItem}
              </Button>
              <Button size="sm" variant="secondary" className="gap-1.5" disabled={list.length >= 12} onClick={() => setList([...list, { ...DEF_I }])}>
                <Plus size={14} aria-hidden="true" />
                {t.addItem}
              </Button>
            </div>
          </div>
          <div
            className="overflow-auto rounded-2xl border border-dashed border-border-hover bg-surface-section p-3"
            style={{ display: "flex", flexDirection: box.direction as never, flexWrap: box.wrap as never, justifyContent: box.justify, alignItems: box.align, alignContent: box.alignContent, rowGap: box.rowGap, columnGap: box.colGap, height: box.height }}
          >
            {list.map((it, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSel(i)}
                aria-pressed={sel === i}
                className={`flex min-h-10 min-w-10 items-center justify-center rounded-lg px-3 py-2 text-sm font-bold text-white focus-visible:outline-none ${sel === i ? "ring-4 ring-text-primary/40" : ""}`}
                style={{ background: COLORS[i % COLORS.length], flex: `${it.grow} ${it.shrink} ${it.basis || "auto"}`, order: it.order, alignSelf: it.alignSelf, width: it.w || undefined, height: it.h || undefined, fontSize: i % 3 === 1 ? 20 : 14 }}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {cur && sel !== null && (
            <Panel className="space-y-3">
              <p className="text-sm font-semibold text-text-primary">{fmt(t.itemN, { n: sel + 1 })}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <NumberField label="flex-grow" value={cur.grow} min={0} step={1} onChange={(v) => upI({ grow: v ?? 0 })} />
                <NumberField label="flex-shrink" value={cur.shrink} min={0} step={1} onChange={(v) => upI({ shrink: v ?? 0 })} />
                <label className="min-w-0">
                  <span className="label">flex-basis</span>
                  <input className="field font-mono" dir="ltr" value={cur.basis} onChange={(e) => upI({ basis: e.target.value })} />
                </label>
                <NumberField label="order" value={cur.order} step={1} onChange={(v) => upI({ order: v ?? 0 })} />
                <Select label="align-self" value={cur.alignSelf} onChange={(v) => upI({ alignSelf: v })} options={o(["auto", "stretch", "flex-start", "center", "flex-end", "baseline"])} />
                <label className="min-w-0">
                  <span className="label">width</span>
                  <input className="field font-mono" dir="ltr" value={cur.w} placeholder="auto" onChange={(e) => upI({ w: e.target.value })} />
                </label>
                <label className="min-w-0">
                  <span className="label">height</span>
                  <input className="field font-mono" dir="ltr" value={cur.h} placeholder="auto" onChange={(e) => upI({ h: e.target.value })} />
                </label>
              </div>
            </Panel>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeOut c={c} label="CSS" code={[containerCss, itemCss].filter(Boolean).join("\n\n")} filename="flex.css" />
        <CodeOut c={c} label="HTML" code={html} />
      </div>
    </div>
  );
}
