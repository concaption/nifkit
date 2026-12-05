"use client";
import StyleList from "./_social/StyleList";
import type { ToolProps } from "./kit";

export default function BoldTextGenerator({ t, c }: ToolProps) {
  return <StyleList t={t} c={c} styles={["bold", "sansBold", "boldItalic", "sansBoldItalic", "boldScript", "boldFraktur", "doubleStruck"]} />;
}
