"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderGo } from "./_codegen/langs/go";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function JsonToGo({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [pkg, setPkg] = useState("main");
  const [omitempty, setOmitempty] = useState(true);
  const [pointers, setPointers] = useState(true);
  const [inline, setInline] = useState(false);
  const [time, setTime] = useState(false);
  const [anyKeyword, setAnyKeyword] = useState(true);
  const [int64, setInt64] = useState(true);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Go"
      outName={(b) => `${b ?? "models"}.go`}
      deps={[root, pkg, omitempty, pointers, inline, time, anyKeyword, int64, allRequired]}
      transform={(s) => renderGo(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { pkg, omitempty, pointers, inline, time, anyKeyword, int64 })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.pkg} value={pkg} onChange={setPkg} className="w-32" />
          <Check label={t.omitempty} v={omitempty} set={setOmitempty} />
          <Check label={t.pointers} v={pointers} set={setPointers} />
          <Check label={t.inline} v={inline} set={setInline} />
          <Check label={t.time} v={time} set={setTime} />
          <Check label={t.anyKeyword} v={anyKeyword} set={setAnyKeyword} />
          <Check label={t.int64} v={int64} set={setInt64} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
