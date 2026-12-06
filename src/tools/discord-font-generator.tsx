"use client";
import PlatformFonts from "./_tk-social/PlatformFonts";
import type { ToolProps } from "./kit";

export default function DiscordFontGenerator(p: ToolProps) {
  return <PlatformFonts {...p} platform="discord" />;
}
