"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, fmt, type ToolProps } from "./kit";
import { Xform } from "./_text-2/ui";

type Delim = "auto" | "comma" | "semicolon" | "tab" | "pipe" | "space" | "whitespace" | "custom" | "regex";
const SEP: Record<string, string> = { comma: ",", semicolon: ";", tab: "\t", pipe: "|", space: " " };

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export default function TextToList({ t, c }: ToolProps) {
  const [delim, setDelim] = useState<Delim>("auto");
  const [custom, setCustom] = useState(" and ");
  const [trim, setTrim] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);
  const [dedupe, setDedupe] = useState(false);
  const [ci, setCi] = useState(false);
  const [sort, setSort] = useState<"none" | "az" | "za">("none");
  const [unquote, setUnquote] = useState(false);
  const [keepLines, setKeepLines] = useState(true);
  return (
    <Xform
      c={c}
      openLabel={t.open}
      initial={"apples, bananas, cherries, apples, dates; elderberries"}
      outName="list.txt"
      placeholder={t.placeholder}
      controls={
        <>
          <Select
            label={t.splitOn}
            value={delim}
            onChange={(v) => setDelim(v as Delim)}
            options={[
              { value: "auto", label: t.auto },
              { value: "comma", label: t.comma },
              { value: "semicolon", label: t.semicolon },
              { value: "tab", label: t.tab },
              { value: "pipe", label: t.pipe },
              { value: "space", label: t.space },
              { value: "whitespace", label: t.whitespace },
              { value: "custom", label: t.custom },
              { value: "regex", label: t.regex },
            ]}
          />
          {(delim === "custom" || delim === "regex") && (
            <Field label={delim === "regex" ? t.pattern : t.customSep} htmlFor="ttl-c">
              <input id="ttl-c" className="field font-mono" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} />
            </Field>
          )}
          <Select
            label={t.sort}
            value={sort}
            onChange={(v) => setSort(v as typeof sort)}
            options={[
              { value: "none", label: t.sortNone },
              { value: "az", label: t.sortAz },
              { value: "za", label: t.sortZa },
            ]}
          />
          <Check label={t.keepLines} v={keepLines} set={setKeepLines} />
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.unquote} v={unquote} set={setUnquote} />
          <Check label={t.dedupe} v={dedupe} set={setDedupe} />
          {dedupe && <Check label={t.ignoreCase} v={ci} set={setCi} />}
        </>
      }
      transform={(s) => {
        let re: RegExp;
        if (delim === "auto") {
          const counts = Object.entries({ ",": (s.match(/,/g) ?? []).length, ";": (s.match(/;/g) ?? []).length, "\t": (s.match(/\t/g) ?? []).length, "|": (s.match(/\|/g) ?? []).length });
          counts.sort((x, y) => y[1] - x[1]);
          re = counts[0][1] ? new RegExp(`[${counts.filter((x) => x[1]).map((x) => escapeRe(x[0])).join("")}]`) : /\s+/;
        } else if (delim === "whitespace") re = /\s+/;
        else if (delim === "regex") {
          if (!custom) throw new Error(t.emptyPattern);
          re = new RegExp(custom);
        } else re = new RegExp(escapeRe(delim === "custom" ? custom || "," : SEP[delim]));
        const src = keepLines ? s.split(/\r\n|\r|\n/) : [s.replace(/\r\n|\r|\n/g, " ")];
        let items = src.flatMap((l) => l.split(re));
        if (trim) items = items.map((x) => x.trim());
        if (unquote) items = items.map((x) => x.replace(/^(["'`])(.*)\1$/s, "$2"));
        if (dropEmpty) items = items.filter((x) => x.trim() !== "");
        const before = items.length;
        if (dedupe) {
          const seen = new Set<string>();
          items = items.filter((x) => {
            const k = ci ? x.toLowerCase() : x;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        }
        if (sort !== "none") {
          const col = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
          items.sort((x, y) => (sort === "az" ? col.compare(x, y) : col.compare(y, x)));
        }
        return { out: items.join("\n"), info: fmt(t.info, { n: items.length.toLocaleString(), d: (before - items.length).toLocaleString() }) };
      }}
    />
  );
}
