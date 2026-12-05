"use client";
import type { ToolProps } from "./kit";
import Convert from "./_image-4/Convert";

export default function TiffToPng(p: ToolProps) {
  return <Convert {...p} from="tiff" to="png" choices={["png", "jpg"]} />;
}
