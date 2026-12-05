"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderCSharp, type CSharpOptions } from "./_codegen/langs/csharp";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

export default function JsonToCsharp({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [namespace, setNamespace] = useState("MyApp.Models");
  const [kind, setKind] = useState<CSharpOptions["kind"]>("class");
  const [serializer, setSerializer] = useState<CSharpOptions["serializer"]>("stj");
  const [nullable, setNullable] = useState(true);
  const [required, setRequired] = useState(false);
  const [init, setInit] = useState(false);
  const [attrAlways, setAttrAlways] = useState(true);
  const [dates, setDates] = useState(true);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="C#"
      outName={(b) => `${b ?? root}.cs`}
      deps={[root, namespace, kind, serializer, nullable, required, init, attrAlways, dates, allRequired]}
      transform={(s) => renderCSharp(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { namespace, kind, serializer, nullable, required, init, attrAlways, dates })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.namespace} value={namespace} onChange={setNamespace} className="w-52" />
          <Segmented label={t.kind} showLabel value={kind} onChange={setKind} options={[{ value: "class", label: "class" }, { value: "record", label: "record" }]} />
          <SelectOpt label={t.serializer} value={serializer} onChange={setSerializer} options={[{ value: "stj", label: "System.Text.Json" }, { value: "newtonsoft", label: "Newtonsoft.Json" }, { value: "none", label: t.none }]} className="w-52" />
          <Check label={t.attrAlways} v={attrAlways} set={setAttrAlways} />
          <Check label={t.nullable} v={nullable} set={setNullable} />
          <Check label={t.required} v={required} set={setRequired} />
          <Check label={t.init} v={init} set={setInit} />
          <Check label={t.dates} v={dates} set={setDates} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
