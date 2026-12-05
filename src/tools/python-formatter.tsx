"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { engineError, ruffFormat } from "./_dev-format/engines";
import { Check, MoreOptions, type ToolProps } from "./kit";

const SAMPLE = `import os,sys
from dataclasses import dataclass,field
@dataclass
class Order:
  id:int
  items:list[str]=field(default_factory=list)
  total:float=0.0
  def add(self,item:str,price:float)->None:
      self.items.append(item);self.total+=price
def load_orders(path:str,*,limit:int=100)->list[Order]:
    if not os.path.exists(path): raise FileNotFoundError(f'no such file: {path}')
    with open(path) as fh:
        rows=[line.strip().split(',') for line in fh if line.strip()]
    return [Order(id=int(r[0]),items=r[1:]) for r in rows[:limit]]
if __name__=='__main__':print(load_orders(sys.argv[1],limit = 10))
`;

type Quote = "double" | "single" | "preserve";

export default function PythonFormatter({ t, c }: ToolProps) {
  const [width, setWidth] = useState(88);
  const [indent, setIndent] = useState<Indent>("4");
  const [quote, setQuote] = useState<Quote>("double");
  const [magic, setMagic] = useState(true);
  const [docCode, setDocCode] = useState(false);
  const [preview, setPreview] = useState(false);
  const [stub, setStub] = useState(false);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".py,.pyi,.pyw,text/x-python,text/x-script.python"
      sample={SAMPLE}
      outName={stub ? "module.pyi" : "main.py"}
      deps={[width, indent, quote, magic, docCode, preview, stub]}
      run={async (src) => {
        try {
          return await ruffFormat(
            src,
            {
              line_width: width,
              indent_style: indent === "tab" ? "tab" : "space",
              indent_width: indentWidth(indent),
              quote_style: quote,
              magic_trailing_comma: magic ? "respect" : "ignore",
              docstring_code: docCode,
              preview,
            },
            stub,
          );
        } catch (e) {
          throw engineError(e);
        }
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <WidthField t={t} value={width} onChange={setWidth} />
            <IndentSelect t={t} value={indent} onChange={setIndent} sizes={["2", "4", "tab"]} />
            <Select
              label={t.quoteStyle}
              containerClassName="w-40"
              value={quote}
              onChange={(v) => setQuote(v as Quote)}
              options={[
                { value: "double", label: t.quoteDouble },
                { value: "single", label: t.quoteSingle },
                { value: "preserve", label: t.quotePreserve },
              ]}
            />
            <Check label={t.magicComma} v={magic} set={setMagic} />
          </div>
          <MoreOptions c={c}>
            <Check label={t.docstringCode} v={docCode} set={setDocCode} />
            <Check label={t.preview} v={preview} set={setPreview} />
            <Check label={t.stubFile} v={stub} set={setStub} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
