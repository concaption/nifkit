"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderPydantic, type PyVersion } from "./_codegen/langs/python";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

export default function JsonToPydantic({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [version, setVersion] = useState<PyVersion>("3.10");
  const [dates, setDates] = useState(true);
  const [emailStr, setEmailStr] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [forbidExtra, setForbidExtra] = useState(false);
  const [optionalDefault, setOptionalDefault] = useState(true);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Pydantic"
      outName={(b) => `${b ?? "models"}.py`}
      deps={[root, version, dates, emailStr, frozen, forbidExtra, optionalDefault, allRequired]}
      transform={(s) => renderPydantic(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { version, dates, emailStr, frozen, forbidExtra, optionalDefault })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <SelectOpt label={t.version} value={version} onChange={setVersion} options={[{ value: "3.8", label: "Python 3.8+" }, { value: "3.10", label: "Python 3.10+" }, { value: "3.11", label: "Python 3.11+" }]} className="w-40" />
          <Check label={t.dates} v={dates} set={setDates} />
          <Check label={t.emailStr} v={emailStr} set={setEmailStr} />
          <Check label={t.optionalDefault} v={optionalDefault} set={setOptionalDefault} />
          <Check label={t.frozen} v={frozen} set={setFrozen} />
          <Check label={t.forbidExtra} v={forbidExtra} set={setForbidExtra} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
