"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderZod } from "./_codegen/langs/zod";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function JsonToZod({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [version, setVersion] = useState<"3" | "4">("4");
  const [suffix, setSuffix] = useState("Schema");
  const [types, setTypes] = useState(true);
  const [formats, setFormats] = useState(true);
  const [strict, setStrict] = useState(false);
  const [nullish, setNullish] = useState(true);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Zod"
      outName={(b) => `${b ?? "schema"}.ts`}
      deps={[root, version, suffix, types, formats, strict, nullish, allRequired]}
      transform={(s) => renderZod(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { version, suffix, types, formats, strict, nullish })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.suffix} value={suffix} onChange={setSuffix} className="w-32" />
          <Segmented label={t.version} showLabel value={version} onChange={setVersion} options={[{ value: "4", label: "Zod 4" }, { value: "3", label: "Zod 3" }]} />
          <Check label={t.types} v={types} set={setTypes} />
          <Check label={t.formats} v={formats} set={setFormats} />
          <Check label={t.strict} v={strict} set={setStrict} />
          <Check label={t.nullish} v={nullish} set={setNullish} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
