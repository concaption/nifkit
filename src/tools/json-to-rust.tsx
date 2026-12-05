"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderRust } from "./_codegen/langs/rust";
import { CodeIO, TextOpt } from "./_codegen/ui";

const DERIVES = ["Debug", "Clone", "PartialEq", "Default"] as const;

export default function JsonToRust({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [pub, setPub] = useState(true);
  const [derives, setDerives] = useState<string[]>(["Debug", "Clone"]);
  const [skipNone, setSkipNone] = useState(true);
  const [renameAll, setRenameAll] = useState(true);
  const [chrono, setChrono] = useState(false);
  const [i32, setI32] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Rust"
      outName={(b) => `${b ?? "models"}.rs`}
      deps={[root, pub, derives.join(), skipNone, renameAll, chrono, i32, allRequired]}
      transform={(s) => renderRust(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { pub, derives: DERIVES.filter((d) => derives.includes(d)), skipNone, renameAll, chrono, i32 })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          {DERIVES.map((d) => (
            <Check key={d} label={`derive ${d}`} v={derives.includes(d)} set={(on) => setDerives((x) => (on ? [...x, d] : x.filter((y) => y !== d)))} />
          ))}
          <Check label={t.pub} v={pub} set={setPub} />
          <Check label={t.skipNone} v={skipNone} set={setSkipNone} />
          <Check label={t.renameAll} v={renameAll} set={setRenameAll} />
          <Check label={t.chrono} v={chrono} set={setChrono} />
          <Check label={t.i32} v={i32} set={setI32} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
