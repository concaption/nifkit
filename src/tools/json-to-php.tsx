"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonInput } from "./_codegen/common";
import { infer, JSON_SAMPLE } from "./_codegen/infer";
import { renderPhp, type PhpOptions } from "./_codegen/langs/php";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function JsonToPhp({ t, c }: ToolProps) {
  const [root, setRoot] = useState("Root");
  const [namespace, setNamespace] = useState("App\\Models");
  const [readonly, setReadonly] = useState(true);
  const [final, setFinal] = useState(true);
  const [fromArray, setFromArray] = useState(true);
  const [jsonSerializable, setJsonSerializable] = useState(false);
  const [strictTypes, setStrictTypes] = useState(true);
  const [dates, setDates] = useState(false);
  const [propCase, setPropCase] = useState<PhpOptions["propCase"]>("camel");
  const [allRequired, setAllRequired] = useState(false);
  return (
    <CodeIO jsonFix
      t={t}
      c={c}
      sample={JSON_SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="PHP"
      outName={(b) => `${b ?? root}.php`}
      deps={[root, namespace, readonly, final, fromArray, jsonSerializable, strictTypes, dates, propCase, allRequired]}
      transform={(s) => renderPhp(infer(parseJsonInput(s, t), { rootName: root, allRequired }), { namespace, readonly, final, fromArray, jsonSerializable, strictTypes, dates, propCase })}
      controls={
        <>
          <TextOpt label={t.rootName} value={root} onChange={setRoot} />
          <TextOpt label={t.namespace} value={namespace} onChange={setNamespace} className="w-52" />
          <Segmented label={t.propCase} showLabel value={propCase} onChange={setPropCase} options={[{ value: "camel", label: "camelCase" }, { value: "keep", label: t.keepKeys }]} />
          <Check label={t.readonly} v={readonly} set={setReadonly} />
          <Check label={t.final} v={final} set={setFinal} />
          <Check label={t.fromArray} v={fromArray} set={setFromArray} />
          <Check label={t.jsonSerializable} v={jsonSerializable} set={setJsonSerializable} />
          <Check label={t.strictTypes} v={strictTypes} set={setStrictTypes} />
          <Check label={t.dates} v={dates} set={setDates} />
          <Check label={t.allRequired} v={allRequired} set={setAllRequired} />
        </>
      }
    />
  );
}
