"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function GrayscaleImage({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["grayscale"]} suffix="-grayscale" />;
}
