"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Field, Segmented, TextTransform, type ToolProps } from "./kit";

type Mode = "rot13" | "rot5" | "rot18" | "rot47" | "caesar";

function rotRange(ch: number, base: number, size: number, n: number) {
  return base + ((((ch - base + n) % size) + size) % size);
}

export function rotate(s: string, mode: Mode, shift = 13) {
  let out = "";
  for (const chr of s) {
    const ch = chr.codePointAt(0)!;
    const upper = ch >= 65 && ch <= 90;
    const lower = ch >= 97 && ch <= 122;
    const digit = ch >= 48 && ch <= 57;
    let r = ch;
    if (mode === "rot47") {
      if (ch >= 33 && ch <= 126) r = rotRange(ch, 33, 94, 47);
    } else {
      const n = mode === "caesar" ? shift : 13;
      if ((mode === "rot13" || mode === "rot18" || mode === "caesar") && upper) r = rotRange(ch, 65, 26, n);
      if ((mode === "rot13" || mode === "rot18" || mode === "caesar") && lower) r = rotRange(ch, 97, 26, n);
      if ((mode === "rot5" || mode === "rot18") && digit) r = rotRange(ch, 48, 10, 5);
    }
    out += String.fromCodePoint(r);
  }
  return out;
}

export default function Rot13({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("rot13");
  const [shift, setShift] = useState<number | null>(3);
  const [dir, setDir] = useState<"enc" | "dec">("enc");
  const n = (shift ?? 0) * (dir === "dec" ? -1 : 1);
  return (
    <TextTransform
      c={c}
      initial="Why did the chicken cross the road? Gb trg gb gur bgure fvqr!"
      transform={(s) => rotate(s, mode, n)}
      outName="rot.txt"
      controls={
        <>
          <Field label={t.mode}>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "rot13", label: "ROT13" },
                { value: "rot5", label: "ROT5" },
                { value: "rot18", label: "ROT18" },
                { value: "rot47", label: "ROT47" },
                { value: "caesar", label: t.caesar },
              ]}
            />
          </Field>
          {mode === "caesar" && (
            <>
              <div className="w-36">
                <NumberField label={t.shift} value={shift} onChange={setShift} min={0} max={25} />
              </div>
              <Field label={t.direction}>
                <Segmented label={t.direction} value={dir} onChange={setDir} options={[{ value: "enc", label: c.encode }, { value: "dec", label: c.decode }]} />
              </Field>
            </>
          )}
          <p className="basis-full text-xs text-text-tertiary">{t[`h_${mode}`]}</p>
        </>
      }
    />
  );
}
