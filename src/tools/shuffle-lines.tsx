"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Shuffle } from "@/components/icons";
import { Check, Field, Segmented, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { randomSeed, rng, shuffle, splitLines } from "./_text/text";

export default function ShuffleLines({ t, c }: ToolProps) {
  const [seed, setSeed] = useState(() => randomSeed());
  const [unit, setUnit] = useState<"lines" | "words" | "paragraphs">("lines");
  const [blank, setBlank] = useState(true);
  const [header, setHeader] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  return (
    <Transform
      c={c}
      t={t}
      example={"Alice\nBob\nCarol\nDave\nEve\nFrank\nGrace"}
      outName="shuffled.txt"
      controls={
        <>
          <Field label={t.shuffle}>
            <Segmented
              label={t.shuffle}
              value={unit}
              onChange={setUnit}
              options={[
                { value: "lines", label: t.lines },
                { value: "words", label: t.words },
                { value: "paragraphs", label: t.paragraphs },
              ]}
            />
          </Field>
          <div className="w-36">
            <NumberField label={t.pick} value={pick} onChange={setPick} min={1} allowEmpty placeholder={t.all} />
          </div>
          {unit === "lines" && <Check label={t.keepHeader} v={header} set={setHeader} />}
          {unit === "lines" && <Check label={t.removeBlank} v={blank} set={setBlank} />}
          <Button type="button" className="gap-1.5" onClick={() => setSeed(randomSeed())}>
            <Shuffle size={15} aria-hidden="true" />
            {t.reshuffle}
          </Button>
        </>
      }
      transform={(s) => {
        const r = rng(seed);
        if (unit === "words") {
          const w = s.trim().split(/\s+/).filter(Boolean);
          const out = shuffle(w, r);
          return (pick ? out.slice(0, pick) : out).join(" ");
        }
        if (unit === "paragraphs") {
          const p = s.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
          const out = shuffle(p, r);
          return (pick ? out.slice(0, pick) : out).join("\n\n");
        }
        let lines = splitLines(s);
        if (blank) lines = lines.filter((l) => l.trim());
        const head = header && lines.length ? [lines[0]] : [];
        const body = shuffle(header ? lines.slice(1) : lines, r);
        return [...head, ...(pick ? body.slice(0, pick) : body)].join("\n");
      }}
    />
  );
}
