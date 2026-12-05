"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { FREQUENCY } from "./_converters-2/units";

export default function FrequencyConverter({ t, c }: ToolProps) {
  return (
    <UnitConverter
      units={FREQUENCY}
      t={t}
      c={c}
      from="Hz"
      to="rpm"
      initial="50"
      validate={(n, u) => (n <= 0 && !u.f ? t.positivePeriod : n < 0 ? t.negative : null)}
      note={<p className="text-sm text-text-tertiary">{t.note}</p>}
    />
  );
}
