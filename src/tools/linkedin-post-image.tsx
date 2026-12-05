"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function LinkedInPostImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["li-post", "li-square", "li-portrait", "li-article"]} starter={{ size: 11 }} prefix="linkedin-post" />;
}
