"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, fmt, type ToolProps } from "./kit";
import { Xform } from "./_text-2/ui";

/** Expand tabs. `stops`: align to the next tab stop (like an editor); otherwise each tab becomes `width` spaces. */
function expandTabs(s: string, width: number, leadingOnly: boolean, stops: boolean) {
  let n = 0;
  const out = s
    .split(/(\r\n|\r|\n)/)
    .map((line, idx) => {
      if (idx % 2) return line;
      let col = 0;
      let res = "";
      let leading = true;
      for (const ch of line) {
        if (ch === "\t" && (!leadingOnly || leading)) {
          const k = stops ? width - (col % width) : width;
          res += " ".repeat(k);
          col += k;
          n++;
        } else {
          if (ch !== " " && ch !== "\t") leading = false;
          res += ch;
          col += ch === "\t" ? width - (col % width) : 1;
        }
      }
      return res;
    })
    .join("");
  return { out, n };
}

export default function TabsToSpaces({ t, c }: ToolProps) {
  const [width, setWidth] = useState<number | null>(4);
  const [leading, setLeading] = useState(false);
  const [stops, setStops] = useState(true);
  return (
    <Xform
      c={c}
      openLabel={t.open}
      initial={"function demo() {\n\tif (ok) {\n\t\treturn 1;\t// one\n\t}\n}\nname\tage\tcity\nAda\t36\tLondon"}
      outName="spaces.txt"
      accept=".txt,.md,.py,.js,.ts,.tsx,.jsx,.json,.yml,.yaml,.go,.c,.h,.cpp,.java,.rb,.php,.css,.html,.xml,.tsv,.sh,.makefile,text/*"
      placeholder={t.placeholder}
      controls={
        <>
          <NumberField label={t.width} value={width} onChange={setWidth} min={1} max={16} suffix={t.spaces} />
          <Check label={t.leadingOnly} v={leading} set={setLeading} />
          <Check label={t.tabStops} v={stops} set={setStops} />
        </>
      }
      transform={(s) => {
        const r = expandTabs(s, Math.max(1, width ?? 4), leading, stops);
        return { out: r.out, info: fmt(t.info, { n: r.n.toLocaleString() }) };
      }}
    />
  );
}
