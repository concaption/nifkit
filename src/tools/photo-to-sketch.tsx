"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function PhotoToSketch({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["sketch"]} suffix="-sketch" />;
}
