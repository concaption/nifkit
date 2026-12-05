"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { isObj, parseJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { writeIni } from "./_data-3/config";

const SAMPLE = `{
  "app_name": "Nifkit",
  "version": "2.1",
  "server": { "host": "0.0.0.0", "port": 8080, "ssl": true },
  "database": {
    "driver": "postgres",
    "replicas": ["db1.local", "db2.local"],
    "pool": { "min": 2, "max": 10 }
  }
}`;

export default function JsonToIni({ t, c }: ToolProps) {
  const [spaces, setSpaces] = useState(true);
  const [arrays, setArrays] = useState<"brackets" | "repeat" | "comma">("brackets");
  const [nested, setNested] = useState<"dotted" | "flatten">("dotted");
  const [quote, setQuote] = useState(true);
  const transform = useCallback(
    (s: string) => {
      const v = parseJson(s, t);
      if (!isObj(v)) throw new Error(t.needObject);
      return writeIni(v, { sep: spaces ? " = " : "=", arrays, quote, nested });
    },
    [t, spaces, arrays, quote, nested],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="INI"
      outName={(b) => `${b ?? "config"}.ini`}
      transform={transform}
      controls={
        <>
          <Select
            label={t.nested}
            size="sm"
            containerClassName="w-60"
            value={nested}
            onChange={(v) => setNested(v as typeof nested)}
            options={[
              { value: "dotted", label: t.nestedDotted },
              { value: "flatten", label: t.nestedFlatten },
            ]}
          />
          <Select
            label={t.arrays}
            size="sm"
            containerClassName="w-56"
            value={arrays}
            onChange={(v) => setArrays(v as typeof arrays)}
            options={[
              { value: "brackets", label: "key[] = value" },
              { value: "repeat", label: t.arraysRepeat },
              { value: "comma", label: t.arraysComma },
            ]}
          />
          <MoreOptions c={c} className="w-full">
            <Check label={t.spaces} v={spaces} set={setSpaces} />
            <Check label={t.quote} v={quote} set={setQuote} />
          </MoreOptions>
        </>
      }
    />
  );
}
