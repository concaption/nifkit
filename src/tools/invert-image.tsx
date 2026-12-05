"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function InvertImage({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["invert"]} suffix="-invert" />;
}
