"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderPython, type PythonOptions, type PyVersion } from "./_codegen/langs/python";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

export default function JsonToPython({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [style, setStyle] = useState<PythonOptions["style"]>("dataclass");
  const [version, setVersion] = useState<PyVersion>("3.10");
  const [dates, setDates] = useState(true);
  const [fromDict, setFromDict] = useState(true);
  const [frozen, setFrozen] = useState(false);
  const [slots, setSlots] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  const dc = style === "dataclass";
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Python"
      outName={(b) => `${b ?? "models"}.py`}
      deps={[root, style, version, dates, fromDict, frozen, slots, allRequired]}
      transform={(s) => renderPython(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { style, version, dates: dates && dc, fromDict, frozen, slots })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "dataclass", label: "dataclass" }, { value: "typeddict", label: "TypedDict" }]} />
          <SelectOpt label={t.version} value={version} onChange={setVersion} options={[{ value: "3.8", label: "Python 3.8+" }, { value: "3.10", label: "Python 3.10+" }, { value: "3.11", label: "Python 3.11+" }]} className="w-40" />
          {dc && <Check label={t.fromDict} v={fromDict} set={setFromDict} />}
          {dc && <Check label={t.dates} v={dates} set={setDates} />}
          {dc && <Check label={t.frozen} v={frozen} set={setFrozen} />}
          {dc && version !== "3.8" && <Check label={t.slots} v={slots} set={setSlots} />}
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
