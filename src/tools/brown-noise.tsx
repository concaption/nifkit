"use client";
import { type ToolProps } from "./kit";
import UseCase from "./_focus/UseCase";

export default function BrownNoise({ t }: ToolProps) {
  return (
    <UseCase t={t} start={{ brown: 60 }} sounds={["brown", "pink", "white", "fan", "rain", "heavyRain", "ocean", "stream"]} title={t.s_brown}>
      <div className="panel space-y-1.5">
        <h2 className="text-[14px] font-semibold text-text-primary">{t.aboutTitle}</h2>
        <p className="text-[13.5px] leading-6 text-text-secondary">{t.about}</p>
      </div>
    </UseCase>
  );
}
