"use client";
import type { ToolProps } from "./kit";
import BaseCalc from "./_math-science/BaseCalc";

export default function HexCalculator({ t, c }: ToolProps) {
  return <BaseCalc t={t} c={c} base={16} a0="1A3F" b0="2B" op0="add" />;
}
