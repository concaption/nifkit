"use client";
// KaTeX (already a dependency) loaded on first use, with its stylesheet. Shows the plain-text fallback
// while it loads, so steps are readable even before (or without) the math font.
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

export function Tex({ tex, display = false, className }: { tex: string; display?: boolean; className?: string }) {
  const key = (display ? "D" : "I") + tex;
  const [html, setHtml] = useState<string | null>(() => cache.get(key) ?? null);
  useEffect(() => {
    const hit = cache.get(key);
    if (hit) return setHtml(hit);
    let live = true;
    loadKatex()
      .then((k) => {
        const out = k.renderToString(tex, { throwOnError: false, displayMode: display, output: "htmlAndMathml", strict: "ignore" });
        if (cache.size > 800) cache.clear();
        cache.set(key, out);
        if (live) setHtml(out);
      })
      .catch(() => live && setHtml(null));
    return () => {
      live = false;
    };
  }, [tex, key, display]);
  if (!html)
    return (
      <span className={cn("font-mono text-[13px]", className)} dir="ltr">
        {tex.replace(/\\(times)/g, "×").replace(/\\(t?frac|sqrt|left|right|text|,|\\ )/g, "").replace(/[{}\\]/g, "")}
      </span>
    );
  return <span className={cn("max-w-full overflow-x-auto", display ? "block" : "inline-block align-middle", className)} dir="ltr" dangerouslySetInnerHTML={{ __html: html }} />;
}
