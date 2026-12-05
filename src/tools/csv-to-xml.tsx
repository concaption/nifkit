"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, MoreOptions, Output, Panel, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { CsvInput, useCsv } from "./_data-4/csv-input";

const SAMPLE = "id,name,email,signup date\n1,Ada Lovelace,ada@example.com,2024-01-15\n2,Alan Turing,alan@example.com,2024-02-03\n3,Grace Hopper,,2024-03-21";

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;").replace(/\n/g, "&#10;");

/** A valid XML name from any header: spaces and bad characters become _, a leading digit/dot/dash gets a prefix. */
function xmlName(s: string, fallback: string, style: "keep" | "camel" | "snake" | "kebab") {
  let n = s.trim();
  if (style === "camel") n = n.toLowerCase().replace(/[^\p{L}\p{N}]+(.)/gu, (_, ch: string) => ch.toUpperCase());
  else if (style === "snake") n = n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_");
  else if (style === "kebab") n = n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-");
  n = n.replace(/[^\p{L}\p{N}_.-]/gu, "_").replace(/^_+|_+$/g, "");
  if (!n) n = fallback;
  if (/^[\p{N}.-]/u.test(n) || /^xml/i.test(n)) n = "_" + n;
  return n;
}

export default function CsvToXml({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { state } = csv;
  const [root, setRoot] = useState("records");
  const [rowName, setRowName] = useState("record");
  const [mode, setMode] = useState<"elements" | "attributes">("elements");
  const [naming, setNaming] = useState<"keep" | "camel" | "snake" | "kebab">("camel");
  const [empty, setEmpty] = useState<"keep" | "self" | "omit">("self");
  const [decl, setDecl] = useState(true);
  const [indent, setIndent] = useState("2");
  const [cdata, setCdata] = useState(false);
  const [index, setIndex] = useState(false);

  const { xml, names } = useMemo(() => {
    if (!state.rows.length) return { xml: "", names: [] as string[] };
    const seen = new Map<string, number>();
    const names = state.cols.map((h, i) => {
      const base = xmlName(h.startsWith("__col") ? `column_${i + 1}` : h, `column_${i + 1}`, naming);
      const k = seen.get(base) ?? 0;
      seen.set(base, k + 1);
      return k ? `${base}_${k + 1}` : base;
    });
    const ind = indent === "tab" ? "\t" : indent === "0" ? "" : " ".repeat(+indent);
    const nl = indent === "0" ? "" : "\n";
    const r = xmlName(root, "records", "keep");
    const rn = xmlName(rowName, "record", "keep");
    const text = (v: string) => (cdata && /[<>&]/.test(v) ? `<![CDATA[${v.replace(/]]>/g, "]]]]><![CDATA[>")}]]>` : escText(v));
    const out: string[] = [];
    if (decl) out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push(`<${r}>`);
    state.body.forEach((row, ri) => {
      const idx = index ? ` index="${ri + 1}"` : "";
      if (mode === "attributes") {
        const attrs = names
          .map((n, j) => [n, row[j] ?? ""] as const)
          .filter(([, v]) => !(empty === "omit" && v === ""))
          .map(([n, v]) => ` ${n}="${escAttr(v)}"`)
          .join("");
        out.push(`${ind}<${rn}${idx}${attrs} />`);
        return;
      }
      out.push(`${ind}<${rn}${idx}>`);
      names.forEach((n, j) => {
        const v = row[j] ?? "";
        if (v === "") {
          if (empty === "omit") return;
          out.push(empty === "self" ? `${ind}${ind}<${n} />` : `${ind}${ind}<${n}></${n}>`);
        } else out.push(`${ind}${ind}<${n}>${text(v)}</${n}>`);
      });
      out.push(`${ind}</${rn}>`);
    });
    out.push(`</${r}>`);
    return { xml: out.join(nl), names };
  }, [state, root, rowName, mode, naming, empty, decl, indent, cdata, index]);

  return (
    <div className="space-y-4">
      <CsvInput csv={csv} t={t} c={c} sample={SAMPLE} />
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t.root} htmlFor="cx-root" className="w-full sm:w-40">
            <input id="cx-root" className="field font-mono" dir="ltr" value={root} onChange={(e) => setRoot(e.target.value)} spellCheck={false} />
          </Field>
          <Field label={t.rowName} htmlFor="cx-row" className="w-full sm:w-40">
            <input id="cx-row" className="field font-mono" dir="ltr" value={rowName} onChange={(e) => setRowName(e.target.value)} spellCheck={false} />
          </Field>
          <Segmented
            label={t.mode}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "elements", label: t.elements },
              { value: "attributes", label: t.attributes },
            ]}
          />
          <div className="w-full sm:w-48">
            <Select
              label={t.naming}
              value={naming}
              onChange={(v) => setNaming(v as typeof naming)}
              options={[
                { value: "keep", label: t.keep },
                { value: "camel", label: "camelCase" },
                { value: "snake", label: "snake_case" },
                { value: "kebab", label: "kebab-case" },
              ]}
            />
          </div>
        </div>
        <MoreOptions c={c}>
          <div className="w-full sm:w-52">
            <Select
              label={t.emptyCells}
              value={empty}
              onChange={(v) => setEmpty(v as typeof empty)}
              options={[
                { value: "self", label: t.selfClosing },
                { value: "keep", label: t.openClose },
                { value: "omit", label: t.omit },
              ]}
            />
          </div>
          <div className="w-full sm:w-36">
            <Select
              label={t.indent}
              value={indent}
              onChange={setIndent}
              options={[
                { value: "2", label: fmt(t.spaces, { n: 2 }) },
                { value: "4", label: fmt(t.spaces, { n: 4 }) },
                { value: "tab", label: t.tabs },
                { value: "0", label: t.minified },
              ]}
            />
          </div>
          <Check label={t.declaration} v={decl} set={setDecl} />
          <Check label={t.cdata} v={cdata} set={setCdata} />
          <Check label={t.rowIndex} v={index} set={setIndex} />
        </MoreOptions>
        {names.length > 0 && (
          <p className="text-xs text-text-tertiary" dir="auto">
            {t.names}{" "}
            <span className="font-mono" dir="ltr">
              {names.join(", ")}
            </span>
          </p>
        )}
      </Panel>
      <Output value={xml} c={c} label="XML" rows={16} filename={`${state.fileName ? baseName(state.fileName) : "data"}.xml`} />
    </div>
  );
}
