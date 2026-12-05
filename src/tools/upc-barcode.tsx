"use client";
import BarcodeTool from "./_utilities-2/BarcodeTool";
import type { ToolProps } from "./kit";

export default function UpcBarcode(p: ToolProps) {
  return <BarcodeTool {...p} kinds={["upca"]} initial="03600029145" />;
}
