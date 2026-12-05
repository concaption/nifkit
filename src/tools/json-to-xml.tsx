"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { jsonToXml, parseJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";

const SAMPLE = `{
  "order": {
    "@id": "A-1042",
    "@status": "paid",
    "customer": { "name": "Ada Lovelace", "email": "ada@example.com" },
    "items": [
      { "@sku": "PEN-01", "name": "Fountain pen", "qty": 2, "price": 18.5 },
      { "@sku": "INK-07", "name": "Blue ink <50 ml>", "qty": 1, "price": 6 }
    ],
    "note": null
  }
}`;

export default function JsonToXmlTool({ t, c }: ToolProps) {
  const [root, setRoot] = useState("");
  const [item, setItem] = useState("item");
  const [prefix, setPrefix] = useState("@");
  const [textKey, setTextKey] = useState("#text");
  const [indent, setIndent] = useState("2");
  const [decl, setDecl] = useState(true);
  const [cdata, setCdata] = useState(false);
  const [arrays, setArrays] = useState<"repeat" | "wrap">("repeat");
  const transform = useCallback(
    (s: string) =>
      jsonToXml(parseJson(s, t), {
        root: root.trim(),
        item: item.trim() || "item",
        attrPrefix: prefix === "none" ? "" : prefix,
        textKey: textKey || "#text",
        indent: indent === "min" ? "" : indent === "tab" ? "\t" : " ".repeat(+indent),
        declaration: decl,
        cdata,
        arrays,
      }),
    [t, root, item, prefix, textKey, indent, decl, cdata, arrays],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="XML"
      outName={(b) => `${b ?? "data"}.xml`}
      transform={transform}
      controls={
        <>
          <div className="w-40">
            <Input label={t.root} value={root} placeholder={t.rootAuto} onChange={(e) => setRoot(e.target.value)} dir="ltr" />
          </div>
          <Select
            label={t.arrays}
            size="sm"
            containerClassName="w-56"
            value={arrays}
            onChange={(v) => setArrays(v as typeof arrays)}
            options={[
              { value: "repeat", label: t.arraysRepeat },
              { value: "wrap", label: t.arraysWrap },
            ]}
          />
          <Select
            label={t.indent}
            size="sm"
            containerClassName="w-36"
            value={indent}
            onChange={setIndent}
            options={[
              { value: "2", label: `2 ${t.spaces}` },
              { value: "4", label: `4 ${t.spaces}` },
              { value: "tab", label: t.tab },
              { value: "min", label: t.minify },
            ]}
          />
          <Check label={t.declaration} v={decl} set={setDecl} />
          <MoreOptions c={c} className="w-full">
            <div className="w-36">
              <Input label={t.itemName} value={item} onChange={(e) => setItem(e.target.value)} dir="ltr" />
            </div>
            <Select
              label={t.attrPrefix}
              size="sm"
              containerClassName="w-44"
              value={prefix}
              onChange={setPrefix}
              options={[
                { value: "@", label: "@" },
                { value: "_", label: "_" },
                { value: "$", label: "$" },
                { value: "-", label: "-" },
                { value: "none", label: t.attrPrefixNone },
              ]}
            />
            <div className="w-36">
              <Input label={t.textKey} value={textKey} onChange={(e) => setTextKey(e.target.value)} dir="ltr" />
            </div>
            <Check label={t.cdata} v={cdata} set={setCdata} />
          </MoreOptions>
        </>
      }
    />
  );
}
