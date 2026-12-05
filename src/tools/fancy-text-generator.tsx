"use client";
import StyleList from "./_social/StyleList";
import { ALL_STYLES } from "./_social/unicode";
import type { ToolProps } from "./kit";

export default function FancyTextGenerator({ t, c }: ToolProps) {
  return <StyleList t={t} c={c} styles={ALL_STYLES} combo search plain />;
}
