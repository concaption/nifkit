"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { indentOptions, jsonIndent, xmlToJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { XML_SAMPLE, XmlOptControls, useXmlOpts } from "./_data-2/xmlopts";

export default function XmlToJson({ t, c }: ToolProps) {
  const x = useXmlOpts();
  const [indent, setIndent] = useState("2");
  const { opts } = x;
  const key = JSON.stringify(opts);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const transform = useCallback((s: string) => JSON.stringify(xmlToJson(s, opts, t), null, jsonIndent(indent)), [key, indent, t]);
  return (
    <TextIO
      t={t}
      c={c}
      initial={XML_SAMPLE}
      accept=".xml,text/xml,application/xml,.svg,.rss,.atom,.plist,.xsd,.wsdl,text/plain"
      inputLabel="XML"
      outputLabel="JSON"
      outName={(b) => `${b ?? "data"}.json`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
          <XmlOptControls x={x} t={t} c={c} />
        </>
      }
    />
  );
}
