"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, ErrorText, Field, fmt, formatBytes, Output, type ToolProps } from "./kit";
import { MiniStats } from "./_ai-writing/MiniStats";
import { TextInput } from "./_ai-writing/TextInput";

const SEPS: Record<string, string> = { newline: "\n", space: " ", none: "", comma: ",", commaSpace: ", ", blank: "\n\n", tab: "\t" };
const MAX_CHARS = 20_000_000;
const unescape = (s: string) => s.replace(/\\n/g, "\n").replace(/\\t/g, "\t");

export default function TextRepeater({ t, c }: ToolProps) {
  const [text, setText] = useState("Hello world");
  const [count, setCount] = useState<number | null>(10);
  const [sep, setSep] = useState("newline");
  const [custom, setCustom] = useState(" | ");
  const [number, setNumber] = useState(false);
  const [numFmt, setNumFmt] = useState("{n}. ");
  const [trailing, setTrailing] = useState(false);

  const dText = useDeferredValue(text);
  const dCount = useDeferredValue(count);
  const { out, err } = useMemo(() => {
    const d = { text: dText, count: dCount, sep, custom, number, numFmt, trailing };
    const n = Math.max(0, Math.floor(d.count ?? 0));
    if (!d.text || !n) return { out: "", err: null as string | null };
    const s = d.sep === "custom" ? unescape(d.custom) : SEPS[d.sep];
    const approx = n * (d.text.length + s.length + (d.number ? d.numFmt.length + 6 : 0));
    if (approx > MAX_CHARS) return { out: "", err: fmt(t.tooBig, { max: formatBytes(MAX_CHARS) }) };
    let r: string;
    if (d.number) {
      const parts = new Array<string>(n);
      for (let i = 0; i < n; i++) parts[i] = fmt(d.numFmt, { n: i + 1 }) + d.text;
      r = parts.join(s);
    } else r = n === 1 ? d.text : (d.text + s).repeat(n - 1) + d.text;
    return { out: d.trailing ? r + s : r, err: null };
  }, [dText, dCount, sep, custom, number, numFmt, trailing, t]);

  const bytes = useMemo(() => new Blob([out]).size, [out]);

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} label={t.text} openLabel={t.openFile} placeholder={t.placeholder} />
      <Controls>
        <NumberField label={t.times} value={count} onChange={setCount} min={1} max={1_000_000} className="w-36" />
        <Select
          label={t.separator}
          value={sep}
          onChange={setSep}
          containerClassName="w-44"
          options={[
            { value: "newline", label: t.sNewline },
            { value: "space", label: t.sSpace },
            { value: "none", label: t.sNone },
            { value: "comma", label: t.sComma },
            { value: "commaSpace", label: t.sCommaSpace },
            { value: "blank", label: t.sBlank },
            { value: "tab", label: t.sTab },
            { value: "custom", label: t.sCustom },
          ]}
        />
        {sep === "custom" && (
          <Field label={t.custom} hint={t.customHint} className="w-40">
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" className="font-mono" aria-label={t.custom} />
          </Field>
        )}
        <Check label={t.number} v={number} set={setNumber} />
        {number && (
          <Field label={t.numFmt} hint={t.numHint} className="w-32">
            <Input value={numFmt} onChange={(e) => setNumFmt(e.target.value)} dir="ltr" className="font-mono" aria-label={t.numFmt} />
          </Field>
        )}
        <Check label={t.trailing} v={trailing} set={setTrailing} />
      </Controls>
      <ErrorText msg={err} />
      {out && (
        <>
          <MiniStats
            items={[
              [t.copies, Math.floor(count ?? 0).toLocaleString()],
              [t.chars, [...out].length > 1_000_000 ? out.length.toLocaleString() : [...out].length.toLocaleString()],
              [t.size, formatBytes(bytes)],
            ]}
          />
          {out.length > 2_000_000 ? (
            <>
              <Output value={out.slice(0, 200_000) + "\n..."} c={c} label={t.previewTrunc} rows={12} mono={false} />
              <div className="flex flex-wrap items-center gap-3">
                <DownloadButton data={out} filename="repeated.txt" c={c} variant="primary" size="md" />
                <p className="text-xs text-text-tertiary">{t.bigNote}</p>
              </div>
            </>
          ) : (
            <Output value={out} c={c} label={c.output} filename="repeated.txt" rows={12} mono={false} />
          )}
        </>
      )}
    </div>
  );
}
