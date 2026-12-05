"use client";
import type { ToolProps } from "./kit";
import Convert from "./_image-4/Convert";

export default function PngToBmp(p: ToolProps) {
  return <Convert {...p} from="png" to="bmp" />;
}
