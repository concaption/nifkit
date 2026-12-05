"use client";
import { useState } from "react";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";

export default function RemoveDuplicateLines({ t, c }: ToolProps) {
  const [ci, setCi] = useState(false);
  const [trim, setTrim] = useState(true);
  const [blank, setBlank] = useState(true);
  const [keep, setKeep] = useState<"first" | "last" | "unique">("first");
  return (
    <Transform
      c={c}
      t={t}
      example={"apple\nbanana\nApple\ncherry\nbanana\n\ndate\ncherry\nelderberry\napple"}
      summary={(a, b) => fmt(t.summary, { n: (a.split(/\r?\n/).length - (b ? b.split(/\r?\n/).length : 0)).toLocaleString() })}
      outName="unique-lines.txt"
      controls={
        <>
          <div>
            <span className="label">{t.keep}</span>
            <Segmented
              label={t.keep}
              value={keep}
              onChange={setKeep}
              options={[
                { value: "first", label: t.keepFirst },
                { value: "last", label: t.keepLast },
                { value: "unique", label: t.onlyUnique },
              ]}
            />
          </div>
          <Check label={t.ignoreCase} v={ci} set={setCi} />
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.removeBlank} v={blank} set={setBlank} />
        </>
      }
      transform={(s) => {
        const lines = s.split(/\r?\n/).map((line) => (trim ? line.trim() : line)).filter((l) => !(blank && !l));
        const key = (l: string) => (ci ? l.toLocaleLowerCase() : l);
        if (keep === "unique") {
          const count = new Map<string, number>();
          lines.forEach((l) => count.set(key(l), (count.get(key(l)) ?? 0) + 1));
          return lines.filter((l) => count.get(key(l)) === 1).join("\n");
        }
        const seen = new Set<string>();
        const src = keep === "last" ? lines.slice().reverse() : lines;
        const out = src.filter((l) => {
          const k = key(l);
          if (!blank && !l) return true;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        return (keep === "last" ? out.reverse() : out).join("\n");
      }}
    />
  );
}
