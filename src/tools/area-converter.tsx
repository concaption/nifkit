"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function AreaConverter({ t, c }: ToolProps) {
  return <Converter groups={["area"]} t={t} c={c} initial="1" />;
}
