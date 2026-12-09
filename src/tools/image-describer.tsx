"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { ChipGroup, CopyButton, DownloadButton, ErrorText, FileDrop, fmt, formatBytes, baseName, type ToolProps } from "./kit";
import { samplePhoto } from "./_pdf/sample";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { imagePart } from "./_tk-ai/image";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";
import { LengthBadge } from "./_tk-ai/write";

const MODES = ["alt", "caption", "detailed", "ocr", "social", "product"] as const;
type Mode = (typeof MODES)[number];
const ASK: Record<Mode, string> = {
  alt: "Write alt text for this image for a screen reader user: one sentence, at most 125 characters, describing what matters in context. Do not start with 'Image of' or 'Picture of'. Reply with only the alt text.",
  caption: "Write one short, natural caption for this image. Reply with only the caption.",
  detailed:
    "Describe this image in detail for someone who cannot see it: the subject, setting, people (without guessing identity), visible text, colours, layout and mood. Use 2 to 4 short paragraphs.",
  ocr: "Transcribe all text visible in this image exactly, keeping line breaks and reading order. Use a Markdown table only where the image shows a table. Reply with only the text.",
  social: "Write an engaging social media caption for this image (2 or 3 short sentences), then a line with 5 relevant hashtags.",
  product: "Write a product description for an online shop from this photo: a title line, then 2 or 3 sentences on what it is and its visible features. Do not invent specs you cannot see.",
};

export default function ImageDescriber({ t, c }: ToolProps) {
  const ai = useAi({ device: false });
  const run = useRunner(t);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("alt");
  const [context, setContext] = useState("");
  const [out, setOut] = useState("");
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function go() {
    if (!file) return;
    setOut("");
    const part = await imagePart(file).catch(() => null);
    if (!part) return run.setErr(t.gErrTooBig);
    const r = await run.go((signal) =>
      ai.run({
        system: `You describe images accurately. Never guess who a person is. Write in this language: ${document.documentElement.lang || "en"}.`,
        prompt: ASK[mode] + (context.trim() ? `\nContext: ${context.trim()}` : ""),
        parts: [part],
        temperature: mode === "ocr" ? 0 : 0.4,
        signal,
        onText: setOut,
      }),
    );
    if (r != null) setOut(r.trim());
  }
  const ref = useCtrlEnter(go);

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      {!file ? (
        <FileDrop
          accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/avif"
          onFiles={(f) => {
            setFile(f[0]);
            setOut("");
          }}
          c={c}
          sample={async () => [new File([await samplePhoto(1200, 800)], "landscape.jpg", { type: "image/jpeg" })]}
          sampleLabel={c.trySample}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="space-y-2">
            {url && <img src={url} alt="" className="max-h-80 w-full rounded-xl border border-border bg-surface-section object-contain" />}
            <div className="flex items-center justify-between gap-2 text-xs text-text-tertiary">
              <span className="min-w-0 truncate" dir="auto">
                {file.name} · {formatBytes(file.size)}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setFile(null)}>
                {c.change}
              </Button>
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            <ChipGroup size="sm" label={t.mode} showLabel value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: t[`m_${m}`] }))} />
            <Input label={t.context} value={context} onChange={(e) => setContext(e.target.value)} placeholder={t.contextPh} dir="auto" />
            <RunBar ai={ai} t={t} label={t.describe} busy={run.busy} onRun={go} onStop={run.stop} />
            <ErrorText msg={run.err} />
            {out && (
              <div aria-live="polite">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium text-text-primary">
                    {t[`m_${mode}`]}
                    {mode === "alt" && !run.busy && <LengthBadge n={[...out].length} l={{ good: 125, max: 150, unit: "chars" }} t={t} />}
                  </span>
                  <div className="flex gap-2">
                    <DownloadButton data={out} filename={`${baseName(file.name)}-${mode}.txt`} c={c} />
                    <CopyButton text={out} c={c} />
                  </div>
                </div>
                <textarea className="field min-h-24 resize-y text-[15px] leading-6 [field-sizing:content]" dir="auto" value={out} onChange={(e) => setOut(e.target.value)} readOnly={run.busy} aria-label={t[`m_${mode}`]} />
                {mode === "alt" && <p className="mt-1 text-xs text-text-tertiary">{fmt(t.altNote, { n: 125 })}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
