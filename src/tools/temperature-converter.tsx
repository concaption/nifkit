"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function TemperatureConverter({ t, c }: ToolProps) {
  return <Converter groups={["temperature"]} t={t} c={c} initial="20" />;
}
