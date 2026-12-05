"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function SpeedConverter({ t, c }: ToolProps) {
  return <Converter groups={["speed"]} t={t} c={c} initial="1" />;
}
