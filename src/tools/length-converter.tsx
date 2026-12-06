"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function LengthConverter({ t, c }: ToolProps) {
  return <Converter groups={["length"]} t={t} c={c} initial="10" from="cm" to="in" />;
}
