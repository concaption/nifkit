"use client";
// Export block for every diagram: SVG, PNG/JPG/WebP at 1-4x, Copy image (kit ExportPanel), embed-ready SVG code,
// an optional Copy share link (data in the URL hash) and an optional Print / PDF (the browser's print dialog).
import { useState } from "react";
import { Check as CheckIcon, Link2, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { copyText, ExportPanel, type Common, type ExportCode } from "../kit";

/** Print an SVG on its own page (the user picks "Save as PDF" in the print dialog). */
export function printSvg(svg: string, title: string, landscape = true) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const safeTitle = title.replace(/[<>&]/g, "");
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>@page{size:${landscape ? "landscape" : "portrait"};margin:10mm}html,body{margin:0}svg{width:100%;height:auto;max-height:100vh;display:block}</style></head><body>${svg}</body></html>`,
  );
  doc.close();
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 1000);
  };
  window.setTimeout(go, 150);
}

/** Make a standalone SVG embed-ready: responsive width, keeps the viewBox, adds the XML namespace. */
export function embedSvg(svg: string): string {
  return svg.replace(/<svg\b([^>]*?)\swidth="[\d.]+"\sheight="[\d.]+"/, '<svg$1 width="100%" style="max-width:100%;height:auto"');
}

export function DiagramExport({
  c,
  name,
  svg,
  size,
  onSizeChange,
  code,
  share,
  print,
  jpgBackground = "#ffffff",
}: {
  c: Common;
  /** File name without extension. */
  name: string;
  /** The finished SVG (with width, height and viewBox). */
  svg: () => string;
  size: readonly [number, number];
  onSizeChange?: (v: [number, number]) => void;
  /** Extra code outputs; an "Embed SVG" entry is always added first. */
  code?: ExportCode[];
  share?: { label: string; done: string; url: () => Promise<string> };
  print?: { label: string; title: string; landscape?: boolean };
  jpgBackground?: string;
}) {
  const [copied, setCopied] = useState(false);
  const embed = embedSvg(svg());
  return (
    <div className="space-y-2">
      <ExportPanel c={c} name={name} size={size} onSizeChange={onSizeChange} svg={() => svg()} formats={["png", "svg", "jpg", "webp"]} jpgBackground={jpgBackground} code={[{ id: "embed", label: "SVG", code: embed, filename: `${name}.svg` }, ...(code ?? [])]} />
      {(share || print) && (
        <div className="flex flex-wrap gap-1.5">
          {share && (
            <Button
              variant="secondary"
              size="sm"
              className="min-w-[calc(50%-3px)] flex-1 gap-1.5"
              onClick={async () => {
                await copyText(await share.url());
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? <CheckIcon size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
              {copied ? share.done : share.label}
            </Button>
          )}
          {print && (
            <Button variant="secondary" size="sm" className="min-w-[calc(50%-3px)] flex-1 gap-1.5" onClick={() => printSvg(svg(), print.title, print.landscape)}>
              <Print size={15} aria-hidden="true" />
              {print.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
