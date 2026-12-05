"use client";
import { useState } from "react";
import { Check, fmt, type ToolProps } from "./kit";
import { countEntities, decodeEntities, stripTags } from "./_developer/html";
import { TwoPane, useDeferredText } from "./_developer/ui";

export default function HtmlDecode({ t, c }: ToolProps) {
  const [repeat, setRepeat] = useState(true);
  const [strip, setStrip] = useState(false);
  const [nbsp, setNbsp] = useState(false);
  const [input, setInput] = useState("Tom &amp;amp; Jerry &ndash; &quot;Caf&eacute;&quot; &#x27;Nr. 5&#39; &copy; 2026 &lt;b&gt;bold&lt;/b&gt;");
  const d = useDeferredText(input);
  let output = "";
  let passes = 0;
  if (d) {
    output = d;
    for (let i = 0; i < (repeat ? 5 : 1); i++) {
      const next = decodeEntities(output);
      if (next === output) break;
      output = next;
      passes++;
    }
    if (strip) output = stripTags(output);
    if (nbsp) output = output.replace(/ /g, " ");
  }
  const found = countEntities(d);
  return (
    <TwoPane
      c={c}
      input={input}
      setInput={setInput}
      output={output}
      note={d ? fmt(passes > 1 ? t.summaryPasses : t.summary, { n: found, passes }) : null}
      placeholder={t.placeholder}
      outName="decoded.txt"
      controls={
        <>
          <Check label={t.repeat} v={repeat} set={setRepeat} />
          <Check label={t.strip} v={strip} set={setStrip} />
          <Check label={t.nbsp} v={nbsp} set={setNbsp} />
        </>
      }
    />
  );
}
