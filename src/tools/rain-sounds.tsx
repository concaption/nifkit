"use client";
import { type ToolProps } from "./kit";
import UseCase from "./_focus/UseCase";

export default function RainSounds({ t }: ToolProps) {
  return <UseCase t={t} start={{ heavyRain: 55, rain: 20 }} sounds={["heavyRain", "rain", "thunder", "wind", "stream", "fire", "cafe", "brown"]} title={t.s_rain} />;
}
