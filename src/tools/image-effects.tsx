"use client";
import type { ToolProps } from "./kit";
import EffectTool from "./_image/EffectTool";
import { EFFECT_IDS } from "./_image/effects";

export default function ImageEffects({ t, c }: ToolProps) {
  return <EffectTool t={t} c={c} effects={EFFECT_IDS} suffix="-effect" />;
}
