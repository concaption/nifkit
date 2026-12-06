"use client";
// Searchable IANA time zone picker with the current UTC offset, for the sky-calendar tools.
import { useMemo } from "react";
import { Select } from "@/components/ui/Select";
import { allZones, offsetLabel } from "../_faith/zone";

export function ZoneSelect({ value, onChange, label, search }: { value: string; onChange: (tz: string) => void; label: string; search: string }) {
  const options = useMemo(() => {
    const now = Date.now();
    const list = allZones();
    if (!list.includes(value)) list.unshift(value);
    return list.map((z) => ({ value: z, label: z.replace(/_/g, " "), description: offsetLabel(now, z) }));
  }, [value]);
  return <Select label={label} value={value} onChange={onChange} options={options} searchable searchPlaceholder={search} panelMinWidth={280} />;
}
