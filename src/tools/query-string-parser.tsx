"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, Field, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";
import { flat, nest, parsePairs, queryOf } from "./_developer-2/qs";

export default function QueryStringParser({ t, c }: ToolProps) {
  const [input, setInput] = useState("https://example.com/search?q=caf%C3%A9+au+lait&page=2&tag=new&tag=sale&filter%5Bcolor%5D=blue&filter%5Bsize%5D=42&empty=&flag");
  const [plus, setPlus] = useState(true);
  const [shape, setShape] = useState<"flat" | "nested">("flat");
  const qs = queryOf(input);
  const pairs = useMemo(() => parsePairs(qs, plus), [qs, plus]);
  const counts = pairs.reduce<Record<string, number>>((m, p) => ((m[p.key] = (m[p.key] ?? 0) + 1), m), {});
  const json = JSON.stringify(shape === "flat" ? flat(pairs) : nest(pairs), null, 2);
  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Field label={t.input} htmlFor="qsp-in">
          <textarea id="qsp-in" className="field min-h-20 resize-y break-all font-mono text-[13px]" dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder="?a=1&b=2" />
        </Field>
        <div className="flex flex-wrap items-end gap-5">
          <Check label={t.plus} v={plus} set={setPlus} />
          <Field label={t.shape}>
            <Segmented label={t.shape} value={shape} onChange={setShape} options={[{ value: "flat", label: t.flat }, { value: "nested", label: t.nested }]} />
          </Field>
        </div>
      </div>
      <Stats>
        <Stat label={t.params} value={pairs.length} />
        <Stat label={t.unique} value={Object.keys(counts).length} />
        <Stat label={t.repeated} value={Object.values(counts).filter((n) => n > 1).length} />
        <Stat label={t.length} value={qs.length} />
      </Stats>
      {pairs.length > 0 ? (
        <Table
          head={["#", t.key, t.value, t.raw, ""]}
          rows={pairs.map((p, i) => [
            i + 1,
            <span key="k" dir="ltr" className="break-all font-mono">
              {p.key} {counts[p.key] > 1 && <Badge variant="info">{t.dup}</Badge>}
            </span>,
            <span key="v" dir="auto" className="break-all font-mono">
              {p.value || <span className="text-text-muted">{p.hasEq ? t.emptyValue : t.noValue}</span>} {p.bad && <Badge variant="warning">{t.badEncoding}</Badge>}
            </span>,
            <span key="r" dir="ltr" className="break-all font-mono text-text-tertiary">
              {p.rawKey}
              {p.hasEq ? "=" + p.rawValue : ""}
            </span>,
            <CopyButton key="c" text={p.value} c={c} variant="ghost" />,
          ])}
        />
      ) : (
        <p className="text-sm text-text-tertiary">{t.none}</p>
      )}
      <Output value={json} c={c} label="JSON" rows={10} filename="query.json" />
    </div>
  );
}
