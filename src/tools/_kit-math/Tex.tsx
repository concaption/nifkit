"use client";
// Pretty math with KaTeX (MIT), loaded on first use. Falls back to plain text while loading. Shared by kit-math tools.
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Katex = typeof import("katex").default;
let kP: Promise<Katex> | null = null;
function loadKatex() {
  if (!kP)
    kP = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([k]) => (k as { default: Katex }).default ?? (k as unknown as Katex));
  return kP;
}

const cache = new Map<string, string>();

export function Tex({ tex, fallback, display = false, className }: { tex?: string; fallback: string; display?: boolean; className?: string }) {
  const key = (display ? "D" : "I") + (tex ?? "");
  const [html, setHtml] = useState<string | null>(() => (tex ? (cache.get(key) ?? null) : null));
  useEffect(() => {
    if (!tex) {
      setHtml(null);
      return;
    }
    const hit = cache.get(key);
    if (hit) {
      setHtml(hit);
      return;
    }
    let live = true;
    loadKatex()
      .then((k) => {
        // mathjs writes unknown functions right after \cdot ("\cdoterf"), which KaTeX cannot read.
        const src = tex.replace(/\\(cdot|times|approx)(?=[a-zA-Z])/g, "\\$1 ");
        const out = k.renderToString(src, { throwOnError: false, displayMode: display, output: "html", strict: "ignore" });
        if (cache.size > 500) cache.clear();
        cache.set(key, out);
        if (live) setHtml(out);
      })
      .catch(() => live && setHtml(null));
    return () => {
      live = false;
    };
  }, [tex, key, display]);
  if (!html) return <span className={cn("font-mono", className)} dir="ltr">{fallback}</span>;
  return <span className={cn("max-w-full overflow-x-auto", className)} dir="ltr" aria-label={fallback} role="math" dangerouslySetInnerHTML={{ __html: html }} />;
}
