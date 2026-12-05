"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, fmt, type ToolProps } from "./kit";
import { Xform } from "./_text-2/ui";

function unexpand(s: string, width: number, all: boolean, minRun: number) {
  let n = 0;
  const out = s
    .split(/(\r\n|\r|\n)/)
    .map((line, idx) => {
      if (idx % 2) return line;
      if (!all) {
        const m = /^[ \t]*/.exec(line)![0];
        // column width of the indent (existing tabs count to the next stop)
        let col = 0;
        for (const ch of m) col = ch === "\t" ? col + width - (col % width) : col + 1;
        const tabs = Math.floor(col / width);
        n += tabs;
        return "\t".repeat(tabs) + " ".repeat(col % width) + line.slice(m.length);
      }
      // all runs: rebuild the line column by column, replacing spaces that reach a tab stop
      let res = "";
      let col = 0;
      let pend = 0; // pending spaces
      const flush = (toStop: boolean) => {
        if (toStop && pend >= Math.min(minRun, width) && pend > 1) {
          res += "\t";
          n++;
        } else res += " ".repeat(pend);
        pend = 0;
      };
      for (const ch of line) {
        if (ch === " ") {
          pend++;
          col++;
          if (col % width === 0) flush(true);
        } else if (ch === "\t") {
          pend = 0;
          res += "\t";
          col += width - (col % width);
        } else {
          flush(false);
          res += ch;
          col++;
        }
      }
      res += " ".repeat(pend);
      return res;
    })
    .join("");
  return { out, n };
}

export default function SpacesToTabs({ t, c }: ToolProps) {
  const [width, setWidth] = useState<number | null>(4);
  const [all, setAll] = useState(false);
  return (
    <Xform
      c={c}
      openLabel={t.open}
      initial={"def greet(name):\n    if name:\n        print('Hello', name)\n      # six spaces stay as one tab + 2 spaces\n    return None"}
      outName="tabs.txt"
      accept=".txt,.md,.py,.js,.ts,.tsx,.jsx,.json,.yml,.yaml,.go,.c,.h,.cpp,.java,.rb,.php,.css,.html,.xml,.sh,text/*"
      placeholder={t.placeholder}
      controls={
        <>
          <NumberField label={t.width} value={width} onChange={setWidth} min={1} max={16} suffix={t.spaces} />
          <Check label={t.allRuns} v={all} set={setAll} />
        </>
      }
      transform={(s) => {
        const r = unexpand(s, Math.max(1, width ?? 4), all, 2);
        return { out: r.out, info: fmt(t.info, { n: r.n.toLocaleString() }) };
      }}
    />
  );
}
