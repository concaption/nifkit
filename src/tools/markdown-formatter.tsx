"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { formatMarkdown, type FormatOpts } from "./_text/mdFormat";

export default function MarkdownFormatter({ t, c }: ToolProps) {
  const [o, setO] = useState<FormatOpts>({ bullet: "-", numbering: "sequential", atx: true, emphasis: true, spacing: true, collapse: true, trailing: true, tables: true, tabs: true });
  const flag = (k: keyof FormatOpts) => (v: boolean) => setO((p) => ({ ...p, [k]: v }));
  return (
    <Transform
      c={c}
      t={t}
      inputLabel={t.markdown}
      outName="formatted.md"
      example={"Title\n=====\n#Intro\nSome __bold__ and _italic_ text.   \n* one\n+ two\n- three\n\n\n\n1. first\n1. second\n5. third\n## Table ##\n|Name|Qty|\n|:-|-:|\n|Apple|3|\n|Banana|12|\n```\nkeep   *this*   as is\n```\n"}
      controls={
        <>
          <Select
            label={t.bullet}
            value={o.bullet}
            onChange={(v) => setO((p) => ({ ...p, bullet: v as FormatOpts["bullet"] }))}
            containerClassName="w-36"
            options={[
              { value: "-", label: "-" },
              { value: "*", label: "*" },
              { value: "+", label: "+" },
              { value: "keep", label: t.keep },
            ]}
          />
          <Select
            label={t.numbering}
            value={o.numbering}
            onChange={(v) => setO((p) => ({ ...p, numbering: v as FormatOpts["numbering"] }))}
            containerClassName="w-44"
            options={[
              { value: "sequential", label: "1. 2. 3." },
              { value: "ones", label: "1. 1. 1." },
              { value: "keep", label: t.keep },
            ]}
          />
          <MoreOptions c={c} className="basis-full">
          <div className="grid w-full grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
            <Check label={t.atx} v={o.atx} set={flag("atx")} />
            <Check label={t.emphasis} v={o.emphasis} set={flag("emphasis")} />
            <Check label={t.spacing} v={o.spacing} set={flag("spacing")} />
            <Check label={t.collapse} v={o.collapse} set={flag("collapse")} />
            <Check label={t.trailing} v={o.trailing} set={flag("trailing")} />
            <Check label={t.tables} v={o.tables} set={flag("tables")} />
            <Check label={t.tabs} v={o.tabs} set={flag("tabs")} />
          </div>
          </MoreOptions>
        </>
      }
      transform={(s) => formatMarkdown(s, o)}
    />
  );
}
