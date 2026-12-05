"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderJava, type JavaOptions } from "./_codegen/langs/java";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

export default function JsonToJava({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [style, setStyle] = useState<JavaOptions["style"]>("plain");
  const [annotations, setAnnotations] = useState<JavaOptions["annotations"]>("jackson");
  const [pkg, setPkg] = useState("com.example.model");
  const [nested, setNested] = useState(true);
  const [primitives, setPrimitives] = useState(true);
  const [dates, setDates] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Java"
      outName={(b) => `${b ? b.replace(/[^A-Za-z0-9]/g, "") || root : root}.java`}
      deps={[root, style, annotations, pkg, nested, primitives, dates, allRequired]}
      transform={(s) => renderJava(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { style, annotations, pkg, nested, primitives, dates })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.pkg} value={pkg} onChange={setPkg} className="w-56" />
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "plain", label: t.stylePlain }, { value: "lombok", label: "Lombok" }, { value: "record", label: "record" }]} />
          <SelectOpt label={t.annotations} value={annotations} onChange={setAnnotations} options={[{ value: "jackson", label: "Jackson" }, { value: "gson", label: "Gson" }, { value: "none", label: t.none }]} className="w-40" />
          <Check label={t.nested} v={nested} set={setNested} />
          <Check label={t.primitives} v={primitives} set={setPrimitives} />
          <Check label={t.dates} v={dates} set={setDates} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
