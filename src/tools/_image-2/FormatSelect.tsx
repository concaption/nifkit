"use client";
import { Select } from "@/components/ui/Select";

export function FormatSelect({ t, value, onChange }: { t: Record<string, string>; value: string; onChange: (v: string) => void }) {
  return (
    <Select
      label={t.format}
      value={value}
      onChange={onChange}
      containerClassName="w-40"
      options={[
        { value: "keep", label: t.keepFormat },
        { value: "image/png", label: "PNG" },
        { value: "image/jpeg", label: "JPG" },
        { value: "image/webp", label: "WebP" },
      ]}
    />
  );
}
