"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, fmt, type ToolProps } from "./kit";
import { Xform } from "./_text-2/ui";

const SEPS: Record<string, string> = { comma: ", ", commaTight: ",", semicolon: "; ", pipe: " | ", tab: "\t", space: " ", newline: "\n" };
const WRAP: Record<string, [string, string]> = { none: ["", ""], paren: ["(", ")"], bracket: ["[", "]"], brace: ["{", "}"] };

export default function ListToCommaSeparated({ t, c }: ToolProps) {
  const [sep, setSep] = useState("comma");
  const [custom, setCustom] = useState(" / ");
  const [quote, setQuote] = useState("none");
  const [wrap, setWrap] = useState("none");
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [trim, setTrim] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);
  const [dedupe, setDedupe] = useState(false);
  const [escape, setEscape] = useState(true);
  const [and, setAnd] = useState(false);
  return (
    <Xform
      c={c}
      openLabel={t.open}
      initial={"red\ngreen\nblue\nyellow\n"}
      outName="joined.txt"
      placeholder={t.placeholder}
      controls={
        <>
          <Select
            label={t.separator}
            value={sep}
            onChange={setSep}
            options={[
              { value: "comma", label: t.comma },
              { value: "commaTight", label: t.commaTight },
              { value: "semicolon", label: t.semicolon },
              { value: "pipe", label: t.pipe },
              { value: "tab", label: t.tab },
              { value: "space", label: t.space },
              { value: "newline", label: t.newline },
              { value: "custom", label: t.custom },
            ]}
          />
          {sep === "custom" && (
            <Field label={t.customSep} htmlFor="lcs-c">
              <input id="lcs-c" className="field w-28 font-mono" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} />
            </Field>
          )}
          <Select
            label={t.quote}
            value={quote}
            onChange={setQuote}
            options={[
              { value: "none", label: t.none },
              { value: "single", label: "'single'" },
              { value: "double", label: '"double"' },
              { value: "backtick", label: "`backtick`" },
            ]}
          />
          <Select
            label={t.wrap}
            value={wrap}
            onChange={setWrap}
            options={[
              { value: "none", label: t.none },
              { value: "paren", label: "( )" },
              { value: "bracket", label: "[ ]" },
              { value: "brace", label: "{ }" },
            ]}
          />
          <Field label={t.prefix} htmlFor="lcs-p">
            <input id="lcs-p" className="field w-24 font-mono" dir="ltr" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          </Field>
          <Field label={t.suffix} htmlFor="lcs-s">
            <input id="lcs-s" className="field w-24 font-mono" dir="ltr" value={suffix} onChange={(e) => setSuffix(e.target.value)} />
          </Field>
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.dedupe} v={dedupe} set={setDedupe} />
          {quote !== "none" && <Check label={t.escape} v={escape} set={setEscape} />}
          <Check label={t.andLast} v={and} set={setAnd} />
        </>
      }
      transform={(s) => {
        let items = s.split(/\r\n|\r|\n/);
        if (trim) items = items.map((x) => x.trim());
        if (dropEmpty) items = items.filter((x) => x !== "");
        if (dedupe) items = [...new Set(items)];
        const q = quote === "single" ? "'" : quote === "double" ? '"' : quote === "backtick" ? "`" : "";
        const parts = items.map((x) => {
          const body = q && escape ? x.split(q).join("\\" + q) : x;
          return q + prefix + body + suffix + q;
        });
        const d = sep === "custom" ? custom : SEPS[sep];
        let joined: string;
        if (and && parts.length > 1) joined = parts.slice(0, -1).join(d) + (parts.length > 2 && d.trim() === "," ? "," : "") + ` ${t.andWord} ` + parts[parts.length - 1];
        else joined = parts.join(d);
        const [l, r] = WRAP[wrap];
        return { out: l + joined + r, info: fmt(t.info, { n: parts.length.toLocaleString() }) };
      }}
    />
  );
}
