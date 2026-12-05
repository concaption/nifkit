"use client";
import type { ToolProps } from "./kit";
import RegionTool from "./_image/RegionTool";

export default function ImageRedact({ t, c }: ToolProps) {
  return <RegionTool t={t} c={c} modes={["box", "pixelate", "blur"]} suffix="-redacted" />;
}
