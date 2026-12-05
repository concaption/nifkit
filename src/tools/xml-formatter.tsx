"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Check, Field, FileDrop, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { ErrorLine } from "./_developer/ErrorLine";
import { TwoPane, useDeferredText } from "./_developer/ui";
import { parseXml, serialize } from "./_developer/xml";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?><catalog><!-- spring list --><book id="bk101" lang="en"><title>XML Developer's Guide</title><author>Gambardella, Matthew</author><price currency="USD">44.95</price><tags><tag>xml</tag><tag>reference</tag></tags><note/></book><book id="bk102"><title><![CDATA[Midnight & Rain]]></title><price currency="EUR">5.95</price></book></catalog>`;

export default function XmlFormatter({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [name, setName] = useState("document");
  const [mode, setMode] = useState<"pretty" | "minify">("pretty");
  const [indent, setIndent] = useState("2");
  const [comments, setComments] = useState(true);
  const [selfClose, setSelfClose] = useState(true);
  const d = useDeferredText(input);

  let output = "";
  let error: string | null = null;
  let errAt: { line: number | null; col: number | null } | null = null;
  if (d.trim()) {
    const r = parseXml(d);
    if (r.error) {
      error = r.error.line ? fmt(t.errorAt, { line: r.error.line, col: r.error.col ?? "?", msg: r.error.message }) : r.error.message;
      errAt = r.error;
    } else {
      const ind = mode === "minify" ? "" : indent === "tab" ? "\t" : " ".repeat(Number(indent));
      output = serialize(r.doc!, d, { indent: ind, comments, selfClose });
    }
  }
  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        error={error}
        ltr="both"
        minH="min-h-80"
        placeholder="<root>...</root>"
        outName={`${name}${mode === "minify" ? ".min" : ""}.xml`}
        inputExtra={d.trim() ? error ? <Badge variant="error">{t.invalid}</Badge> : <Badge variant="success">{t.valid}</Badge> : null}
        controls={
          <>
            <Field label={t.mode}>
              <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "pretty", label: t.pretty }, { value: "minify", label: t.minify }]} />
            </Field>
            {mode === "pretty" && (
              <Select
                label={t.indent}
                containerClassName="w-36"
                value={indent}
                onChange={setIndent}
                options={[
                  { value: "2", label: t.spaces2 },
                  { value: "4", label: t.spaces4 },
                  { value: "tab", label: t.tab },
                ]}
              />
            )}
            <Check label={t.keepComments} v={comments} set={setComments} />
            <Check label={t.selfClose} v={selfClose} set={setSelfClose} />
          </>
        }
      />
      {errAt && <ErrorLine src={d} line={errAt.line} col={errAt.col} />}
      <FileDrop
        c={c}
        compact
        accept=".xml,.svg,.xsd,.xsl,.xslt,.rss,.atom,.plist,.config,text/xml,application/xml"
        onFiles={async (f) => {
          setName(baseName(f[0].name));
          setInput(await f[0].text());
        }}
      />
    </div>
  );
}
