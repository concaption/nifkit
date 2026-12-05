"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, DownloadButton, FileDrop, Segmented, fmt, type ToolProps } from "./kit";
import { dominantColors, hex, readableOn, rgbToHsl, scale, type RGB } from "./_design/color";
import { CodeOut, canvasBlob, imageData, useObjectUrl } from "./_design/ui";
import { samplePhoto } from "./_design/sample";

type Out = "css" | "scss" | "tailwind" | "json";
type Sort = "share" | "light" | "hue";

export default function ImagePalette({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [k, setK] = useState(6);
  const [sort, setSort] = useState<Sort>("share");
  const [out, setOut] = useState<Out>("css");
  const [prefix, setPrefix] = useState("color");
  const [withScale, setWithScale] = useState(false);
  const [cols, setCols] = useState<{ color: RGB; share: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [strip, setStrip] = useState<Blob | null>(null);
  const url = useObjectUrl(file);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    const id = setTimeout(async () => {
      try {
        const d = await imageData(file, 220);
        if (live) setCols(dominantColors(d.data.data, k, 7));
      } finally {
        if (live) setBusy(false);
      }
    }, 30);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [file, k]);

  const sorted = useMemo(() => {
    const l = [...cols];
    if (sort === "light") l.sort((a, b) => rgbToHsl(b.color).l - rgbToHsl(a.color).l);
    if (sort === "hue") l.sort((a, b) => rgbToHsl(a.color).h - rgbToHsl(b.color).h);
    return l;
  }, [cols, sort]);
  const p = (prefix.trim() || "color").replace(/[^a-zA-Z0-9_-]/g, "-");
  const entries: [string, string][] = sorted.flatMap((x, i) => {
    const base: [string, string] = [`${p}-${i + 1}`, hex(x.color)];
    return withScale ? [base, ...scale(x.color).map((s) => [`${p}-${i + 1}-${s.step}`, hex(s.color)] as [string, string])] : [base];
  });
  const code =
    out === "css"
      ? `:root {\n${entries.map(([k2, v]) => `  --${k2}: ${v};`).join("\n")}\n}`
      : out === "scss"
        ? entries.map(([k2, v]) => `$${k2}: ${v};`).join("\n")
        : out === "json"
          ? JSON.stringify(Object.fromEntries(entries), null, 2)
          : `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n${sorted
              .map((x, i) =>
                withScale
                  ? `        "${p}-${i + 1}": {\n${scale(x.color).map((s) => `          ${s.step}: "${hex(s.color)}",`).join("\n")}\n          DEFAULT: "${hex(x.color)}",\n        },`
                  : `        "${p}-${i + 1}": "${hex(x.color)}",`,
              )
              .join("\n")}\n      },\n    },\n  },\n};`;
  const ext = { css: "css", scss: "scss", tailwind: "js", json: "json" }[out];

  useEffect(() => {
    if (!sorted.length) return setStrip(null);
    const cv = document.createElement("canvas");
    cv.width = 200 * sorted.length;
    cv.height = 260;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    sorted.forEach((x, i) => {
      ctx.fillStyle = hex(x.color);
      ctx.fillRect(i * 200, 0, 200, 200);
      ctx.fillStyle = "#111111";
      ctx.font = "600 22px ui-monospace, monospace";
      ctx.fillText(hex(x.color).toUpperCase(), i * 200 + 18, 240);
    });
    canvasBlob(cv).then(setStrip).catch(() => setStrip(null));
  }, [sorted]);

  return (
    <div className="space-y-4">
      {!file ? (
        <>
          <FileDrop accept="image/*" c={c} hint={t.dropHint} onFiles={(fs) => setFile(fs[0])} sample={async () => [await samplePhoto()]} sampleLabel={t.trySample} />
        </>
      ) : (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <div className="min-w-48 flex-1">
              <Slider label={t.count} value={k} onChange={setK} min={2} max={12} showValue thumbLabel={t.count} />
            </div>
            <Select label={t.sort} value={sort} onChange={(v) => setSort(v as Sort)} containerClassName="w-44" options={[{ value: "share", label: t.byShare }, { value: "light", label: t.byLight }, { value: "hue", label: t.byHue }]} />
            <div className="w-40">
              <Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} dir="ltr" />
            </div>
            <Check label={t.withScale} v={withScale} set={setWithScale} />
            <Button type="button" variant="secondary" onClick={() => (setFile(null), setCols([]))}>
              {c.change}
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="min-w-0 space-y-3">
              {url && <img src={url} alt={file.name} className="max-h-80 w-full rounded-2xl border border-border object-contain" />}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {sorted.map((x, i) => (
                  <div key={i} className="flex h-24 flex-col justify-end rounded-xl border border-border p-2 font-mono text-xs" style={{ background: hex(x.color), color: readableOn(x.color) }} dir="ltr">
                    <span className="font-semibold">--{p}-{i + 1}</span>
                    <span>
                      {hex(x.color)} · {Math.round(x.share * 100)}%
                    </span>
                  </div>
                ))}
              </div>
              <DownloadButton data={strip} filename={`${file.name.replace(/\.[^.]+$/, "")}-palette.png`} c={c} label={t.downloadPng} />
            </div>
            <div className="min-w-0 space-y-3">
              <Segmented<Out> label={t.export} value={out} onChange={setOut} options={[{ value: "css", label: "CSS" }, { value: "scss", label: "SCSS" }, { value: "tailwind", label: "Tailwind" }, { value: "json", label: "JSON" }]} />
              <CodeOut code={busy && !cols.length ? "" : code} c={c} label={busy ? c.processing : fmt(t.codeLabel, { n: entries.length })} filename={`palette.${ext}`} maxH="max-h-[480px]" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
