"use client";
import BarcodeTool from "./_utilities-2/BarcodeTool";
import type { ToolProps } from "./kit";

export default function EanBarcode(p: ToolProps) {
  return <BarcodeTool {...p} kinds={["ean13", "ean8"]} initial="590123412345" />;
}
