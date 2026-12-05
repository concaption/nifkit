"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Stat, Stats, fmt, type ToolProps } from "./kit";
import { isObj, parseJson, sortKeysDeep } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";

const SAMPLE = `{
  "count": 3,
  "users": [
    { "id": 1, "name": "Ada Lovelace", "roles": ["admin"] },
    { "id": 2, "name": "Linus Torvalds", "roles": [] },
    { "id": 3, "name": "Grace Hopper", "roles": ["editor", "billing"] }
  ]
}`;

/** The array to split: the value itself, or the first (or chosen) array inside an object. */
function findArray(v: unknown, key: string): { arr: unknown[]; from: string | null; keys: string[] } {
  if (Array.isArray(v)) return { arr: v, from: null, keys: [] };
  if (isObj(v)) {
    const keys = Object.keys(v).filter((k) => Array.isArray(v[k]));
    const k = key && keys.includes(key) ? key : keys[0];
    if (k) return { arr: v[k] as unknown[], from: k, keys };
    return { arr: [v], from: null, keys };
  }
  return { arr: [v], from: null, keys: [] };
}

export default function JsonToJsonl({ t, c }: ToolProps) {
  const [key, setKey] = useState("");
  const [sort, setSort] = useState(false);
  const [ascii, setAscii] = useState(false);
  const [crlf, setCrlf] = useState(false);
  const [keys, setKeys] = useState<string[]>([]);
  const transform = useCallback(
    (s: string) => {
      const f = findArray(parseJson(s, t), key);
      queueMicrotask(() => setKeys((cur) => (cur.join() === f.keys.join() ? cur : f.keys)));
      const eol = crlf ? "\r\n" : "\n";
      const lines = f.arr.map((x) => {
        let line = JSON.stringify(sort ? sortKeysDeep(x) : x);
        if (ascii) line = line.replace(/[\u007f-￿]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
        return line;
      });
      return { text: lines.join(eol) + (lines.length ? eol : ""), notes: f.from ? [fmt(t.usedKey, { key: f.from, n: f.arr.length })] : undefined };
    },
    [t, key, sort, ascii, crlf],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="JSON Lines"
      outName={(b) => `${b ?? "data"}.jsonl`}
      transform={transform}
      controls={
        <>
          {keys.length > 1 && <Select label={t.arrayKey} size="sm" containerClassName="w-48" value={key || keys[0]} onChange={setKey} options={keys.map((k) => ({ value: k, label: k }))} />}
          <Check label={t.sortKeys} v={sort} set={setSort} />
          <Check label={t.ascii} v={ascii} set={setAscii} />
          <Check label={t.crlf} v={crlf} set={setCrlf} />
        </>
      }
      footer={(_, out) => (
        <Stats>
          <Stat label={t.lines} value={out.split(/\r?\n/).filter(Boolean).length} />
          <Stat label={t.longest} value={`${Math.max(0, ...out.split(/\r?\n/).map((l) => l.length))}`} />
        </Stats>
      )}
    />
  );
}
