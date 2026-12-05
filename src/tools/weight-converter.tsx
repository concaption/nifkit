"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function WeightConverter({ t, c }: ToolProps) {
  return <Converter groups={["weight"]} t={t} c={c} initial="1" />;
}
