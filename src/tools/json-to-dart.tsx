"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderDart, type DartOptions } from "./_codegen/langs/dart";
import { snake } from "./_codegen/naming";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function JsonToDart({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [style, setStyle] = useState<DartOptions["style"]>("manual");
  const [copyWith, setCopyWith] = useState(true);
  const [dates, setDates] = useState(true);
  const [requiredNamed, setRequiredNamed] = useState(false);
  const [toStringEq, setToStringEq] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  const fileName = snake(root) || "model";
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Dart"
      outName={(b) => `${b ? snake(b) || fileName : fileName}.dart`}
      deps={[root, style, copyWith, dates, requiredNamed, toStringEq, allRequired]}
      transform={(s) => renderDart(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { style, copyWith, dates, requiredNamed, fileName, toStringEq })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "manual", label: t.styleManual }, { value: "json_serializable", label: "json_serializable" }]} />
          <Check label={t.copyWith} v={copyWith} set={setCopyWith} />
          <Check label={t.dates} v={dates} set={setDates} />
          <Check label={t.requiredNamed} v={requiredNamed} set={setRequiredNamed} />
          <Check label={t.toStringEq} v={toStringEq} set={setToStringEq} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
