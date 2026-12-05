"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";

export default function PixelArtMaker({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={["pixelate"]} suffix="-pixel-art" />;
}
