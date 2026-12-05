"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, type ToolProps } from "./kit";
import { parseJsonOr } from "./_data/json";
import { jsonToTs } from "./_data/tsgen";
import { Seg, TextIO } from "./_data/ui";

const SAMPLE = JSON.stringify(
  {
    id: 42,
    name: "Ada Lovelace",
    email: "ada@example.com",
    active: true,
    address: { city: "London", "post-code": "N1 9GU" },
    roles: ["admin", "editor"],
    projects: [
      { title: "Engine", stars: 120, lead: { name: "Charles" } },
      { title: "Notes", stars: 8, archived: true, lead: { name: "Mary" } },
    ],
    manager: null,
  },
  null,
  2,
);

export default function JsonToTypescript({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [style, setStyle] = useState<"interface" | "type">("interface");
  const [exported, setExported] = useState(true);
  const [readonly, setReadonly] = useState(false);
  const [optional, setOptional] = useState(true);
  const [unknownForEmpty, setUnknown] = useState(true);
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "types"}.ts`}
      outDir="ltr"
      initial={SAMPLE}
      outputLabel="TypeScript"
      controls={
        <>
          <div className="w-44">
            <Input label={t.rootName} value={root} onChange={(e) => setRoot(e.target.value)} dir="ltr" />
          </div>
          <Seg label={t.style} value={style} onChange={setStyle} options={[{ value: "interface", label: "interface" }, { value: "type", label: "type" }]} />
          <Check label={t.exported} v={exported} set={setExported} />
          <Check label={t.readonly} v={readonly} set={setReadonly} />
          <Check label={t.optional} v={optional} set={setOptional} />
          <Check label={t.unknown} v={unknownForEmpty} set={setUnknown} />
        </>
      }
      transform={(s) => jsonToTs(parseJsonOr(s, t.invalidAt), { root, style, exported, readonly, optional, unknownForEmpty })}
    />
  );
}
