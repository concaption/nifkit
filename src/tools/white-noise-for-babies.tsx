"use client";
import { Info } from "@/components/icons";
import { type ToolProps } from "./kit";
import UseCase from "./_focus/UseCase";

export default function WhiteNoiseForBabies({ t }: ToolProps) {
  return (
    <UseCase t={t} start={{ white: 30 }} sounds={["white", "pink", "brown", "heart", "purr", "rain", "ocean", "fan"]} defaultSleep={30} title={t.s_white}>
      <div className="panel flex gap-3">
        <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-primary" />
        <div className="space-y-1">
          <h2 className="text-[14px] font-semibold text-text-primary">{t.safeTitle}</h2>
          <p className="text-[13.5px] leading-6 text-text-secondary">{t.safe}</p>
        </div>
      </div>
    </UseCase>
  );
}
