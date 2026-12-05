"use client";
import type { ToolProps } from "./kit";
import { SolidTool } from "./_math-2/SolidTool";

export default function VolumeCalculator({ t, c }: ToolProps) {
  return <SolidTool t={t} c={c} mode="volume" />;
}
