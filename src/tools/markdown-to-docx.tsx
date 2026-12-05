"use client";
import { useEffect, useState } from "react";
import { FileCheck } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileResult, PaneHeader, baseName, type ToolProps } from "./kit";
import { DEFAULT_DOC, buildDocx, type DocOptions } from "./_docs/md-docx";
import { DocOptionsPanel } from "./_docs/DocOptionsPanel";
import { TextInput } from "./_docs/TextInput";

const SAMPLE = `# Project Kickoff

A short brief for the **website redesign**, shared with the whole team.

## Goals

1. Faster pages on mobile
2. A clearer pricing page
3. Fewer support tickets about billing

## Timeline

| Phase | Owner | Due |
|---|---|:---:|
| Research | Priya | 15 Jan |
| Design | Tom | 2 Feb |
| Build | Sara | 1 Mar |

## Notes

- Keep the current colours
  - Darken the footer
- [x] Budget approved
- [ ] Hosting decided

> Ship small, ship often.

\`\`\`js
const launch = new Date("2027-03-01");
\`\`\`

Read the [style guide](https://example.com/style) before starting.
`;

function previewHtml(body: string, o: DocOptions) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font-family:"${o.font}",Calibri,Arial,sans-serif;font-size:${o.size}pt;line-height:${o.lineSpacing * 1.2};color:#222;margin:24px;background:#fff}
  h1,h2,h3,h4,h5,h6{font-family:"${o.headingFont}",Calibri,Arial,sans-serif;color:#${o.accent};margin:1em 0 .4em}
  h1{font-size:2em}h2{font-size:1.6em}h3{font-size:1.3em}
  p{margin:0 0 ${o.paragraphSpacing}pt}${o.justify ? "p{text-align:justify}" : ""}
  table{border-collapse:collapse;width:100%;margin:0 0 1em}td,th{border:1px solid #bfbfbf;padding:4px 7px}th{background:#f2f2f2}
  pre{background:#f4f4f4;padding:8px 10px;font-family:"${o.codeFont}",monospace;font-size:.9em;white-space:pre-wrap}
  code{font-family:"${o.codeFont}",monospace;background:#f2f2f2}
  blockquote{border-left:3px solid #bfbfbf;margin:0 0 1em;padding-left:12px;color:#444}
  a{color:#0563c1}img{max-width:100%}hr{border:0;border-bottom:1px solid #bfbfbf}
  </style></head><body>${body}</body></html>`;
}

export default function MarkdownToDocx({ t, c }: ToolProps) {
  const [md, setMd] = useState("");
  const [file, setFile] = useState("");
  const [o, setO] = useState<DocOptions>({ ...DEFAULT_DOC, font: "Calibri", headingFont: "Calibri" });
  const [html, setHtml] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      if (!md.trim()) return setHtml("");
      const { marked } = await import("marked");
      const out = await marked.parse(md, { gfm: true });
      if (live) setHtml(out);
    }, 200);
    return () => ((live = false), clearTimeout(id));
  }, [md]);

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      setBlob(await buildDocx(md, "markdown", o));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };
  const update = (p: Partial<DocOptions>) => (setO((x) => ({ ...x, ...p })), setBlob(null));

  return (
    <div className="space-y-4">
      <DocOptionsPanel o={o} set={update} t={t} c={c} markdown />
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput id="md2d-in" value={md} onChange={(s) => (setMd(s), setBlob(null))} onFile={setFile} accept=".md,.markdown,.txt,text/markdown,text/plain" t={t} c={c} label="Markdown" sample={SAMPLE} placeholder={t.placeholder} />
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          {/* Sandboxed with no permissions: scripts in pasted Markdown never run. */}
          <iframe title={t.preview} sandbox="" srcDoc={previewHtml(html, o)} className="h-[420px] w-full rounded-xl border border-border bg-white" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!md.trim()} onClick={run}>
          <FileCheck size={16} aria-hidden="true" />
          {t.create}
        </Button>
        <span className="text-xs text-text-tertiary">{t.imagesNote}</span>
      </div>
      <ErrorText msg={err} />
      <FileResult c={c} blob={blob} filename={`${file ? baseName(file) : "document"}.docx`} />
    </div>
  );
}
