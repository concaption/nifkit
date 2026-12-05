"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function HalftoneGenerator({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["halftone"]} suffix="-halftone" />;
}
