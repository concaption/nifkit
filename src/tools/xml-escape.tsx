"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { xmlEscape, xmlUnescape, type XmlOpts } from "./_encode/escapes";
import { Check, fmt, type ToolProps } from "./kit";

export default function XmlEscape({ t, c }: ToolProps) {
  const [context, setContext] = useState<XmlOpts["context"]>("all");
  const [nonAscii, setNonAscii] = useState(false);
  const [stripInvalid, setStripInvalid] = useState(true);
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      encLabel={t.escape}
      decLabel={t.unescape}
      samples={{ enc: 'Fish & Chips <Special> for "Tom\'s" party, 5 > 3', dec: "Fish &amp; Chips &lt;Special&gt; for &quot;Tom&apos;s&quot; party, 5 &gt; 3 &#169; &#x263A;" }}
      deps={[context, nonAscii, stripInvalid]}
      outName={(m) => (m === "enc" ? "escaped.xml" : "text.txt")}
      transform={(s, mode) => {
        if (mode === "enc") {
          const r = xmlEscape(s, { context, nonAscii, stripInvalid });
          return { out: r.out, warn: r.removed ? fmt(t.removed, { n: r.removed }) : null };
        }
        const r = xmlUnescape(s);
        return { out: r.out, warn: r.unknown.length ? fmt(t.unknownEntities, { list: r.unknown.slice(0, 8).join(" ") }) : null };
      }}
      controls={(mode) =>
        mode === "enc" ? (
          <>
            <Select
              label={t.context}
              containerClassName="w-64"
              value={context}
              onChange={(v) => setContext(v as XmlOpts["context"])}
              options={[
                { value: "all", label: t.ctxAll },
                { value: "text", label: t.ctxText },
                { value: "attribute", label: t.ctxAttr },
                { value: "cdata", label: t.ctxCdata },
              ]}
            />
            {context !== "cdata" && <Check label={t.nonAscii} v={nonAscii} set={setNonAscii} />}
            <Check label={t.stripInvalid} v={stripInvalid} set={setStripInvalid} />
          </>
        ) : (
          <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
        )
      }
    />
  );
}
