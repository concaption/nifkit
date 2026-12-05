"use client";
import type { ToolProps } from "./kit";
import Convert from "./_image-4/Convert";

export default function IcoToGif(p: ToolProps) {
  return <Convert {...p} from="ico" to="gif" />;
}
