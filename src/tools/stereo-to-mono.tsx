"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import type { ToolProps } from "./kit";
import { AudioTool, Presets } from "./_media/ui";
import { toMono, type Pcm } from "./_media/audio";

type Op = "mono" | "stereo" | "swap" | "left" | "right" | "leftBoth" | "rightBoth" | "invert" | "balance" | "sides";

function convert(p: Pcm, op: Op, bal: number): Pcm {
  const L = p.ch[0];
  const R = p.ch[1] ?? p.ch[0];
  const r = p.rate;
  switch (op) {
    case "mono":
      return { ch: [toMono(p)], rate: r };
    case "stereo": {
      const m = toMono(p);
      return { ch: [m, new Float32Array(m)], rate: r };
    }
    case "swap":
      return { ch: [R, L], rate: r };
    case "left":
      return { ch: [L], rate: r };
    case "right":
      return { ch: [R], rate: r };
    case "leftBoth":
      return { ch: [L, new Float32Array(L)], rate: r };
    case "rightBoth":
      return { ch: [R, new Float32Array(R)], rate: r };
    case "invert":
      return { ch: [L, R.map((v) => -v)], rate: r };
    case "sides": {
      // Side signal (L - R): removes centred sound such as lead vocals in many mixes.
      const s = L.map((v, i) => (v - R[i]) / 2);
      return { ch: [s, new Float32Array(s)], rate: r };
    }
    case "balance": {
      const gl = bal > 0 ? 1 - bal / 100 : 1;
      const gr = bal < 0 ? 1 + bal / 100 : 1;
      return { ch: [L.map((v) => v * gl), R.map((v) => v * gr)], rate: r };
    }
  }
}

export default function StereoToMono({ t, c }: ToolProps) {
  const [op, setOp] = useState<Op>("mono");
  const [bal, setBal] = useState(0);
  const ops: Op[] = ["mono", "stereo", "swap", "left", "right", "leftBoth", "rightBoth", "balance", "invert", "sides"];
  return (
    <AudioTool
      t={t}
      c={c}
      live
      suffix={`-${op === "mono" ? "mono" : op === "stereo" ? "stereo" : op}`}
      deps={[op, bal]}
      process={(p) => convert(p, op, bal)}
      controls={
        <>
          <Presets
            label={t.operation}
            value={op}
            onChange={setOp}
            options={ops.map((o) => {
              // "Stereo to mono (mix both channels)" -> title + hint
              const m = /^(.*?)\s*[(（](.+)[)）]\s*$/.exec(t["op_" + o]);
              return { value: o, label: m ? m[1] : t["op_" + o], hint: m?.[2] };
            })}
          />
          {op === "balance" && (
            <div className="min-w-56 flex-1">
              <Slider label={t.balance} value={bal} onChange={setBal} min={-100} max={100} step={1} showValue formatValue={(v) => (v === 0 ? t.center : v < 0 ? `${t.leftShort} ${-v}%` : `${t.rightShort} ${v}%`)} thumbLabel={t.balance} />
            </div>
          )}
          <p className="w-full text-xs text-text-tertiary">{t["desc_" + op]}</p>
        </>
      }
    />
  );
}
