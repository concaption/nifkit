"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CopyButton, DownloadButton, ErrorText, FileDrop, Segmented, baseName, formatBytes, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { imagePart, sampleScreenshot } from "./_tk-ai/image";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";

type Fw = "css" | "tailwind";
type View = "desktop" | "mobile";
const TAILWIND_CDN = "https://cdn.tailwindcss.com/3.4.17";

const SYSTEM: Record<Fw, string> = {
  css: "You turn a screenshot of a web page or component into one self-contained HTML file with a <style> block. Match the layout, spacing, colours, fonts and text as closely as you can. Use semantic HTML, flexbox or grid, and make it responsive. No JavaScript, no external assets: use plain shapes or inline SVG for icons and placeholder blocks for photos. Reply with only the HTML, no explanation and no code fences.",
  tailwind: `You turn a screenshot of a web page or component into one self-contained HTML file styled with Tailwind CSS classes. Include <script src="${TAILWIND_CDN}"></script> in the head. Match the layout, spacing, colours, fonts and text closely, responsive, semantic HTML, no other JavaScript, no external assets: inline SVG for icons and placeholder blocks for photos. Reply with only the HTML, no explanation and no code fences.`,
};

const clean = (s: string) => s.replace(/^\s*```(?:html)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();

export default function ScreenshotToHtml({ t, c }: ToolProps) {
  const ai = useAi({ device: false });
  const run = useRunner(t);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [fw, setFw] = useState<Fw>("css");
  const [code, setCode] = useState("");
  const [shown, setShown] = useState("");
  const [fix, setFix] = useState("");
  const [view, setView] = useState<View>("desktop");
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  // Refresh the preview after streaming ends or the user pauses typing.
  useEffect(() => {
    if (run.busy) return;
    const id = setTimeout(() => setShown(code), 400);
    return () => clearTimeout(id);
  }, [code, run.busy]);

  async function go(refine?: string) {
    if (!file) return;
    const part = await imagePart(file).catch(() => null);
    if (!part) return run.setErr(t.gErrTooBig);
    const prompt = refine && code ? `Here is the current HTML:\n\n${code}\n\nChange it: ${refine}\nReply with the full updated HTML only.` : "Recreate this screenshot as HTML.";
    const r = await run.go((signal) => ai.run({ system: SYSTEM[fw], prompt, parts: [part], temperature: 0.2, signal, onText: (s) => setCode(clean(s)) }));
    if (r != null) {
      setCode(clean(r));
      if (refine) setFix("");
    }
  }
  const ref = useCtrlEnter(() => go());

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      {!file ? (
        <FileDrop accept="image/png,image/jpeg,image/webp" onFiles={(f) => setFile(f[0])} c={c} sample={async () => [await sampleScreenshot()]} sampleLabel={c.trySample} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {url && <img src={url} alt="" className="h-16 w-24 rounded-lg border border-border bg-surface-section object-cover" />}
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate text-text-primary" dir="auto">
              {file.name}
            </p>
            <p className="text-xs text-text-tertiary">{formatBytes(file.size)}</p>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={() => setFile(null)} disabled={run.busy}>
            {c.change}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Segmented
          label={t.output}
          showLabel
          value={fw}
          onChange={setFw}
          options={[
            { value: "css", label: "HTML + CSS" },
            { value: "tailwind", label: "Tailwind" },
          ]}
        />
      </div>
      <RunBar ai={ai} t={t} label={code ? t.again : t.convert} busy={run.busy} disabled={!file} onRun={() => go()} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {code && (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="sh-code" className="text-sm font-medium text-text-primary">
                {t.code}
              </label>
              <div className="flex gap-2">
                <DownloadButton data={code} filename={`${file ? baseName(file.name) : "page"}.html`} type="text/html;charset=utf-8" c={c} />
                <CopyButton text={code} c={c} />
              </div>
            </div>
            <textarea id="sh-code" className="code-field h-[28rem] resize-y text-[12.5px] leading-5" dir="ltr" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} readOnly={run.busy} />
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (fix.trim()) go(fix.trim());
              }}
            >
              <div className="min-w-0 flex-1 basis-56">
                <Input label={t.refine} value={fix} onChange={(e) => setFix(e.target.value)} placeholder={t.refinePh} dir="auto" disabled={run.busy} />
              </div>
              <Button type="submit" variant="secondary" disabled={!fix.trim() || run.busy || !ai.ready}>
                {t.apply}
              </Button>
            </form>
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-text-primary">{t.preview}</span>
              <Segmented
                size="sm"
                label={t.preview}
                value={view}
                onChange={setView}
                options={[
                  { value: "desktop", label: t.desktop },
                  { value: "mobile", label: t.mobile },
                ]}
              />
            </div>
            <div className="overflow-auto rounded-xl border border-border bg-white">
              <iframe
                title={t.preview}
                sandbox={fw === "tailwind" ? "allow-scripts" : ""}
                srcDoc={shown}
                className="mx-auto block h-[28rem] border-0 bg-white"
                style={{ width: view === "mobile" ? 390 : "100%" }}
              />
            </div>
            <p className="text-xs text-text-tertiary">{fw === "tailwind" ? t.previewTw : t.previewNote}</p>
          </div>
        </div>
      )}
    </div>
  );
}
