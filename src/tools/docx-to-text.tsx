"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Controls, ErrorText, Output, Stat, Stats, baseName, type ToolProps } from "./kit";
import { docxToRawText } from "./_docs/docx-read";
import { DocxPicker } from "./_docs/DocxPicker";

export default function DocxToText({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [collapse, setCollapse] = useState(true);
  const [trimLines, setTrimLines] = useState(true);
  const [crlf, setCrlf] = useState(false);

  useEffect(() => {
    setRaw("");
    setErr("");
    if (!file) return;
    let live = true;
    setBusy(true);
    file
      .arrayBuffer()
      .then(docxToRawText)
      .then((s) => live && setRaw(s))
      .catch(() => live && setErr(t.failed))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file, t]);

  const text = useMemo(() => {
    // mammoth separates paragraphs with a blank line.
    let s = raw.replace(/\r\n?/g, "\n");
    if (trimLines) s = s.split("\n").map((l) => l.replace(/[ \t\u00a0]+$/g, "")).join("\n");
    if (collapse) s = s.replace(/\n{2,}/g, "\n");
    s = s.trim() + (s.trim() ? "\n" : "");
    return crlf ? s.replace(/\n/g, "\r\n") : s;
  }, [raw, collapse, trimLines, crlf]);

  const words = useMemo(() => (text.match(/\S+/g) ?? []).length, [text]);
  return (
    <div className="space-y-4">
      <DocxPicker file={file} onFile={setFile} c={c} hint={t.hint} />
      <Controls>
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <Check label={t.trimLines} v={trimLines} set={setTrimLines} />
        <Check label={t.crlf} v={crlf} set={setCrlf} />
      </Controls>
      {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {file && !busy && !err && (
        <>
          <Stats>
            <Stat label={t.words} value={words.toLocaleString()} />
            <Stat label={t.chars} value={text.replace(/\r/g, "").length.toLocaleString()} />
            <Stat label={t.paragraphs} value={(text.match(/[^\n]+/g) ?? []).length.toLocaleString()} />
          </Stats>
          <Output value={text} c={c} label={t.outLabel} filename={`${baseName(file.name)}.txt`} rows={18} mono={false} />
          {!text.trim() && <p className="text-sm text-text-tertiary">{t.empty}</p>}
        </>
      )}
    </div>
  );
}
