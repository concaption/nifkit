"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function InstagramPostImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["ig-square", "ig-portrait", "ig-tall", "ig-landscape"]} starter={{ size: 8 }} prefix="instagram-post" />;
}
