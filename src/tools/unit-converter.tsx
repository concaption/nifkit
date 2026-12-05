"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

const ALL = ["length", "weight", "temperature", "area", "volume", "speed", "data", "time"];

export default function UnitConverter({ t, c }: ToolProps) {
  return <Converter groups={ALL} t={t} c={c} />;
}
