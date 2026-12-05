"use client";
// "Input as" / "Output as" pickers for codecs that work on bytes.
import { Select } from "@/components/ui/Select";

export type ByteFormat = "text" | "hex" | "base64";

export function ByteFormatSelect({ t, label, value, onChange, base64 = false }: { t: Record<string, string>; label: string; value: ByteFormat; onChange: (v: ByteFormat) => void; base64?: boolean }) {
  return (
    <Select
      label={label}
      containerClassName="w-40"
      value={value}
      onChange={(v) => onChange(v as ByteFormat)}
      options={[
        { value: "text", label: t.asText },
        { value: "hex", label: t.asHex },
        ...(base64 ? [{ value: "base64", label: t.asBase64 }] : []),
      ]}
    />
  );
}
