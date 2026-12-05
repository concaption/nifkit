"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, fmt, type ToolProps } from "./kit";
import { Xform } from "./_text-2/ui";

type Fmt = "lines" | "sql" | "json" | "python" | "php" | "csv";

export default function WrapLinesInQuotes({ t, c }: ToolProps) {
  const [quote, setQuote] = useState<"'" | '"' | "`">("'");
  const [format, setFormat] = useState<Fmt>("sql");
  const [esc, setEsc] = useState<"double" | "backslash" | "none">("double");
  const [comma, setComma] = useState(true);
  const [trim, setTrim] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [perLine, setPerLine] = useState(false);
  const [col, setCol] = useState("id");
  const q = format === "json" ? '"' : quote;
  return (
    <Xform
      c={c}
      openLabel={t.open}
      initial={"1001\n1002\nO'Brien\n1004\n1002"}
      outName="quoted.txt"
      placeholder={t.placeholder}
      controls={
        <>
          <Select
            label={t.format}
            value={format}
            onChange={(v) => setFormat(v as Fmt)}
            options={[
              { value: "lines", label: t.fmtLines },
              { value: "sql", label: t.fmtSql },
              { value: "json", label: t.fmtJson },
              { value: "python", label: t.fmtPython },
              { value: "php", label: t.fmtPhp },
              { value: "csv", label: t.fmtCsv },
            ]}
          />
          {format !== "json" && (
            <Select
              label={t.quote}
              value={quote}
              onChange={(v) => setQuote(v as typeof quote)}
              options={[
                { value: "'", label: "'single'" },
                { value: '"', label: '"double"' },
                { value: "`", label: "`backtick`" },
              ]}
            />
          )}
          {format !== "json" && (
            <Select
              label={t.escape}
              value={esc}
              onChange={(v) => setEsc(v as typeof esc)}
              options={[
                { value: "double", label: t.escDouble },
                { value: "backslash", label: t.escBackslash },
                { value: "none", label: t.escNone },
              ]}
            />
          )}
          {format === "sql" && (
            <Field label={t.column} htmlFor="wlq-col">
              <input id="wlq-col" className="field w-28 font-mono" dir="ltr" value={col} onChange={(e) => setCol(e.target.value)} />
            </Field>
          )}
          {format === "lines" ? <Check label={t.trailingComma} v={comma} set={setComma} /> : <Check label={t.onePerLine} v={perLine} set={setPerLine} />}
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        </>
      }
      transform={(s) => {
        let items = s.split(/\r\n|\r|\n/);
        if (trim) items = items.map((x) => x.trim());
        if (dropEmpty) items = items.filter((x) => x !== "");
        if (dedupe) items = [...new Set(items)];
        const wrap = (x: string) => {
          if (format === "json") return JSON.stringify(x);
          let b = x;
          if (esc === "backslash") b = b.replace(/\\/g, "\\\\").split(q).join("\\" + q);
          else if (esc === "double") b = b.split(q).join(q + q);
          return q + b + q;
        };
        const quoted = items.map(wrap);
        const join = (open: string, close: string) => (perLine ? `${open}\n  ${quoted.join(",\n  ")}\n${close}` : `${open}${quoted.join(", ")}${close}`);
        let out: string;
        if (format === "lines") out = quoted.map((x, i) => x + (comma && i < quoted.length - 1 ? "," : "")).join("\n");
        else if (format === "sql") out = `${col ? col + " " : ""}IN ` + join("(", ")");
        else if (format === "json" || format === "python") out = join("[", "]");
        else if (format === "php") out = join("[", "]") + ";";
        else out = perLine ? quoted.join(",\n") : quoted.join(",");
        return { out, info: fmt(t.info, { n: quoted.length.toLocaleString() }) };
      }}
    />
  );
}
