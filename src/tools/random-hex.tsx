"use client";
import { useCallback, useEffect, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, MoreOptions, Segmented, fmt, type ToolProps } from "./kit";
import { randomBytes, toHex } from "./_security/random";
import { Chips, Readout, ValueList } from "./_security/ui";

const SEPS: Record<string, string> = { none: "", space: " ", colon: ":", hyphen: "-" };
const PRESETS = [8, 16, 32, 40, 64, 128];

export default function RandomHex({ t, c }: ToolProps) {
  const [unit, setUnit] = useState<"chars" | "bytes">("chars");
  const [size, setSize] = useState<number | null>(32);
  const [count, setCount] = useState<number | null>(1);
  const [upper, setUpper] = useState(false);
  const [prefix, setPrefix] = useState(false);
  const [group, setGroup] = useState("0");
  const [sep, setSep] = useState("space");
  const [list, setList] = useState<string[]>([]);

  const chars = Math.min(4096, Math.max(1, (size ?? 1) * (unit === "bytes" ? 2 : 1)));
  const gen = useCallback(() => {
    const n = Math.min(500, Math.max(1, count ?? 1));
    const g = +group;
    setList(
      Array.from({ length: n }, () => {
        let h = toHex(randomBytes(Math.ceil(chars / 2))).slice(0, chars);
        if (upper) h = h.toUpperCase();
        if (g) h = (h.match(new RegExp(`.{1,${g}}`, "g")) ?? []).join(SEPS[sep]);
        return prefix ? "0x" + h : h;
      }),
    );
  }, [chars, count, upper, prefix, group, sep]);
  useEffect(gen, [gen]);

  const preset = unit === "chars" && PRESETS.includes(size ?? 0) ? String(size) : "";
  return (
    <div className="space-y-4">
      <Readout value={list[0] ?? ""} c={c} regenerate={gen} regenerateLabel={t.regenerate}>
        <p className="text-xs text-text-secondary" dir="ltr">
          {chars} {t.chars} · {chars / 2} {t.bytes} · {chars * 4} {t.bits}
        </p>
      </Readout>
      <Controls>
        <Chips label={t.length} value={preset} onChange={(v) => (setUnit("chars"), setSize(+v))} className="w-full" options={PRESETS.map((p) => ({ value: String(p), label: String(p) }))} />
        <Check label={t.uppercase} v={upper} set={setUpper} />
        <Check label={t.prefix} v={prefix} set={setPrefix} />
        <MoreOptions c={c} className="w-full">
          <div>
            <span className="label">{t.unit}</span>
            <Segmented label={t.unit} value={unit} onChange={setUnit} options={[{ value: "chars", label: t.chars }, { value: "bytes", label: t.bytes }]} />
          </div>
          <div className="w-36">
            <NumberField label={unit === "chars" ? t.length : t.bytes} value={size} onChange={setSize} min={1} max={unit === "chars" ? 4096 : 2048} />
          </div>
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={500} />
          </div>
          <Chips
            label={t.group}
            value={group}
            onChange={setGroup}
            options={[
              { value: "0", label: t.noGroup },
              { value: "2", label: fmt(t.every, { n: 2 }) },
              { value: "4", label: fmt(t.every, { n: 4 }) },
              { value: "8", label: fmt(t.every, { n: 8 }) },
            ]}
          />
          {group !== "0" && (
            <Chips
              label={t.separator}
              value={sep}
              onChange={setSep}
              options={[
                { value: "space", label: t.sepSpace },
                { value: "colon", label: ":", title: t.sepColon },
                { value: "hyphen", label: "-", title: t.sepHyphen },
              ]}
            />
          )}
        </MoreOptions>
      </Controls>
      {list.length > 1 && <ValueList values={list} c={c} label={t.results} filename="random-hex.txt" />}
    </div>
  );
}
