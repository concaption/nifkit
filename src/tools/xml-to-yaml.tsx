"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { xmlToJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { XML_SAMPLE, XmlOptControls, useXmlOpts } from "./_data-2/xmlopts";

export default function XmlToYaml({ t, c }: ToolProps) {
  const x = useXmlOpts();
  const [indent, setIndent] = useState("2");
  const { opts } = x;
  const key = JSON.stringify(opts);
  const transform = useCallback(
    (s: string) => yaml.dump(xmlToJson(s, opts, t), { indent: +indent, lineWidth: -1, noRefs: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, indent, t],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={XML_SAMPLE}
      accept=".xml,text/xml,application/xml,.svg,.rss,.atom,.plist,.xsd,.wsdl,text/plain"
      inputLabel="XML"
      outputLabel="YAML"
      outName={(b) => `${b ?? "data"}.yaml`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: `2 ${t.spaces}` }, { value: "4", label: `4 ${t.spaces}` }]} />
          <XmlOptControls x={x} t={t} c={c} />
        </>
      }
    />
  );
}
