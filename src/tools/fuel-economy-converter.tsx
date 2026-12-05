"use client";
import type { ToolProps } from "./kit";
import { UnitConverter } from "./_converters-2/UnitConverter";
import { FUEL } from "./_converters-2/units";
import { show } from "./_converters-2/num";

export default function FuelEconomyConverter({ t, c }: ToolProps) {
  return (
    <UnitConverter
      units={FUEL}
      t={t}
      c={c}
      from="mpgUS"
      to="l100km"
      initial="30"
      validate={(n) => (n <= 0 ? t.positive : null)}
      note={<p className="text-sm text-text-tertiary">{t.note}</p>}
      extra={(base) =>
        Number.isFinite(base) && base > 0 ? (
          <div className="panel grid gap-3 sm:grid-cols-2">
            <div>
              <div className="text-xs text-text-secondary">{t.per100km}</div>
              <div className="font-mono text-[15px] tabular-nums text-text-primary" dir="ltr">
                {show(100 / base, 2)} L · {show(100 / base / 3.785411784, 2)} gal (US)
              </div>
            </div>
            <div>
              <div className="text-xs text-text-secondary">{t.per100mi}</div>
              <div className="font-mono text-[15px] tabular-nums text-text-primary" dir="ltr">
                {show(160.9344 / base, 2)} L · {show(160.9344 / base / 3.785411784, 2)} gal (US)
              </div>
            </div>
          </div>
        ) : null
      }
    />
  );
}
