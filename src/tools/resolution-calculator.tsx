"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum } from "./_utilities/num";
import { gcd } from "./_utilities/int";
import { Num } from "./_utilities/ui";

const PRESETS: [string, number, number][] = [
  ["HD 720p", 1280, 720],
  ["Full HD 1080p", 1920, 1080],
  ["QHD 1440p", 2560, 1440],
  ["4K UHD", 3840, 2160],
  ["DCI 4K", 4096, 2160],
  ["5K", 5120, 2880],
  ["8K UHD", 7680, 4320],
  ["UltraWide 1440p", 3440, 1440],
  ["WUXGA", 1920, 1200],
  ["iPhone 15 / 16", 1179, 2556],
  ["Instagram portrait", 1080, 1350],
  ["Story / Reel", 1080, 1920],
  ["A4 @ 300 dpi", 2480, 3508],
];
const COMMON: [number, number][] = [
  [1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [1.85, 1], [2, 1], [21, 9], [2.39, 1], [32, 9],
];

export default function ResolutionCalculator({ t }: ToolProps) {
  const [w, setW] = useState("1920");
  const [h, setH] = useState("1080");
  const [diag, setDiag] = useState("27");
  const [dpi, setDpi] = useState("300");
  const [newW, setNewW] = useState("1280");
  const W = Math.round(parseNum(w)),
    H = Math.round(parseNum(h)),
    D = parseNum(diag),
    DPI = parseNum(dpi),
    NW = parseNum(newW);
  const ok = W > 0 && H > 0 && W <= 1e6 && H <= 1e6;
  const g = ok ? Number(gcd(BigInt(W), BigInt(H))) : 1;
  const ratio = W / H;
  const [lw, sh] = W >= H ? [ratio, 1] : [1, 1 / ratio];
  const nearest = ok ? COMMON.reduce((best, cur) => (Math.abs(cur[0] / cur[1] - Math.max(lw, sh) / Math.min(lw, sh)) < Math.abs(best[0] / best[1] - Math.max(lw, sh) / Math.min(lw, sh)) ? cur : best)) : COMMON[0];
  const nearLabel = W >= H ? `${nearest[0]}:${nearest[1]}` : `${nearest[1]}:${nearest[0]}`;
  const ppi = D > 0 ? Math.hypot(W, H) / D : NaN;
  const presetVal = PRESETS.findIndex(([, a, b]) => a === W && b === H);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select className="py-2.5 text-sm"
          label={t.preset}
          value={presetVal >= 0 ? String(presetVal) : ""}
          placeholder={t.custom}
          onChange={(v) => {
            const p = PRESETS[+v];
            setW(String(p[1]));
            setH(String(p[2]));
          }}
          options={PRESETS.map(([n, a, b], i) => ({ value: String(i), label: `${n} (${a} × ${b})` }))}
        />
        <Num label={t.width} value={w} onChange={setW} suffix="px" />
        <Num label={t.height} value={h} onChange={setH} suffix="px" />
        <Num label={t.diagonal} value={diag} onChange={setDiag} suffix="in" hint={t.diagonalHint} />
      </Controls>
      {ok ? (
        <>
          <Stats>
            <Stat label={t.megapixels} value={`${nf((W * H) / 1e6, 2)} MP`} hint={fmt(t.pixels, { n: (W * H).toLocaleString() })} />
            <Stat label={t.aspect} value={<span dir="ltr">{`${W / g}:${H / g}`}</span>} hint={fmt(t.closest, { r: nearLabel })} />
            <Stat label={t.decimalRatio} value={<span dir="ltr">{`${nf(ratio, 4)}:1`}</span>} />
            <Stat label={t.orientation} value={W > H ? t.landscape : W < H ? t.portrait : t.square} />
            {Number.isFinite(ppi) && <Stat label={t.ppi} value={nf(ppi, 1)} hint={fmt(t.dotPitch, { mm: nf(25.4 / ppi, 4) })} />}
            {Number.isFinite(ppi) && <Stat label={t.screenSize} value={<span dir="ltr">{`${nf(W / ppi, 2)} × ${nf(H / ppi, 2)} in`}</span>} hint={`${nf((W / ppi) * 2.54, 1)} × ${nf((H / ppi) * 2.54, 1)} cm`} />}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <div className="text-sm font-medium text-text-primary">{t.printTitle}</div>
              <Num label={t.dpi} value={dpi} onChange={setDpi} suffix="dpi" className="max-w-48" />
              {DPI > 0 && (
                <div className="text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
                  {nf(W / DPI, 2)} × {nf(H / DPI, 2)} in
                  <span className="ms-2 text-sm font-normal text-text-secondary">
                    ({nf((W / DPI) * 2.54, 1)} × {nf((H / DPI) * 2.54, 1)} cm)
                  </span>
                </div>
              )}
            </Panel>
            <Panel className="space-y-3">
              <div className="text-sm font-medium text-text-primary">{t.resizeTitle}</div>
              <Num label={t.newWidth} value={newW} onChange={setNewW} suffix="px" className="max-w-48" />
              {NW > 0 && (
                <div className="text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
                  {nf(NW, 0)} × {nf(Math.round((NW * H) / W), 0)} px
                  <span className="ms-2 text-sm font-normal text-text-secondary">({nf((NW / W) * 100, 1)}%)</span>
                </div>
              )}
            </Panel>
          </div>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
