"use client";
// Shared UI for the network pack. Reads fixed keys from `t`: lookup, via, invalidDomain, failed, answeredBy.
import type { ReactNode } from "react";
import { Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { fmt } from "../kit";

/** Domain (or URL) input + action button. The request only fires on submit. */
export function LookupBar({
  t,
  value,
  onChange,
  onSubmit,
  busy,
  label,
  placeholder = "example.com",
  children,
  service,
}: {
  t: Record<string, string>;
  value: string;
  onChange: (s: string) => void;
  onSubmit: () => void;
  busy?: boolean;
  label: string;
  placeholder?: string;
  children?: ReactNode;
  /** Text naming the public service queried. */
  service: string;
}) {
  return (
    <form
      className="panel space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[2] basis-60">
          <Input label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} dir="ltr" spellCheck={false} autoCapitalize="off" autoCorrect="off" inputMode="url" />
        </div>
        {children}
        <Button type="submit" variant="primary" isLoading={busy} disabled={!value.trim()} className="gap-1.5">
          <Search size={16} aria-hidden="true" />
          {t.lookup}
        </Button>
      </div>
      <p className="text-xs text-text-tertiary">{service}</p>
    </form>
  );
}

export function answeredBy(t: Record<string, string>, provider: string, ms: number) {
  return fmt(t.answeredBy, { p: provider, ms });
}
