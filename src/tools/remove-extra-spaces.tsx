"use client";
import { useState } from "react";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { splitLines } from "./_text/text";

export default function RemoveExtraSpaces({ t, c }: ToolProps) {
  const [indent, setIndent] = useState(false);
  const [tabs, setTabs] = useState(true);
  const [trim, setTrim] = useState(true);
  const [punct, setPunct] = useState(true);
  const [blank, setBlank] = useState(false);
  const [join, setJoin] = useState(false);
  return (
    <Transform
      c={c}
      t={t}
      summary={(a, b) => fmt(t.summary, { n: Math.max(0, [...a].length - [...b].length).toLocaleString() })}
      example={"This   text  has    too many     spaces .\n\n\n\nAnd   a  second  paragraph ,  too."}
      outName="clean-spaces.txt"
      controls={
        <>
          <Check label={t.tabs} v={tabs} set={setTabs} />
          <Check label={t.keepIndent} v={indent} set={setIndent} />
          <Check label={t.blank} v={blank} set={setBlank} />
          <MoreOptions c={c} className="basis-full">
            <Check label={t.trim} v={trim} set={setTrim} />
            <Check label={t.punct} v={punct} set={setPunct} />
            <Check label={t.join} v={join} set={setJoin} />
          </MoreOptions>
        </>
      }
      transform={(s) => {
        const sp = tabs ? /[ \t ]{2,}|\t/g : / {2,}/g;
        let lines = splitLines(s).map((l) => {
          const lead = indent ? (l.match(/^[ \t]*/)?.[0] ?? "") : "";
          let body = l.slice(lead.length).replace(sp, " ");
          if (punct) body = body.replace(/ +([,.;:!?%)\]}])/g, "$1").replace(/([(\[{]) +/g, "$1");
          if (trim) body = indent ? body.replace(/\s+$/, "") : body.trim();
          return lead + body;
        });
        if (blank) {
          const out: string[] = [];
          for (const l of lines) if (l.trim() || (out.length && out[out.length - 1].trim())) out.push(l.trim() ? l : "");
          lines = out;
        }
        if (join) return lines.join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).join("\n\n");
        return lines.join("\n");
      }}
    />
  );
}
