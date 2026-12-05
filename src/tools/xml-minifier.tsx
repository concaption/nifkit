"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { minifyXml } from "./_dev-format/xml-min";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Product feed, generated nightly -->
<catalog xmlns:g="http://base.google.com/ns/1.0">
    <product id="1001"   available="true">
        <name>Wireless   Headphones</name>
        <price currency="USD">129.00</price>
        <description><![CDATA[Noise cancelling, <b>30h</b> battery.]]></description>
        <tags></tags>
    </product>
    <product id="1002" available="false">
        <!-- discontinued -->
        <name>USB-C Cable</name>
        <price currency="USD">9.99</price>
        <snippet xml:space="preserve">  keep   this   spacing  </snippet>
    </product>
</catalog>
`;

/** The browser's own XML parser, to report a well-formedness problem next to the result. */
function wellFormedError(src: string): string | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(src, "application/xml");
  const err = doc.getElementsByTagName("parsererror")[0];
  if (!err) return null;
  return (err.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
}

export default function XmlMinifier({ t, c }: ToolProps) {
  const [removeComments, setRemoveComments] = useState(true);
  const [removeWhitespace, setRemoveWhitespace] = useState(true);
  const [collapseText, setCollapseText] = useState(false);
  const [removeDeclaration, setRemoveDeclaration] = useState(false);
  const [removeProcessing, setRemoveProcessing] = useState(false);
  const [selfClose, setSelfClose] = useState(true);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".xml,.svg,.xsd,.xsl,.xslt,.rss,.atom,.plist,.config,.csproj,.xaml,.kml,.gpx,text/xml,application/xml"
      sample={SAMPLE}
      outName="data.min.xml"
      minify
      deps={[removeComments, removeWhitespace, collapseText, removeDeclaration, removeProcessing, selfClose]}
      run={(src) => {
        const bad = wellFormedError(src);
        if (bad) throw new Error(fmt(t.notWellFormed, { msg: bad }));
        return minifyXml(src, { removeComments, removeWhitespace, collapseText, removeDeclaration, removeProcessing, selfClose });
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Check label={t.removeComments} v={removeComments} set={setRemoveComments} />
            <Check label={t.removeWhitespace} v={removeWhitespace} set={setRemoveWhitespace} />
            <Check label={t.selfClose} v={selfClose} set={setSelfClose} />
          </div>
          <MoreOptions c={c}>
            <Check label={t.collapseText} v={collapseText} set={setCollapseText} />
            <Check label={t.removeDeclaration} v={removeDeclaration} set={setRemoveDeclaration} />
            <Check label={t.removeProcessing} v={removeProcessing} set={setRemoveProcessing} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
