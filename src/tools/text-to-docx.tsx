"use client";
import { useState } from "react";
import { FileCheck } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Controls, ErrorText, FileResult, Segmented, baseName, type ToolProps } from "./kit";
import { DEFAULT_DOC, buildDocx, type DocOptions } from "./_docs/md-docx";
import { DocOptionsPanel } from "./_docs/DocOptionsPanel";
import { TextInput } from "./_docs/TextInput";

const SAMPLE = `Meeting notes - 4 December

Attendees: Sara, Tom, Priya

We agreed to move the launch to the second week of January.
Tom will update the timeline and share it on Friday.

Open questions:
- Do we need a second review round?
- Who owns the press release?
`;

export default function TextToDocx({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  const [mode, setMode] = useState<"text" | "markdown">("text");
  const [breaks, setBreaks] = useState<"line" | "paragraph">("line");
  const [o, setO] = useState<DocOptions>({ ...DEFAULT_DOC, accent: "000000", paragraphSpacing: 8 });
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      setBlob(await buildDocx(text, mode, o, breaks));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };
  const update = (p: Partial<DocOptions>) => (setO((x) => ({ ...x, ...p })), setBlob(null));
  const name = `${file ? baseName(file) : "document"}.docx`;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.inputType}
          showLabel
          value={mode}
          onChange={(v) => (setMode(v), setBlob(null))}
          options={[
            { value: "text", label: t.plain },
            { value: "markdown", label: "Markdown" },
          ]}
        />
        {mode === "text" && (
          <Segmented
            label={t.singleBreaks}
            showLabel
            value={breaks}
            onChange={(v) => (setBreaks(v), setBlob(null))}
            options={[
              { value: "line", label: t.breakLine },
              { value: "paragraph", label: t.breakPara },
            ]}
          />
        )}
      </Controls>
      <DocOptionsPanel o={o} set={update} t={t} c={c} markdown={false} />
      <TextInput
        id="t2d-in"
        value={text}
        onChange={(s) => (setText(s), setBlob(null))}
        onFile={(n) => (setFile(n), /\.(md|markdown)$/i.test(n) && setMode("markdown"))}
        accept=".txt,.md,.markdown,.text,.log,.csv,text/plain,text/markdown"
        t={t}
        c={c}
        label={t.inLabel}
        sample={SAMPLE}
        placeholder={t.placeholder}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim()} onClick={run}>
          <FileCheck size={16} aria-hidden="true" />
          {t.create}
        </Button>
        <span className="text-xs text-text-tertiary">{t.opensIn}</span>
      </div>
      <ErrorText msg={err} />
      <FileResult c={c} blob={blob} filename={name} />
    </div>
  );
}
