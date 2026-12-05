"use client";
import { useState } from "react";
import { Output, baseName, formatBytes, type ToolProps } from "./kit";
import { Chips, IMAGE_ACCEPT, ImageDrop } from "./_image/ui";
import { usePasteImages } from "./_image/hooks";

export default function ImageToBase64({ t, c }: ToolProps) {
  const [data, setData] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fmt, setFmt] = useState("uri");
  const take = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    const r = new FileReader();
    r.onload = () => setData(String(r.result));
    r.readAsDataURL(f);
  };
  usePasteImages(take);
  const raw = data.split(",")[1] ?? "";
  const out = !data ? "" : fmt === "uri" ? data : fmt === "raw" ? raw : fmt === "img" ? `<img src="${data}" alt="" />` : fmt === "md" ? `![](${data})` : `background-image: url("${data}");`;
  return (
    <div className="space-y-4">
      <ImageDrop c={c} t={t} onFiles={take} compact={!!file} sampleSize={[240, 160]} accept={`${IMAGE_ACCEPT},image/svg+xml,image/x-icon`} />
      {file && data && (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-card p-3 shadow-xs">
          <img src={data} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-border object-contain" />
          <div className="min-w-0 text-sm text-text-secondary tabular-nums">
            <div className="truncate font-medium text-text-primary">{file.name}</div>
            {formatBytes(file.size)} → {formatBytes(out.length)}
          </div>
        </div>
      )}
      {file && data && (
        <>
          <Chips
            label={t.format}
            value={fmt}
            onChange={setFmt}
            options={[
              { value: "uri", label: t.dataUri },
              { value: "raw", label: "Base64" },
              { value: "img", label: "HTML <img>" },
              { value: "css", label: t.css },
              { value: "md", label: "Markdown" },
            ]}
          />
          <Output value={out} c={c} rows={6} filename={`${baseName(file.name)}.txt`} />
        </>
      )}
    </div>
  );
}
