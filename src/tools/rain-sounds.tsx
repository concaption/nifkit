"use client";
import { type ToolProps } from "./kit";
import UseCase from "./_focus/UseCase";

export default function RainSounds({ t }: ToolProps) {
  return <UseCase t={t} start={{ rain: 55, brown: 12 }} sounds={["rain", "heavyRain", "thunder", "wind", "fire", "brown"]} title={t.s_rain} />;
}
