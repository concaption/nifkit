"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { flatten, isObj, parseJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { envKey, envValue, type EnvQuote } from "./_data-3/config";

const SAMPLE = `{
  "nodeEnv": "production",
  "port": 8080,
  "debug": false,
  "db": { "host": "localhost", "port": 5432, "password": "p@ss word" },
  "allowedOrigins": ["https://nifkit.com", "http://localhost:3000"],
  "smtp": { "from": "Nifkit <hi@nifkit.com>" }
}`;

export default function JsonToEnv({ t, c }: ToolProps) {
  const [sep, setSep] = useState("__");
  const [upper, setUpper] = useState(true);
  const [quote, setQuote] = useState<EnvQuote>("auto");
  const [arrays, setArrays] = useState<"index" | "comma" | "json">("index");
  const [prefix, setPrefix] = useState("");
  const [exp, setExp] = useState(false);
  const transform = useCallback(
    (s: string) => {
      const v = parseJson(s, t);
      if (!isObj(v)) throw new Error(t.needObject);
      const flat = flatten(v, "\u0001", arrays === "index" ? "dot" : "keep");
      const lines: string[] = [];
      const seen = new Map<string, number>();
      const notes: string[] = [];
      for (const [k, x] of Object.entries(flat)) {
        const key = (prefix ? envKey(prefix, upper) + sep : "") + k.split("\u0001").map((p) => envKey(p, upper)).join(sep);
        seen.set(key, (seen.get(key) ?? 0) + 1);
        const val = Array.isArray(x) ? (arrays === "comma" ? x.map((y) => (typeof y === "object" ? JSON.stringify(y) : String(y))).join(",") : JSON.stringify(x)) : x;
        lines.push(`${exp ? "export " : ""}${key}=${envValue(val, quote)}`);
      }
      for (const [k, n] of seen) if (n > 1) notes.push(`${t.collision} ${k}`);
      return { text: lines.join("\n") + (lines.length ? "\n" : ""), notes };
    },
    [t, sep, upper, quote, arrays, prefix, exp],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel=".env"
      outName={() => ".env"}
      transform={transform}
      controls={
        <>
          <Select
            label={t.sep}
            size="sm"
            containerClassName="w-48"
            value={sep}
            onChange={setSep}
            options={[
              { value: "__", label: "__ (DB__HOST)" },
              { value: "_", label: "_ (DB_HOST)" },
              { value: ".", label: ". (db.host)" },
            ]}
          />
          <Select
            label={t.quote}
            size="sm"
            containerClassName="w-52"
            value={quote}
            onChange={(v) => setQuote(v as EnvQuote)}
            options={[
              { value: "auto", label: t.quoteAuto },
              { value: "double", label: t.quoteDouble },
              { value: "single", label: t.quoteSingle },
              { value: "none", label: t.quoteNone },
            ]}
          />
          <Check label={t.upper} v={upper} set={setUpper} />
          <MoreOptions c={c} className="w-full">
            <Select
              label={t.arrays}
              size="sm"
              containerClassName="w-56"
              value={arrays}
              onChange={(v) => setArrays(v as typeof arrays)}
              options={[
                { value: "index", label: t.arraysIndex },
                { value: "comma", label: t.arraysComma },
                { value: "json", label: t.arraysJson },
              ]}
            />
            <div className="w-40">
              <Input label={t.prefix} value={prefix} placeholder="APP" onChange={(e) => setPrefix(e.target.value)} dir="ltr" />
            </div>
            <Check label={t.exportPrefix} v={exp} set={setExp} />
          </MoreOptions>
        </>
      }
    />
  );
}
