"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function SharpenImage({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["sharpen"]} suffix="-sharpen" />;
}
