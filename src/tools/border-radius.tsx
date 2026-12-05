"use client";
import { useState } from "react";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { CodeTabs } from "./_design/w2";
import { Presets, Sl, tw } from "./_design/a-ui";

type Corners = [number, number, number, number]; // TL TR BR BL
type St = { h: Corners; v: Corners };

const PRESETS: Record<string, { unit: "px" | "%"; s: St }> = {
  rounded: { unit: "px", s: { h: [16, 16, 16, 16], v: [16, 16, 16, 16] } },
  pill: { unit: "px", s: { h: [999, 999, 999, 999], v: [999, 999, 999, 999] } },
  circle: { unit: "%", s: { h: [50, 50, 50, 50], v: [50, 50, 50, 50] } },
  leaf: { unit: "%", s: { h: [0, 70, 0, 70], v: [0, 70, 0, 70] } },
  tab: { unit: "px", s: { h: [16, 16, 0, 0], v: [16, 16, 0, 0] } },
  speech: { unit: "px", s: { h: [24, 24, 24, 4], v: [24, 24, 24, 4] } },
  egg: { unit: "%", s: { h: [50, 50, 50, 50], v: [60, 60, 40, 40] } },
  blob: { unit: "%", s: { h: [30, 70, 70, 30], v: [30, 30, 70, 70] } },
};

const join = (a: Corners) => (a.every((x) => x === a[0]) ? `${a[0]}` : a[0] === a[2] && a[1] === a[3] ? `${a[0]} ${a[1]}` : a.join(" "));

export function radiusValue(s: St, unit: string) {
  const f = (a: Corners) => {
    const j = join(a).split(" ");
    return j.map((x) => (x === "0" ? "0" : x + unit)).join(" ");
  };
  const h = f(s.h), v = f(s.v);
  return h === v ? h : `${h} / ${v}`;
}

export default function BorderRadius({ t, c }: ToolProps) {
  const [unit, setUnit] = useState<"px" | "%">("px");
  const [s, setS] = useState<St>(PRESETS.rounded.s);
  const [link, setLink] = useState(false);
  const [elliptic, setElliptic] = useState(false);
  const [w, setW] = useState(260);
  const [h, setH] = useState(180);
  const [fill, setFill] = useState("#6366f1");
  const max = unit === "%" ? 100 : 200;
  const names = [t.topLeft, t.topRight, t.bottomRight, t.bottomLeft];
  const set = (axis: "h" | "v" | "both", i: number, n: number) => {
    const apply = (a: Corners): Corners => (link ? [n, n, n, n] : (a.map((x, j) => (j === i ? n : x)) as Corners));
    setS({ h: axis !== "v" ? apply(s.h) : s.h, v: axis !== "h" ? apply(s.v) : s.v });
  };
  const value = radiusValue(elliptic ? s : { h: s.h, v: s.h }, unit);
  const css = `border-radius: ${value};`;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.unit} value={unit} onChange={setUnit} options={[{ value: "px", label: "px" }, { value: "%", label: "%" }]} />
        <Check label={t.linked} v={link} set={setLink} />
        <Check label={t.elliptic} v={elliptic} set={setElliptic} />
        <Presets
          label={t.presets}
          items={Object.keys(PRESETS).map((k) => ({ name: t[k] ?? k, v: k }))}
          onPick={(k) => {
            const p = PRESETS[k];
            setUnit(p.unit);
            setS(p.s);
            setElliptic(p.s.h.join() !== p.s.v.join());
          }}
        />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex min-h-80 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-6">
          <div style={{ width: w, height: h, maxWidth: "100%", background: fill, borderRadius: value }} />
        </div>
        <div className="panel space-y-4">
          {names.map((n, i) =>
            elliptic ? (
              <div key={i} className="grid grid-cols-2 gap-3">
                <Sl label={`${n} ${t.horizontal}`} v={Math.min(s.h[i], max)} set={(x) => set("h", i, x)} min={0} max={max} unit={unit} />
                <Sl label={`${n} ${t.vertical}`} v={Math.min(s.v[i], max)} set={(x) => set("v", i, x)} min={0} max={max} unit={unit} />
              </div>
            ) : (
              <Sl key={i} label={n} v={Math.min(s.h[i], max)} set={(x) => set("both", i, x)} min={0} max={max} unit={unit} />
            ),
          )}
        </div>
      </div>
      <Controls>
        <Sl label={t.width} v={w} set={setW} min={40} max={600} unit="px" className="min-w-48 flex-1" />
        <Sl label={t.height} v={h} set={setH} min={40} max={400} unit="px" className="min-w-48 flex-1" />
        <ColorField label={t.color} value={fill} onChange={setFill} className="w-56" />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeTabs c={c} tabs={[{ id: "css", label: "CSS", code: css }, { id: "tw", label: "Tailwind", code: tw("rounded", value) }]} />
      </div>
    </div>
  );
}
