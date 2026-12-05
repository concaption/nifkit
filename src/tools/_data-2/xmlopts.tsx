"use client";
// XML -> JSON option controls shared by xml-to-json and xml-to-yaml.
// Reads t keys: attrPrefix, attrPrefixNone, textKey, keepAttrs, detectTypes, alwaysArray, stripNs, trimText, keepComments.
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type Common } from "../kit";
import type { XmlToJsonOpts } from "./convert";

export function useXmlOpts() {
  const [attrPrefix, setAttrPrefix] = useState("@");
  const [textKey, setTextKey] = useState("#text");
  const [attrs, setAttrs] = useState(true);
  const [types, setTypes] = useState(true);
  const [alwaysArray, setAlwaysArray] = useState(false);
  const [stripNs, setStripNs] = useState(false);
  const [trim, setTrim] = useState(true);
  const [comments, setComments] = useState(false);
  const opts: XmlToJsonOpts = { attrPrefix: attrPrefix === "none" ? "" : attrPrefix, textKey: textKey || "#text", attrs, types, alwaysArray, stripNs, trim, comments };
  const set = { setAttrPrefix, setTextKey, setAttrs, setTypes, setAlwaysArray, setStripNs, setTrim, setComments };
  return { opts, attrPrefix, ...set };
}

export function XmlOptControls({ x, t, c }: { x: ReturnType<typeof useXmlOpts>; t: Record<string, string>; c: Common }) {
  return (
    <>
      <Select
        label={t.attrPrefix}
        size="sm"
        containerClassName="w-44"
        value={x.attrPrefix}
        onChange={x.setAttrPrefix}
        disabled={!x.opts.attrs}
        options={[
          { value: "@", label: "@" },
          { value: "_", label: "_" },
          { value: "$", label: "$" },
          { value: "-", label: "-" },
          { value: "none", label: t.attrPrefixNone },
        ]}
      />
      <Check label={t.keepAttrs} v={x.opts.attrs} set={x.setAttrs} />
      <Check label={t.detectTypes} v={x.opts.types} set={x.setTypes} />
      <MoreOptions c={c} className="w-full">
        <div className="w-36">
          <Input label={t.textKey} value={x.opts.textKey} onChange={(e) => x.setTextKey(e.target.value)} dir="ltr" />
        </div>
        <Check label={t.alwaysArray} v={x.opts.alwaysArray} set={x.setAlwaysArray} />
        <Check label={t.stripNs} v={x.opts.stripNs} set={x.setStripNs} />
        <Check label={t.trimText} v={x.opts.trim} set={x.setTrim} />
        <Check label={t.keepComments} v={x.opts.comments} set={x.setComments} />
      </MoreOptions>
    </>
  );
}

export const XML_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<catalog updated="2026-12-05">
  <!-- Two books -->
  <book id="bk101" available="true">
    <title lang="en">XML Developer's Guide</title>
    <author>Gambardella, Matthew</author>
    <price currency="USD">44.95</price>
    <tags><tag>xml</tag><tag>reference</tag></tags>
  </book>
  <book id="bk102" available="false">
    <title lang="en">Midnight Rain</title>
    <author>Ralls, Kim</author>
    <price currency="USD">5.95</price>
    <tags><tag>fantasy</tag></tags>
  </book>
</catalog>`;
