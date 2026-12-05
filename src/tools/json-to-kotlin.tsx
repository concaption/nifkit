"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderKotlin, type KotlinOptions } from "./_codegen/langs/kotlin";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

export default function JsonToKotlin({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [pkg, setPkg] = useState("com.example.model");
  const [lib, setLib] = useState<KotlinOptions["lib"]>("kotlinx");
  const [mutable, setMutable] = useState(false);
  const [defaults, setDefaults] = useState(true);
  const [annotateAll, setAnnotateAll] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Kotlin"
      outName={(b) => `${b ?? root}.kt`}
      deps={[root, pkg, lib, mutable, defaults, annotateAll, allRequired]}
      transform={(s) => renderKotlin(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { pkg, lib, mutable, defaults, annotateAll })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.pkg} value={pkg} onChange={setPkg} className="w-56" />
          <SelectOpt label={t.lib} value={lib} onChange={setLib} options={[{ value: "kotlinx", label: "kotlinx.serialization" }, { value: "moshi", label: "Moshi" }, { value: "gson", label: "Gson" }, { value: "jackson", label: "Jackson" }, { value: "none", label: t.none }]} className="w-52" />
          <Check label={t.mutable} v={mutable} set={setMutable} />
          <Check label={t.defaults} v={defaults} set={setDefaults} />
          <Check label={t.annotateAll} v={annotateAll} set={setAnnotateAll} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
