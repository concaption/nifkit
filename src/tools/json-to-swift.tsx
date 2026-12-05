"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderSwift, type SwiftOptions } from "./_codegen/langs/swift";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function JsonToSwift({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [protocol, setProtocol] = useState<SwiftOptions["protocol"]>("Codable");
  const [mutable, setMutable] = useState(false);
  const [alwaysKeys, setAlwaysKeys] = useState(false);
  const [types, setTypes] = useState(false);
  const [hashable, setHashable] = useState(false);
  const [pub, setPub] = useState(false);
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="Swift"
      outName={(b) => `${b ?? root}.swift`}
      deps={[root, protocol, mutable, alwaysKeys, types, hashable, pub, allRequired]}
      transform={(s) => renderSwift(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { protocol, mutable, codingKeys: alwaysKeys ? "always" : "auto", types, hashable, pub })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <Segmented label={t.protocol} showLabel value={protocol} onChange={setProtocol} options={[{ value: "Codable", label: "Codable" }, { value: "Decodable", label: "Decodable" }, { value: "Encodable", label: "Encodable" }]} />
          <Check label={t.mutable} v={mutable} set={setMutable} />
          <Check label={t.alwaysKeys} v={alwaysKeys} set={setAlwaysKeys} />
          <Check label={t.types} v={types} set={setTypes} />
          <Check label={t.hashable} v={hashable} set={setHashable} />
          <Check label={t.pub} v={pub} set={setPub} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
