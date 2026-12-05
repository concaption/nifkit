"use client";
import type { ToolProps } from "./kit";
import RegionTool from "./_image/RegionTool";

export default function ImagePixelate({ t, c }: ToolProps) {
  return <RegionTool t={t} c={c} modes={["pixelate", "blur"]} suffix="-pixelated" />;
}
