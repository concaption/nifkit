"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { ENERGY } from "./_converters-2/units";

export default function EnergyConverter({ t, c }: ToolProps) {
  return <UnitConverter units={ENERGY} t={t} c={c} from="kWh" to="J" />;
}
