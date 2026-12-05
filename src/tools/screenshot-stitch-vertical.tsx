"use client";
import type { ToolProps } from "./kit";
import Stitch from "./_image-2/Stitch";

export default function StitchVertical(p: ToolProps) {
  return <Stitch {...p} vertical={true} />;
}
