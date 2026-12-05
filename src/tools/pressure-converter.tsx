"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { PRESSURE } from "./_converters-2/units";

export default function PressureConverter({ t, c }: ToolProps) {
  return <UnitConverter units={PRESSURE} t={t} c={c} from="bar" to="psi" note={<p className="text-sm text-text-tertiary">{t.note}</p>} />;
}
