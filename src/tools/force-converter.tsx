"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { FORCE } from "./_converters-2/units";

export default function ForceConverter({ t, c }: ToolProps) {
  return <UnitConverter units={FORCE} t={t} c={c} from="N" to="lbf" />;
}
