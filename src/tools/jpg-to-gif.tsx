"use client";
import type { ToolProps } from "./kit";
import Convert from "./_image-4/Convert";

export default function JpgToGif(p: ToolProps) {
  return <Convert {...p} from="jpg" to="gif" />;
}
