"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, MoreOptions, PaneHeader, Segmented, type ToolProps } from "./kit";
import { PROSE, htmlDocument } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { MD_SAMPLE } from "./_text/samples";

export default function MarkdownToHtml({ t, c }: ToolProps) {
  const [src, setSrc] = useState(MD_SAMPLE);
  const [gfm, setGfm] = useState(true);
  const [breaks, setBreaks] = useState(false);
  const [anchors, setAnchors] = useState(true);
  const [full, setFull] = useState(false);
  const [newTab, setNewTab] = useState(false);
  const [tab, setTab] = useState<"html" | "preview">("html");
  const { html, error } = useMarkdown(src, { gfm, breaks, anchors, newTab });
  const preview = useMarkdown(src, { gfm, breaks, newTab: true }).html;
  const out = full ? htmlDocument(html, (src.match(/^#\s+(.+)$/m)?.[1] ?? "Document").trim()) : html;
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.fullDoc} v={full} set={setFull} />
        <MoreOptions c={c} className="basis-full">
          <Check label={t.gfm} v={gfm} set={setGfm} />
          <Check label={t.breaks} v={breaks} set={setBreaks} />
          <Check label={t.anchors} v={anchors} set={setAnchors} />
          <Check label={t.newTab} v={newTab} set={setNewTab} />
        </MoreOptions>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.markdown} htmlFor="md-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="md-in" className="code-field min-h-60" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} dir="auto" />
        </div>
        <div className="min-w-0">
          <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
            <Segmented
              label={c.output}
              value={tab}
              onChange={setTab}
              options={[
                { value: "html", label: "HTML" },
                { value: "preview", label: t.preview },
              ]}
            />
            <div className="flex gap-1.5">
              <DownloadButton data={out} filename={full ? "document.html" : "fragment.html"} type="text/html;charset=utf-8" c={c} />
              <CopyButton text={out} c={c} />
            </div>
          </div>
          {tab === "html" ? (
            <textarea className="code-field min-h-60 bg-surface-section" value={out} readOnly spellCheck={false} dir="ltr" aria-label="HTML" />
          ) : (
            <div className="panel min-h-60 max-h-[70vh] overflow-auto">
              <div className={PROSE} dir="auto" dangerouslySetInnerHTML={{ __html: preview }} />
            </div>
          )}
          <ErrorText msg={error} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.sanitizedNote}</p>
    </div>
  );
}
