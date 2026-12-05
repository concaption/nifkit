"use client";
import { useMemo, useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, Field, MoreOptions, Output, Panel, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { CsvInput, colLabel, useCsv } from "./_data-4/csv-input";

const SAMPLE = "name,role,active,salary,start\nAda Lovelace,Engineer,true,98000,2023-04-01\nAlan Turing,Researcher,false,105000,2022-11-15\nGrace Hopper,Admiral,true,,2021-01-10";

/** Turn a CSV cell into a number, boolean or null when it clearly is one. */
function infer(v: string): unknown {
  const s = v.trim();
  if (s === "") return null;
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === "true";
  if (/^null$/i.test(s)) return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(s) && Number.isFinite(+s) && (s.replace(/^-/, "").replace(".", "").length <= 15)) return +s;
  return v;
}

export default function CsvToYaml({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { state } = csv;
  const [shape, setShape] = useState<"records" | "lists" | "keyed">("records");
  const [types, setTypes] = useState(true);
  const [empty, setEmpty] = useState<"null" | "string" | "omit">("null");
  const [rootKey, setRootKey] = useState("");
  const [keyCol, setKeyCol] = useState("0");
  const [indent, setIndent] = useState("2");
  const [quote, setQuote] = useState<"auto" | "single" | "double">("auto");
  const [flow, setFlow] = useState(false);
  const [trim, setTrim] = useState(true);

  const { out, error } = useMemo(() => {
    if (!state.rows.length) return { out: "", error: "" };
    try {
      const cols = state.cols.map((h) => colLabel(h, t));
      const val = (v: string | undefined) => {
        let s = v ?? "";
        if (trim) s = s.trim();
        if (s === "") return empty === "string" ? "" : null;
        return types ? infer(s) : s;
      };
      const rec = (r: string[]) => {
        const o: Record<string, unknown> = {};
        cols.forEach((k, j) => {
          const v = val(r[j]);
          if (v === null && empty === "omit") return;
          o[k] = v;
        });
        return o;
      };
      let data: unknown;
      if (shape === "lists") data = state.header ? [state.rows[0], ...state.body.map((r) => cols.map((_, j) => val(r[j])))] : state.body.map((r) => cols.map((_, j) => val(r[j])));
      else if (shape === "keyed") {
        const k = +keyCol;
        const o: Record<string, unknown> = {};
        for (const r of state.body) {
          const rr = rec(r);
          delete rr[cols[k]];
          o[(r[k] ?? "").trim() || "_"] = rr;
        }
        data = o;
      } else data = state.body.map(rec);
      if (rootKey.trim()) data = { [rootKey.trim()]: data };
      const s = yaml.dump(data, {
        indent: indent === "4" ? 4 : 2,
        lineWidth: -1,
        noRefs: true,
        flowLevel: flow ? (rootKey.trim() ? 2 : 1) : -1,
        quotingType: quote === "double" ? '"' : "'",
        forceQuotes: quote !== "auto",
        sortKeys: false,
      });
      return { out: s, error: "" };
    } catch (e) {
      return { out: "", error: e instanceof Error ? e.message : String(e) };
    }
  }, [state, shape, types, empty, rootKey, keyCol, indent, quote, flow, trim, t]);

  return (
    <div className="space-y-4">
      <CsvInput csv={csv} t={t} c={c} sample={SAMPLE} />
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t.shape}
            showLabel
            value={shape}
            onChange={setShape}
            options={[
              { value: "records", label: t.records },
              { value: "keyed", label: t.keyed },
              { value: "lists", label: t.lists },
            ]}
          />
          {shape === "keyed" && (
            <div className="w-full sm:w-48">
              <Select label={t.keyColumn} value={keyCol} onChange={setKeyCol} options={state.cols.map((h, i) => ({ value: String(i), label: colLabel(h, t) }))} />
            </div>
          )}
          <Check label={t.inferTypes} v={types} set={setTypes} />
        </div>
        <MoreOptions c={c}>
          <Field label={t.rootKey} htmlFor="cy-root" className="w-full sm:w-40">
            <input id="cy-root" className="field font-mono" dir="ltr" value={rootKey} onChange={(e) => setRootKey(e.target.value)} placeholder="items" spellCheck={false} />
          </Field>
          <div className="w-full sm:w-44">
            <Select
              label={t.emptyCells}
              value={empty}
              onChange={(v) => setEmpty(v as typeof empty)}
              options={[
                { value: "null", label: "null" },
                { value: "string", label: t.emptyString },
                { value: "omit", label: t.omit },
              ]}
            />
          </div>
          <div className="w-full sm:w-36">
            <Select label={t.indent} value={indent} onChange={setIndent} options={["2", "4"].map((n) => ({ value: n, label: fmt(t.spaces, { n }) }))} />
          </div>
          <div className="w-full sm:w-44">
            <Select
              label={t.quotes}
              value={quote}
              onChange={(v) => setQuote(v as typeof quote)}
              options={[
                { value: "auto", label: t.quoteAuto },
                { value: "single", label: t.quoteSingle },
                { value: "double", label: t.quoteDouble },
              ]}
            />
          </div>
          <Check label={t.flow} v={flow} set={setFlow} />
          <Check label={t.trim} v={trim} set={setTrim} />
        </MoreOptions>
      </Panel>
      <Output value={out} c={c} label="YAML" rows={16} filename={`${state.fileName ? baseName(state.fileName) : "data"}.yaml`} />
      <ErrorText msg={error} />
    </div>
  );
}
