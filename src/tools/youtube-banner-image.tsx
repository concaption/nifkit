"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function YouTubeBannerImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["yt-banner"]} starter={{ size: 7, maxWidth: 55 }} prefix="youtube-banner" />;
}
