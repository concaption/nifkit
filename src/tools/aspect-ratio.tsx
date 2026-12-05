"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { ArrowLeftRight } from "@/components/icons";
import { MoreOptions, Segmented, type ToolProps } from "./kit";
import { IconButton } from "@/components/ui/IconButton";
import { Chips } from "./_design/w2";
import { CodeOut } from "./_design/ui";
import { DataTable, num } from "./_design/c-ui";

const COMMON: [number, number, string][] = [
  [1, 1, "square"],
  [4, 3, "classic"],
  [3, 2, "photo"],
  [16, 9, "hd"],
  [16, 10, "laptop"],
  [21, 9, "ultrawide"],
  [9, 16, "story"],
  [4, 5, "portrait"],
  [2, 3, "print"],
  [1.91, 1, "og"],
  [3, 1, "banner"],
  [2.39, 1, "cinema"],
];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
function reduce(w: number, h: number): [number, number] {
  if (!w || !h) return [0, 0];
  // Scale decimals to integers first.
  const m = 10 ** Math.min(4, Math.max(String(w).split(".")[1]?.length ?? 0, String(h).split(".")[1]?.length ?? 0));
  const W = Math.round(w * m),
    H = Math.round(h * m),
    g = gcd(W, H);
  return [W / g, H / g];
}

export default function AspectRatio({ t, c }: ToolProps) {
  const [rw, setRw] = useState<number | null>(16);
  const [rh, setRh] = useState<number | null>(9);
  const [w, setW] = useState<number | null>(1920);
  const [h, setH] = useState<number | null>(1080);
  const [lock, setLock] = useState<"w" | "h">("w");
  const [round, setRound] = useState(true);
  const ratio = rw && rh ? rw / rh : 0;
  const r = (n: number) => (round ? Math.round(n) : +n.toFixed(3));
  const changeRatio = (a: number | null, b: number | null) => {
    setRw(a);
    setRh(b);
    if (a && b) {
      if (lock === "w" && w) setH(r((w * b) / a));
      if (lock === "h" && h) setW(r((h * a) / b));
    }
  };
  const [sw, sh] = reduce(w ?? 0, h ?? 0);
  const css = `.box {\n  aspect-ratio: ${rw ?? 1} / ${rh ?? 1};\n  width: ${w ?? 0}px;\n}\n\n/* Fallback for very old browsers */\n.box-legacy {\n  position: relative;\n  padding-top: ${num(ratio ? 100 / ratio : 0, 4)}%;\n}`;

  const thumb = (a: number, b: number) => {
    const k = 14 / Math.max(a, b);
    return <span aria-hidden="true" className="inline-block rounded-[3px] border-[1.5px] border-current" style={{ width: Math.max(5, a * k), height: Math.max(5, b * k) }} />;
  };
  const preset = COMMON.find(([a, b]) => rw === a && rh === b);

  return (
    <div className="space-y-4">
      <div className="panel grid gap-5 lg:grid-cols-[1fr_minmax(0,420px)]">
        <div className="min-w-0 space-y-4">
          <Chips
            label={t.presets}
            size="sm"
            value={preset ? preset[2] : ""}
            onChange={(k) => {
              const p = COMMON.find((x) => x[2] === k);
              if (p) changeRatio(p[0], p[1]);
            }}
            options={COMMON.map(([a, b, k]) => ({ value: k, title: t[k], label: <>{thumb(a, b)}<span dir="ltr">{a}:{b}</span></> }))}
          />
          <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
            <NumberField label={t.ratioW} value={rw} allowEmpty onChange={(v) => changeRatio(v, rh)} min={0.01} step={1} className="w-28" />
            <span className="pb-2.5 text-lg text-text-tertiary">:</span>
            <NumberField label={t.ratioH} value={rh} allowEmpty onChange={(v) => changeRatio(rw, v)} min={0.01} step={1} className="w-28" />
            <IconButton label={t.flip} variant="secondary" onClick={() => (changeRatio(rh, rw), setW(h), setH(w))}>
              <ArrowLeftRight size={16} aria-hidden="true" />
            </IconButton>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <NumberField label={t.width} value={w} allowEmpty onChange={(v) => (setW(v), setLock("w"), v !== null && ratio && setH(r(v / ratio)))} min={0} suffix="px" className="w-36" />
            <span className="pb-2.5 text-text-tertiary">×</span>
            <NumberField label={t.height} value={h} allowEmpty onChange={(v) => (setH(v), setLock("h"), v !== null && ratio && setW(r(v * ratio)))} min={0} suffix="px" className="w-36" />
          </div>
          <p className="text-xs text-text-tertiary">{t.lockHint}</p>
          <MoreOptions c={c}>
            <Segmented
              label={t.rounding}
              value={round ? "int" : "dec"}
              onChange={(v) => setRound(v === "int")}
              options={[
                { value: "int", label: t.wholePixels },
                { value: "dec", label: t.decimals },
              ]}
            />
            <Button variant="secondary" onClick={() => w && h && (setRw(sw), setRh(sh))} disabled={!w || !h}>
              {t.useSize}
            </Button>
          </MoreOptions>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid min-h-56 flex-1 place-items-center rounded-xl bg-surface-section p-4">
            <div className="flex max-h-60 w-full items-center justify-center" style={{ aspectRatio: ratio ? `${rw} / ${rh}` : undefined, maxWidth: ratio ? `min(100%, ${240 * ratio}px)` : "100%" }}>
              <div className="flex h-full w-full items-center justify-center rounded-xl border-2 border-dashed border-brand-primary bg-brand-primary-light/60 font-mono text-sm text-text-primary" dir="ltr" aria-live="polite">
                {w ?? 0} × {h ?? 0}
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
            {[
              [t.sizeRatio, `${sw}:${sh}`],
              [t.decimal, w && h ? num(w / h, 4) : "-"],
              [t.pixels, w && h ? `${num((w * h) / 1e6, 2)} MP` : "-"],
              [t.padding, `${num(ratio ? 100 / ratio : 0, 3)}%`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-border py-1">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="font-mono font-medium text-text-primary" dir="ltr">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <CodeOut code={css} c={c} filename="aspect-ratio.css" />
        <DataTable head={[t.width, t.height]} rows={[320, 640, 720, 1080, 1280, 1920, 2560, 3840].map((x) => [`${x}px`, ratio ? `${r(x / ratio)}px` : "-"])} />
      </div>
    </div>
  );
}
