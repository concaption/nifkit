"use client";
// Preview of the pasted SVG, drawn through <img> so any script inside it never runs.
import { useEffect, useState } from "react";
import { Panel } from "../kit";

export function SvgPreview({ svg, label }: { svg: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!/<svg[\s>]/i.test(svg)) return setUrl(null);
    const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg]);
  if (!url) return null;
  return (
    <Panel className="flex flex-wrap items-center gap-4">
      <span className="text-sm font-medium text-text-primary">{label}</span>
      {[24, 48, 96].map((s) => (
        <span key={s} className="grid place-items-center rounded-lg border border-border bg-surface-section p-2 text-text-primary" style={{ width: s + 18, height: s + 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" width={s} height={s} className="max-h-full max-w-full object-contain" />
        </span>
      ))}
    </Panel>
  );
}
