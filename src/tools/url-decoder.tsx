"use client";
import { useState } from "react";
import { Check, fmt, type ToolProps } from "./kit";
import { QueryTable } from "./_developer/QueryTable";
import { lenientDecode, queryPairs, tryUrl } from "./_developer/url";
import { KV, TwoPane, useDeferredText } from "./_developer/ui";

export default function UrlDecoder({ t, c }: ToolProps) {
  const [plus, setPlus] = useState(true);
  const [repeat, setRepeat] = useState(true);
  const [perLine, setPerLine] = useState(false);
  const [input, setInput] = useState("https://example.com/search?q=caf%C3%A9%20%26%20cr%C3%AApes&lang=fr#r%C3%A9sultats");
  const d = useDeferredText(input);

  let passes = 0;
  let broken = 0;
  const decodeOne = (s: string) => {
    let cur = s;
    for (let i = 0; i < (repeat ? 10 : 1); i++) {
      const r = lenientDecode(cur, plus);
      if (r.text === cur) break;
      cur = r.text;
      broken = r.broken;
      passes = Math.max(passes, i + 1);
    }
    return cur;
  };
  const output = d ? (perLine ? d.split("\n").map(decodeOne).join("\n") : decodeOne(d)) : "";
  const u = !perLine ? tryUrl(output) : null;
  const pairs = !perLine ? queryPairs(d) : [];

  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        warn={broken ? fmt(t.broken, { n: broken }) : null}
        note={passes > 1 ? fmt(t.passes, { n: passes }) : null}
        placeholder={t.placeholder}
        outName="decoded.txt"
        minH="min-h-48"
        controls={
          <>
            <Check label={t.plusAsSpace} v={plus} set={setPlus} />
            <Check label={t.repeat} v={repeat} set={setRepeat} />
            <Check label={t.perLine} v={perLine} set={setPerLine} />
          </>
        }
      />
      {u && (
        <div className="panel">
          <h3 className="mb-3 text-sm font-medium text-text-primary">{t.parts}</h3>
          <KV
            rows={[
              [t.protocol, u.protocol],
              [t.host, u.host],
              ...(u.username ? [[t.user, u.username] as [string, string]] : []),
              [t.path, lenientDecode(u.pathname, false).text],
              ...(u.hash ? [[t.fragment, lenientDecode(u.hash.slice(1), false).text] as [string, string]] : []),
            ]}
          />
        </div>
      )}
      <QueryTable pairs={pairs} c={c} title={t.params} keyLabel={t.key} valueLabel={t.value} />
    </div>
  );
}
