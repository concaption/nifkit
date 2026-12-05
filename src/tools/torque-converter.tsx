"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { TORQUE } from "./_converters-2/units";

export default function TorqueConverter({ t, c }: ToolProps) {
  return <UnitConverter units={TORQUE} t={t} c={c} from="Nm" to="lbfft" />;
}
