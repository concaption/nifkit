"use client";
// Shared result panel for favicon-generator and text-favicon.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { DownloadButton, formatBytes, type Common } from "../kit";
import { CodeOut } from "./ui";
import { buildFaviconSet, faviconHtml, zipFiles, type FaviconFile, type Painter } from "./b-ico";
import { saveBlob } from "./b-img";

export function FaviconResult({ painter, deps, t, c, appName, themeColor, svg }: { painter: Painter | null; deps: unknown[]; t: Record<string, string>; c: Common; appName: string; themeColor: string; svg?: string }) {
  const [files, setFiles] = useState<FaviconFile[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!painter) return setFiles([]);
    let live = true;
    const id = setTimeout(async () => {
      const fs = await buildFaviconSet(painter, { appName: appName || "App", themeColor, svg });
      if (live) setFiles(fs);
    }, 120);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, appName, themeColor, svg]);

  useEffect(() => {
    const u: Record<string, string> = {};
    for (const f of files) if (f.size) u[f.name] = URL.createObjectURL(f.blob);
    setUrls(u);
    return () => Object.values(u).forEach((x) => URL.revokeObjectURL(x));
  }, [files]);

  if (!painter) return null;
  const html = faviconHtml(themeColor, !!svg);
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-text-primary">{t.preview}</h2>
          <Button
            type="button"
            className="gap-1.5"
            isLoading={busy}
            disabled={!files.length}
            onClick={async () => {
              setBusy(true);
              try {
                const z = await zipFiles(files, "favicons.zip");
                saveBlob(z.blob, z.name);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={15} aria-hidden="true" />
            {c.downloadAll}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-0 max-w-full items-center gap-2 rounded-t-xl border border-b-0 border-border bg-surface-section px-3 py-2">
            {urls["favicon-32x32.png"] && <img src={urls["favicon-32x32.png"]} alt="" width={16} height={16} />}
            <span className="truncate text-xs text-text-secondary">{appName || "App"}</span>
          </div>
          <div className="rounded-xl bg-[#1f1f1f] p-2">{urls["favicon-32x32.png"] && <img src={urls["favicon-32x32.png"]} alt="" width={16} height={16} />}</div>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          {files
            .filter((f) => f.size)
            .map((f) => (
              <div key={f.name} className="flex flex-col items-center gap-1">
                {urls[f.name] && <img src={urls[f.name]} alt={f.name} style={{ width: Math.min(f.size!, 96), height: Math.min(f.size!, 96), imageRendering: f.size! <= 48 ? "pixelated" : "auto" }} className="rounded-md border border-border" />}
                <span className="text-xs tabular-nums text-text-tertiary">{f.size}px</span>
              </div>
            ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.files}</h2>
          <ul className="divide-y divide-border">
            {files.map((f) => (
              <li key={f.name} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate font-mono text-[13px] text-text-primary" dir="ltr">
                  {f.name} <span className="text-text-tertiary">{formatBytes(f.blob.size)}</span>
                </span>
                <DownloadButton data={f.blob} filename={f.name} c={c} />
              </li>
            ))}
          </ul>
        </div>
        <div className="panel space-y-2">
          <CodeOut code={html} c={c} label={t.html} />
          <p className="text-xs text-text-tertiary">{t.htmlHint}</p>
        </div>
      </div>
    </div>
  );
}
