"use client";
import type { ToolProps } from "./kit";
import BaseCalc from "./_math-science/BaseCalc";

export default function BinaryCalculator({ t, c }: ToolProps) {
  return <BaseCalc t={t} c={c} base={2} a0="101101" b0="1011" op0="add" />;
}
