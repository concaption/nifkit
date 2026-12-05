"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, ErrorText, Output, PaneHeader, Panel, fmt, type ToolProps } from "./kit";
import { parseJsonOr } from "./_data/json";
import { PathError, queryJson } from "./_data/jsonpath";
import { ClearOrExample, DropTextarea, OpenFileButton, useDeferredText } from "./_data/ui";

const SAMPLE = JSON.stringify(
  {
    store: {
      book: [
        { category: "reference", author: "Nigel Rees", title: "Sayings of the Century", price: 8.95 },
        { category: "fiction", author: "Evelyn Waugh", title: "Sword of Honour", price: 12.99 },
        { category: "fiction", author: "Herman Melville", title: "Moby Dick", isbn: "0-553-21311-3", price: 8.99 },
        { category: "fiction", author: "J. R. R. Tolkien", title: "The Lord of the Rings", isbn: "0-395-19395-8", price: 22.99 },
      ],
      bicycle: { color: "red", price: 19.95 },
    },
  },
  null,
  2,
);

const EXAMPLES = [
  "$.store.book[*].title",
  "$..author",
  "$.store.book[?(@.price < 10)]",
  "$..book[?(@.isbn)].title",
  "$.store.book[-1:]",
  "$.store.book[0,2].author",
  "$..book[?(@.category == 'fiction' && @.price > 10)].title",
  "$..book[?(@.author =~ /tolkien/i)]",
  "$..price",
  "$.store.*",
];

export default function JsonPath({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [expr, setExpr] = useState(EXAMPLES[0]);
  const [withPaths, setWithPaths] = useState(false);
  const s = useDeferredText(text);
  const data = useMemo(() => {
    try {
      return { v: s.trim() ? parseJsonOr(s, t.invalidAt) : undefined, err: null as string | null };
    } catch (e) {
      return { v: undefined, err: (e as Error).message };
    }
  }, [s, t.invalidAt]);
  const result = useMemo(() => {
    if (data.v === undefined || !expr.trim()) return null;
    try {
      return { matches: queryJson(data.v, expr), err: null as string | null };
    } catch (e) {
      return { matches: [], err: e instanceof PathError ? fmt(t.badPath, { pos: e.pos + 1 }) : t.badPathGeneric };
    }
  }, [data.v, expr, t.badPath, t.badPathGeneric]);
  const out = useMemo(() => {
    if (!result || result.err) return "";
    const ms = result.matches;
    return JSON.stringify(withPaths ? ms.map((m) => ({ path: m.path, value: m.value })) : ms.map((m) => m.value), null, 2);
  }, [result, withPaths]);
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <Input label={t.expression} value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" placeholder="$.store.book[*].title" />
        <ErrorText msg={result?.err} />
        <div>
          <p className="mb-1.5 text-xs text-text-tertiary">{t.examples}</p>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {EXAMPLES.map((x) => (
              <Button key={x} type="button" size="sm" variant={x === expr ? "primary" : "secondary"} className="font-mono text-xs" onClick={() => setExpr(x)}>
                {x}
              </Button>
            ))}
          </div>
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.document}>
            <OpenFileButton label={t.openFile} accept=".json,application/json,text/plain" onText={(x) => setText(x)} />
            <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => setText("")} onSample={() => setText(SAMPLE)} />
          </PaneHeader>
          <DropTextarea className="min-h-80" value={text} onChange={setText} label={t.document} onFile={(x) => setText(x)} dir="ltr" />
          <ErrorText msg={data.err} />
        </div>
        <div className="min-w-0 space-y-3">
          <Output value={out} c={c} label={result && !result.err ? fmt(t.results, { n: result.matches.length }) : c.output} filename="result.json" rows={16} />
          <Check label={t.withPaths} v={withPaths} set={setWithPaths} />
          {result && !result.err && result.matches.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-text-secondary">{t.paths}</summary>
              <ul className="mt-2 max-h-60 space-y-0.5 overflow-auto font-mono text-xs text-text-secondary" dir="ltr">
                {result.matches.slice(0, 1000).map((m, i) => (
                  <li key={i} className="break-all">
                    {m.path}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
      <Panel className="text-xs leading-6 text-text-tertiary">
        <p className="font-medium text-text-secondary">{t.syntax}</p>
        <p dir="ltr" className="font-mono">
          $ · .key · [&apos;key&apos;] · [0] · [-1] · [*] · .. · [0,2] · [1:3] · [::2] · [?(@.price &lt; 10)] · [?(@.isbn)] · == != &lt; &lt;= &gt; &gt;= =~ /re/i · &amp;&amp; || ! · length(@.tags)
        </p>
      </Panel>
    </div>
  );
}
