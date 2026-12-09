"use client";
// "Continue with": after a tool makes a file, offer the tools that take that file next (merge, then
// compress; crop, then convert). Picking one hands the file over in memory (lib/handoff) and opens that
// tool, whose own file input receives it. Loaded lazily by FileResult; tool names come from the locale's
// search index, which the command palette already caches.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "@/components/icons";
import { setHandoff, toolsForFiles } from "@/lib/handoff";

let names: { locale: string; map: Record<string, string> } | null = null;

export default function ContinueWith({ blob, filename, label }: { blob: Blob; filename: string; label: string }) {
  const router = useRouter();
  const [parts] = useState<string[]>(() => (typeof window === "undefined" ? [] : window.location.pathname.split("/").filter(Boolean)));
  const locale = parts[0] ?? "en";
  const here = parts[1] ?? "";
  const [map, setMap] = useState<Record<string, string> | null>(names && names.locale === locale ? names.map : null);
  const type = blob.type;
  const slugs = useMemo(() => toolsForFiles([{ name: filename, type }]).specific.filter((s) => s !== here).slice(0, 6), [filename, type, here]);
  useEffect(() => {
    if (map || !slugs.length) return;
    let off = false;
    fetch(`/${locale}/search.json`)
      .then((r) => r.json())
      .then((j: { tools: [string, string, string][] }) => {
        const m = Object.fromEntries(j.tools.map((x) => [x[0], x[2]]));
        names = { locale, map: m };
        if (!off) setMap(m);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [locale, map, slugs.length]);
  const shown = map ? slugs.filter((s) => map[s]) : [];
  if (!shown.length) return null;
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5 border-t border-border pt-3">
      <span className="me-1 text-xs font-medium text-text-tertiary">{label}</span>
      {shown.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => {
            setHandoff({ slug: s, files: [new File([blob], filename, { type: type || undefined })] });
            router.push(`/${locale}/${s}/`);
          }}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-card px-2.5 py-1 text-xs text-text-secondary touch:min-h-10 touch:px-3.5 touch:text-sm shadow-xs transition hover:border-brand-primary hover:text-brand-primary"
        >
          {map![s]}
          <ArrowRight size={12} aria-hidden="true" className="rtl:-scale-x-100" />
        </button>
      ))}
    </div>
  );
}
