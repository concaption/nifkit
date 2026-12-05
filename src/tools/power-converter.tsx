"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { POWER } from "./_converters-2/units";

export default function PowerConverter({ t, c }: ToolProps) {
  return <UnitConverter units={POWER} t={t} c={c} from="kW" to="hp" />;
}
