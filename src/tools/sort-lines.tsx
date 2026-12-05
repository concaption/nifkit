"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";

export default function SortLines({ t, c }: ToolProps) {
  const [mode, setMode] = useState("az");
  const [blank, setBlank] = useState(true);
  const [ci, setCi] = useState(true);
  const [dedupe, setDedupe] = useState(false);
  const [trim, setTrim] = useState(false);
  return (
    <Transform
      c={c}
      t={t}
      example={"Zoe Martin\nadam Lee\nfile10.txt\nfile2.txt\nCarlos Ruiz\n42 apples\n7 apples\nBeatrice Hall\nfile1.txt"}
      summary={(_, b) => fmt(t.summary, { n: (b ? b.split(/\r?\n/).length : 0).toLocaleString() })}
      outName="sorted.txt"
      controls={
        <>
          <Select
            label={t.order}
            value={mode}
            onChange={setMode}
            containerClassName="w-56"
            options={["az", "za", "natural", "naturalDesc", "length", "lengthDesc", "numeric", "reverse"].map((k) => ({ value: k, label: t[k] }))}
          />
          <Check label={t.ignoreCase} v={ci} set={setCi} />
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dedupe} v={dedupe} set={setDedupe} />
          <Check label={t.removeBlank} v={blank} set={setBlank} />
        </>
      }
      transform={(s) => {
        let l = s.split(/\r?\n/);
        if (trim) l = l.map((x) => x.trim());
        if (blank) l = l.filter((x) => x.trim());
        if (dedupe) {
          const seen = new Set<string>();
          l = l.filter((x) => {
            const k = ci ? x.toLocaleLowerCase() : x;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        }
        const natural = mode === "natural" || mode === "naturalDesc";
        const col = new Intl.Collator(undefined, { numeric: natural, sensitivity: ci ? "base" : "variant", caseFirst: "upper" });
        const num = (x: string) => {
          const m = x.match(/-?\d+(?:[.,]\d+)?/);
          return m ? parseFloat(m[0].replace(",", ".")) : Number.POSITIVE_INFINITY;
        };
        if (mode === "az" || mode === "natural") l.sort(col.compare);
        else if (mode === "za" || mode === "naturalDesc") l.sort((a, b) => col.compare(b, a));
        else if (mode === "length") l.sort((a, b) => a.length - b.length || col.compare(a, b));
        else if (mode === "lengthDesc") l.sort((a, b) => b.length - a.length || col.compare(a, b));
        else if (mode === "numeric") l.sort((a, b) => num(a) - num(b) || col.compare(a, b));
        else if (mode === "reverse") l.reverse();
        return l.join("\n");
      }}
    />
  );
}
