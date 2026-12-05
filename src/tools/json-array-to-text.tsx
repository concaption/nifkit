"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { findArray, jsonArrayToLines, objectKeys } from "./_text-3/logic";
import { TwoPane } from "./_text-3/ui";

const SAMPLE = `["Apples", "Bananas", "Line one\\nLine two", "Caf\\u00e9 au lait", "  padded  ", "", "Bananas", 42, true, ["nested", "values"]]`;

const SEPS: Record<string, string> = { newline: "\n", comma: ", ", tab: "\t", space: " ", semicolon: "; " };

export default function JsonArrayToText({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [key, setKey] = useState("");
  const [flatten, setFlatten] = useState(true);
  const [trim, setTrim] = useState(false);
  const [skipEmpty, setSkipEmpty] = useState(false);
  const [dedupe, setDedupe] = useState(false);
  const [sep, setSep] = useState("newline");
  const [escapeNl, setEscapeNl] = useState(false);
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    if (!text.trim()) return { out: "", n: 0, keys: [] as string[], err: null as string | null };
    let v: unknown;
    try {
      v = JSON.parse(text);
    } catch (e) {
      return { out: "", n: 0, keys: [], err: fmt(t.badJson, { msg: (e as Error).message }) };
    }
    const arr = findArray(v);
    if (!arr) return { out: "", n: 0, keys: [], err: t.notArray };
    const keys = objectKeys(arr);
    const k = keys.includes(key) ? key : keys[0] ?? "";
    let lines = jsonArrayToLines(arr, { key: k, flatten, trim, skipEmpty, dedupe, sep: SEPS[sep] });
    if (escapeNl) lines = lines.map((l) => l.replace(/\r?\n/g, "\\n"));
    return { out: lines.join(SEPS[sep]), n: lines.length, keys, err: null };
  }, [text, key, flatten, trim, skipEmpty, dedupe, sep, escapeNl, t]);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.joinWith}
          showLabel
          value={sep}
          onChange={setSep}
          options={Object.keys(SEPS).map((k) => ({ value: k, label: t[k] }))}
        />
        {r.keys.length > 0 && <Select label={t.field} value={r.keys.includes(key) ? key : r.keys[0]} onChange={setKey} options={r.keys.map((k) => ({ value: k, label: k }))} containerClassName="w-48" />}
        <Check label={t.flatten} v={flatten} set={setFlatten} />
        <Check label={t.trim} v={trim} set={setTrim} />
        <Check label={t.skipEmpty} v={skipEmpty} set={setSkipEmpty} />
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        <Check label={t.escapeNl} v={escapeNl} set={setEscapeNl} />
      </Controls>
      <TwoPane
        value={s}
        set={setS}
        output={r.out}
        c={c}
        mono
        inLabel={t.inputLabel}
        openLabel={t.openFile}
        example={SAMPLE}
        exampleLabel={t.example}
        outName="list.txt"
        below={
          <>
            <ErrorText msg={r.err} />
            {!r.err && <p className="mt-2 text-sm text-text-secondary">{fmt(t.count, { n: r.n.toLocaleString() })}</p>}
          </>
        }
      />
    </div>
  );
}
