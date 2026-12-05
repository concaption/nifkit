"use client";
import { useEffect, useState } from "react";
import { renderMarkdown, type RenderOpts } from "./md";

/** Rendered (sanitized) HTML for a Markdown string; re-renders shortly after edits. */
export function useMarkdown(src: string, o: RenderOpts = {}) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(o);
  useEffect(() => {
    let live = true;
    const id = setTimeout(
      () => {
        renderMarkdown(src, o)
          .then((h) => {
            if (live) {
              setHtml(h);
              setError(null);
            }
          })
          .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
      },
      src.length > 50_000 ? 250 : 30,
    );
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key]);
  return { html, error };
}
