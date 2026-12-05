"use client";
// Text <-> numbers in a radix (hex, binary, octal, decimal). Used by hex-encoder, hex-decoder,
// binary-converter, ascii-converter and octal-converter.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Check, Field, Segmented, download, fmt, type ToolProps } from "../kit";
import { encodeNumbers, numbersToText, parseNumbers, type Sep, type Unit } from "./bytes";
import { TwoPane, useDeferredText } from "./ui";

const CHUNK: Record<number, number | undefined> = { 16: 2, 2: 8, 8: 3 };
const EXT: Record<number, string> = { 16: "hex", 2: "bin", 8: "oct", 10: "dec" };

export default function ByteCodec({
  t,
  c,
  radix,
  initialMode = "enc",
  twoWay = true,
  prefixes = [],
  sample = "",
}: ToolProps & { radix: 2 | 8 | 10 | 16; initialMode?: "enc" | "dec"; twoWay?: boolean; prefixes?: string[]; sample?: string }) {
  const [mode, setMode] = useState<"enc" | "dec">(initialMode);
  const [unit, setUnit] = useState<Unit>("bytes");
  const [sep, setSep] = useState<Sep>("space");
  const [upper, setUpper] = useState(false);
  const [prefix, setPrefix] = useState("");
  const [input, setInput] = useState(sample);
  const deferred = useDeferredText(input);

  let output = "";
  let error: string | null = null;
  let note: string | null = null;
  let bytes: Uint8Array | undefined;
  if (deferred) {
    if (mode === "enc") {
      output = encodeNumbers(deferred, { radix, unit, sep, upper, prefix, pad: true });
    } else {
      try {
        const nums = parseNumbers(deferred, radix, unit === "bytes" ? CHUNK[radix] : undefined);
        const r = numbersToText(nums, unit);
        output = r.text;
        bytes = r.bytes;
        if (!r.ok) note = unit === "bytes" ? t.notUtf8 : t.badCodePoint;
      } catch (e) {
        error = e instanceof RangeError ? t.tooBig : fmt(t.invalid, { token: e instanceof Error ? e.message.slice(0, 40) : "" });
      }
    }
  }

  const label = t.encoded;
  return (
    <TwoPane
      c={c}
      input={input}
      setInput={setInput}
      output={output}
      error={error}
      warn={note}
      inputLabel={mode === "enc" ? t.text : label}
      outputLabel={mode === "enc" ? label : t.text}
      placeholder={mode === "enc" ? t.placeholderText : t.placeholderCode}
      outName={mode === "enc" ? `encoded.${EXT[radix]}.txt` : "decoded.txt"}
      ltr={mode === "enc" ? "out" : "in"}
      outputExtra={
        mode === "dec" && bytes && bytes.length > 0 && !error && note ? (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(new Blob([bytes as BlobPart], { type: "application/octet-stream" }), "decoded.bin")}>
            <Download size={15} aria-hidden="true" />
            {t.downloadBin}
          </Button>
        ) : null
      }
      controls={
        <>
          {twoWay && (
            <Field label={t.direction}>
              <Segmented value={mode} onChange={(m) => { if (!error) setInput(output); setMode(m); }} options={[{ value: "enc", label: c.encode }, { value: "dec", label: c.decode }]} label={t.direction} />
            </Field>
          )}
          <Field label={t.unit}>
            <Segmented value={unit} onChange={setUnit} options={[{ value: "bytes", label: t.bytes }, { value: "codepoints", label: t.codepoints }]} label={t.unit} />
          </Field>
          {mode === "enc" && (
            <>
              <Select
                label={t.separator}
                size="md"
                containerClassName="w-36"
                value={sep}
                onChange={(v) => setSep(v as Sep)}
                options={[
                  { value: "space", label: t.sepSpace },
                  { value: "comma", label: t.sepComma },
                  { value: "newline", label: t.sepNewline },
                  ...(radix === 10 ? [] : [{ value: "none", label: t.sepNone }]),
                ]}
              />
              {prefixes.length > 0 && (
                <Select
                  label={t.prefix}
                  size="md"
                  containerClassName="w-32"
                  value={prefix}
                  onChange={setPrefix}
                  options={[{ value: "", label: t.prefixNone }, ...prefixes.map((p) => ({ value: p, label: p }))]}
                />
              )}
              {radix === 16 && <Check label={t.uppercase} v={upper} set={setUpper} />}
            </>
          )}
        </>
      }
    />
  );
}
