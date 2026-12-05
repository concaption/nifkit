"use client";
import { useState } from "react";
import { Check as CheckIcon, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Controls, ErrorText, FileDrop, Segmented, Stat, Stats, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { openPdfjs } from "./_pdf/core";
import { looksEncrypted } from "./_pdf/decrypt";
import { samplePdf } from "./_pdf/sample";
import { diagnose, repairWithPdfLib, type Finding } from "./_pdf-5/core";
import { rasterize } from "./_pdf-5/raster";
import { Note, PdfResult } from "./_pdf-5/ui";

type Result = { bytes: Uint8Array; method: "rebuild" | "image"; pages: number; found: Finding[]; fixed: Finding[]; srcPages: number | null };

/** Count pages pdf.js can open (it rebuilds broken cross-reference tables itself). */
async function pdfjsPages(bytes: Uint8Array) {
  try {
    const d = await openPdfjs(bytes);
    const n = d.numPages;
    await d.destroy();
    return n;
  } catch {
    return null;
  }
}

/** A sample with junk before the header and a broken cross-reference offset. */
async function brokenSample() {
  const f = await samplePdf({ pages: 3, title: "Damaged file" });
  const good = new Uint8Array(await f.arrayBuffer());
  let s = "";
  for (let i = 0; i < good.length; i += 8192) s += String.fromCharCode(...good.subarray(i, i + 8192));
  const cut = s.lastIndexOf("startxref");
  const broken = "HTTP/1.1 200 OK\r\n\r\n" + s.slice(0, cut) + "startxref\n99999999\n";
  const out = new Uint8Array(broken.length);
  for (let i = 0; i < broken.length; i++) out[i] = broken.charCodeAt(i);
  return [new File([out as BlobPart], "damaged.pdf", { type: "application/pdf" })];
}

export default function RepairPdf({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"auto" | "image">("auto");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [res, setRes] = useState<Result | null>(null);

  const run = async (f: File, m = mode) => {
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (looksEncrypted(bytes)) {
        setErr(t.encrypted);
        return;
      }
      const dx = diagnose(bytes);
      const srcPages = await pdfjsPages(bytes);
      if (m === "auto") {
        try {
          const r = await repairWithPdfLib(bytes);
          const fixed = [...r.fixed];
          if (srcPages !== null && srcPages > r.pages) fixed.push({ key: "fewerPages", vars: { a: r.pages, b: srcPages } });
          if (!fixed.length) fixed.push({ key: "fixResave" });
          setRes({ bytes: r.bytes, method: "rebuild", pages: r.pages, found: r.findings, fixed, srcPages });
          return;
        } catch {
          /* fall through to pdf.js */
        }
      }
      if (srcPages === null) throw new Error("unreadable");
      const out = await rasterize(bytes, { dpi: 150, quality: 0.85, onProgress: (n, total) => setProgress(fmt(t.rendering, { n, total })) });
      setRes({ bytes: out, method: "image", pages: srcPages, found: dx.findings, fixed: [{ key: "fixImage", vars: { n: srcPages } }], srcPages });
    } catch {
      setErr(t.unrecoverable);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const say = (f: Finding) => fmt(t[f.key] ?? f.key, f.vars ?? {});
  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop
          c={c}
          accept="application/pdf,.pdf"
          hint={t.dropHint}
          sample={brokenSample}
          onFiles={(fs) => {
            setFile(fs[0]);
            run(fs[0]);
          }}
        />
      ) : (
        <div className="panel flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-text-primary" dir="auto">
              {file.name}
            </p>
            <p className="text-xs text-text-secondary">{formatBytes(file.size)}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => (setFile(null), setRes(null), setErr(""))}>
            {c.change}
          </Button>
        </div>
      )}
      {file && (
        <Controls>
          <Segmented
            showLabel
            label={t.method}
            value={mode}
            onChange={(v) => {
              setMode(v);
              run(file, v);
            }}
            options={[
              { value: "auto", label: t.auto },
              { value: "image", label: t.imageMode },
            ]}
          />
          <Button variant="secondary" className="mb-0.5" isLoading={busy} onClick={() => run(file)}>
            {t.again}
          </Button>
        </Controls>
      )}
      <Note>{mode === "auto" ? t.autoInfo : t.imageInfo}</Note>
      {progress && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          {progress}
        </p>
      )}
      {busy && !progress && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {res && (
        <div className="space-y-3">
          <Stats>
            <Stat label={t.method} value={res.method === "rebuild" ? t.rebuilt : t.imaged} />
            <Stat label={t.pagesRecovered} value={res.pages} />
            <Stat label={t.problems} value={res.found.length} />
          </Stats>
          <div className="panel space-y-3">
            <div>
              <h2 className="mb-1 text-sm font-semibold text-text-primary">{t.foundTitle}</h2>
              {res.found.length ? (
                <ul className="space-y-1 text-sm text-text-secondary">
                  {res.found.map((f, i) => (
                    <li key={i} className="flex gap-2">
                      <Info size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
                      {say(f)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-text-secondary">{t.noProblems}</p>
              )}
            </div>
            <div>
              <h2 className="mb-1 text-sm font-semibold text-text-primary">{t.fixedTitle}</h2>
              <ul className="space-y-1 text-sm text-text-secondary">
                {res.fixed.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <CheckIcon size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-success" />
                    {say(f)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {res.method === "rebuild" && res.srcPages !== null && res.srcPages > res.pages && (
            <Button variant="secondary" onClick={() => (setMode("image"), run(file!, "image"))}>
              {t.tryImage}
            </Button>
          )}
        </div>
      )}
      <PdfResult c={c} t={t} bytes={res?.bytes ?? null} before={file?.size} filename={`${baseName(file?.name ?? "document")}-repaired.pdf`} />
    </div>
  );
}
