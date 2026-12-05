"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function VignetteEffect({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["vignette"]} suffix="-vignette" />;
}
