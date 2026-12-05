"use client";
import StyleList from "./_social/StyleList";
import type { ToolProps } from "./kit";

export default function StrikethroughText({ t, c }: ToolProps) {
  return <StyleList t={t} c={c} styles={["strike", "slash", "crossAbove", "underline", "doubleUnderline", "overline", "wavy"]} />;
}
