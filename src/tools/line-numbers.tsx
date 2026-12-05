"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Field, MoreOptions, Segmented, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { splitLines } from "./_text/text";

export default function LineNumbers({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [start, setStart] = useState<number | null>(1);
  const [step, setStep] = useState<number | null>(1);
  const [sep, setSep] = useState(". ");
  const [pad, setPad] = useState("none");
  const [skipBlank, setSkipBlank] = useState(false);
  const [prefix, setPrefix] = useState("");
  return (
    <Transform
      c={c}
      t={t}
      example={"Preheat the oven\nMix the dry ingredients\nAdd the eggs\n\nBake for 25 minutes"}
      outName="numbered.txt"
      controls={
        <>
          <Field label={t.mode}>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "add", label: t.add },
                { value: "remove", label: c.remove },
              ]}
            />
          </Field>
          {mode === "add" && (
            <>
              <Field label={t.separator}>
                <Segmented
                  label={t.separator}
                  value={sep}
                  onChange={setSep}
                  options={[
                    { value: ". ", label: "1." },
                    { value: ") ", label: "1)" },
                    { value: ": ", label: "1:" },
                    { value: " - ", label: "1 -" },
                    { value: " | ", label: "1 |" },
                    { value: "\t", label: t.tab },
                    { value: " ", label: t.space },
                  ]}
                />
              </Field>
              <MoreOptions c={c} className="basis-full">
                <div className="w-28">
                  <NumberField label={t.start} value={start} onChange={setStart} step={1} />
                </div>
                <div className="w-28">
                  <NumberField label={t.step} value={step} onChange={setStep} step={1} min={1} />
                </div>
                <div className="w-28">
                  <Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} className="font-mono" dir="ltr" />
                </div>
                <Select
                  label={t.padding}
                  value={pad}
                  onChange={setPad}
                  containerClassName="w-40"
                  options={[
                    { value: "none", label: t.none },
                    { value: "zeros", label: t.zeros },
                    { value: "spaces", label: t.spaces },
                  ]}
                />
                <Check label={t.skipBlank} v={skipBlank} set={setSkipBlank} />
              </MoreOptions>
            </>
          )}
        </>
      }
      transform={(s) => {
        const lines = splitLines(s);
        if (mode === "remove") return lines.map((l) => l.replace(/^\s*(?:[#([]?\s*\d+\s*[.):\]|\-]?)(?:\t| +|$)/, "")).join("\n");
        const st = start ?? 1;
        const sp = step || 1;
        const counted = skipBlank ? lines.filter((l) => l.trim()).length : lines.length;
        const width = String(st + sp * Math.max(0, counted - 1)).length;
        let n = st;
        return lines
          .map((l) => {
            if (skipBlank && !l.trim()) return l;
            let num = String(n);
            n += sp;
            if (pad === "zeros") num = num.padStart(width, "0");
            if (pad === "spaces") num = num.padStart(width, " ");
            return prefix + num + sep + l;
          })
          .join("\n");
      }}
    />
  );
}
