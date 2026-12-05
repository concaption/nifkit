"use client";
import { useEffect, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, Field, FileDrop, PaneHeader, Segmented, baseName, formatBytes, fmt, type ToolProps } from "./kit";
import { b64ToBytes, bytesToB64, wrap } from "./_developer/b64";
import { fromUtf8 } from "./_developer/bytes";
import { TwoPane, useDeferredText } from "./_developer/ui";

// Text helpers kept as named exports: jwt-decoder imports them.
export function b64encode(s: string, url = false) {
  return bytesToB64(new TextEncoder().encode(s), url);
}
export function b64decode(s: string) {
  let x = s.trim().replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  while (x.length % 4) x += "=";
  const bin = atob(x);
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export default function Base64({ t, c }: ToolProps) {
  const [src, setSrc] = useState<"text" | "file">("text");
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [url, setUrl] = useState(false);
  const [lineLen, setLineLen] = useState("0");
  const [input, setInput] = useState("Hello, world! Café ☕");
  const [file, setFile] = useState<File | null>(null);
  const [fileB64, setFileB64] = useState("");
  const [asDataUrl, setAsDataUrl] = useState(true);
  const [busy, setBusy] = useState(false);
  const d = useDeferredText(input);

  useEffect(() => {
    if (!file) return setFileB64("");
    let live = true;
    setBusy(true);
    file.arrayBuffer().then((buf) => {
      if (!live) return;
      setFileB64(bytesToB64(new Uint8Array(buf)));
      setBusy(false);
    });
    return () => {
      live = false;
    };
  }, [file]);

  const n = Number(lineLen);
  let output = "";
  let error: string | null = null;
  let warn: string | null = null;
  if (src === "text" && d) {
    if (mode === "enc") output = wrap(b64encode(d, url), n);
    else {
      try {
        const r = fromUtf8(b64ToBytes(d.replace(/^data:[^,]*,/, "")));
        output = r.text;
        if (!r.ok) warn = t.binaryHint;
      } catch {
        error = t.invalid;
      }
    }
  }

  const fileOut = file && fileB64 ? (asDataUrl ? `data:${file.type || "application/octet-stream"};base64,${fileB64}` : wrap(url ? fileB64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : fileB64, n)) : "";

  const lineSelect = (
    <Select
      label={t.lineLength}
      containerClassName="w-44"
      value={lineLen}
      onChange={setLineLen}
      options={[
        { value: "0", label: t.noWrap },
        { value: "64", label: "64 (PEM)" },
        { value: "76", label: "76 (MIME)" },
      ]}
    />
  );

  return (
    <div className="space-y-4">
      <Segmented value={src} onChange={setSrc} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} label={t.source} />
      {src === "text" ? (
        <TwoPane
          c={c}
          input={input}
          setInput={setInput}
          output={output}
          error={error}
          warn={warn}
          inputLabel={mode === "enc" ? t.text : "Base64"}
          outputLabel={mode === "enc" ? "Base64" : t.text}
          placeholder={mode === "enc" ? t.placeholderText : "SGVsbG8="}
          ltr={mode === "enc" ? "out" : "in"}
          outName={mode === "enc" ? "base64.txt" : "decoded.txt"}
          controls={
            <>
              <Field label={t.direction}>
                <Segmented
                  value={mode}
                  onChange={(m) => {
                    if (!error) setInput(output);
                    setMode(m);
                  }}
                  options={[
                    { value: "enc", label: c.encode },
                    { value: "dec", label: c.decode },
                  ]}
                  label={t.direction}
                />
              </Field>
              {mode === "enc" && (
                <>
                  <Check label={t.urlSafe} v={url} set={setUrl} />
                  {lineSelect}
                </>
              )}
            </>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="panel flex flex-wrap items-end gap-4">
            <Check label={t.dataUrl} v={asDataUrl} set={setAsDataUrl} />
            {!asDataUrl && (
              <>
                <Check label={t.urlSafe} v={url} set={setUrl} />
                {lineSelect}
              </>
            )}
          </div>
          <FileDrop c={c} onFiles={(f) => setFile(f[0])} compact={!!file} />
          {file && (
            <p className="text-sm text-text-secondary">
              {file.name} · {formatBytes(file.size)} {fileB64 && `· ${fmt(t.encodedSize, { size: formatBytes(fileOut.length) })}`}
            </p>
          )}
          {file && (
            <div>
              <PaneHeader label={asDataUrl ? t.dataUrl : "Base64"}>
                <DownloadButton data={fileOut} filename={`${baseName(file.name)}.b64.txt`} c={c} />
                <CopyButton text={fileOut} c={c} />
              </PaneHeader>
              <textarea readOnly value={busy ? c.processing : fileOut.length > 2_000_000 ? fileOut.slice(0, 2_000_000) + "\n…" : fileOut} className="code-field min-h-60 bg-surface-section break-all" dir="ltr" aria-label={t.dataUrl} />
              {fileOut.length > 2_000_000 && <p className="mt-1 text-xs text-text-tertiary">{t.previewCut}</p>}
              {file.type.startsWith("image/") && fileOut && (
                <div className="mt-3">
                  <span className="label">{t.snippets}</span>
                  <SnippetRow label="HTML" text={`<img src="data:${file.type};base64,${fileB64}" alt="">`} c={c} />
                  <SnippetRow label="CSS" text={`background-image: url("data:${file.type};base64,${fileB64}");`} c={c} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SnippetRow({ label, text, c }: { label: string; text: string; c: ToolProps["c"] }) {
  return (
    <div className="mt-2 flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-3">
      <span className="w-12 shrink-0 text-xs font-medium text-text-secondary">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs text-text-primary" dir="ltr">
        {text.slice(0, 160)}
      </code>
      <CopyButton text={text} c={c} />
    </div>
  );
}
