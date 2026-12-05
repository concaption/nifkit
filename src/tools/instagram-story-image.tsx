"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function InstagramStoryImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["ig-story"]} starter={{ size: 5.5 }} prefix="instagram-story" />;
}
