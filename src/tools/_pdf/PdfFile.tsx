"use client";
// One-PDF picker for the pdf pack. Reads the file, transparently removes owner-password
// restrictions, asks for the open password when one is set, and counts pages.
import { useState } from "react";
import { Lock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorText, FileDrop, fmt, formatBytes, type Common } from "../kit";
import { openPdfLib } from "./core";
import { PasswordError, decryptPdf, looksEncrypted } from "./decrypt";
import { pdfSample, pdfSamples } from "./sample";
import { Cover } from "./Cover";

export type Sampler = (() => File[] | Promise<File[]>) | null;

export type PdfState = ReturnType<typeof usePdfFile>;

export const isPdf = (f: File) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");

/** Read a PDF file into plain (decrypted) bytes. Throws PasswordError if a password is needed. */
export async function readPdf(f: File | Uint8Array, password = ""): Promise<{ bytes: Uint8Array; encrypted: boolean }> {
  const raw = f instanceof Uint8Array ? f : new Uint8Array(await f.arrayBuffer());
  if (!looksEncrypted(raw)) return { bytes: raw, encrypted: false };
  return { bytes: await decryptPdf(raw, password), encrypted: true };
}

export function usePdfFile(onLoad?: (bytes: Uint8Array, file: File) => void) {
  const [file, setFile] = useState<File | null>(null);
  const [raw, setRaw] = useState<Uint8Array | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState(0);
  const [err, setErr] = useState<"" | "bad" | "password" | "wrong">("");
  const [encrypted, setEncrypted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const finish = async (f: File, b: Uint8Array) => {
    const doc = await openPdfLib(b);
    setBytes(b);
    setPages(doc.getPageCount());
    setErr("");
    setVersion((v) => v + 1);
    onLoad?.(b, f);
  };

  const pick = async (f: File) => {
    setFile(f);
    setBytes(null);
    setPages(0);
    setErr("");
    setEncrypted(false);
    setBusy(true);
    try {
      const r = new Uint8Array(await f.arrayBuffer());
      setRaw(r);
      const res = await readPdf(r).catch((e) => {
        if (e instanceof PasswordError) return null;
        throw e;
      });
      if (!res) {
        setEncrypted(true);
        setErr("password");
      } else {
        setEncrypted(res.encrypted);
        await finish(f, res.bytes);
      }
    } catch {
      setErr("bad");
    }
    setBusy(false);
  };

  const unlock = async (password: string) => {
    if (!raw || !file) return;
    setBusy(true);
    try {
      await finish(file, (await readPdf(raw, password)).bytes);
    } catch (e) {
      setErr(e instanceof PasswordError ? "wrong" : "bad");
    }
    setBusy(false);
  };

  const reset = () => {
    setFile(null);
    setRaw(null);
    setBytes(null);
    setPages(0);
    setErr("");
  };

  /** Replace the working bytes (e.g. after an edit) without changing the file name. */
  const replace = async (b: Uint8Array) => file && finish(file, b);

  return { file, raw, bytes, pages, err, encrypted, busy, version, pick, unlock, reset, replace, ready: !!bytes && pages > 0 };
}

/** Drop zone for PDFs with a "Try a sample" button (one generated PDF, or three when `multiple`; `sample={null}` hides it). */
export function PdfDrop({ c, hint, multiple, compact, onFiles, sample }: { c: Common; hint?: string; multiple?: boolean; compact?: boolean; onFiles: (f: File[]) => void; sample?: Sampler }) {
  const s = sample === undefined ? (multiple ? pdfSamples : pdfSample()) : sample ?? undefined;
  return <FileDrop c={c} multiple={multiple} compact={compact} accept="application/pdf,.pdf" hint={hint} sample={compact ? undefined : s} onFiles={onFiles} />;
}

/** Shows the drop zone, or the picked file with page count, password prompt and Change button. */
export function PdfInput({ pdf, t, c, hint, sample }: { pdf: PdfState; t: Record<string, string>; c: Common; hint?: string; sample?: Sampler }) {
  const [pw, setPw] = useState("");
  if (!pdf.file) return <PdfDrop c={c} hint={hint} sample={sample} onFiles={(f) => f[0] && pdf.pick(f[0])} />;
  const needPw = pdf.err === "password" || pdf.err === "wrong";
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-card p-3 shadow-xs">
      <div className="flex items-center gap-3">
        <Cover bytes={pdf.bytes} className="h-12 w-9" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-text-primary" dir="auto">{pdf.file.name}</div>
          <div className="text-xs text-text-secondary tabular-nums">
            {formatBytes(pdf.file.size)}
            {pdf.pages > 0 && ` · ${fmt(t.pageCount, { n: pdf.pages })}`}
            {pdf.busy && ` · ${c.processing}`}
          </div>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={pdf.reset}>
          {c.change}
        </Button>
      </div>
      {needPw && (
        <form
          className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            pdf.unlock(pw);
          }}
        >
          <p className="flex w-full items-center gap-2 text-sm text-text-secondary">
            <Lock size={15} aria-hidden="true" />
            {t.needPassword}
          </p>
          <div className="min-w-48 flex-1">
            <Input type="password" label={t.password} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" autoFocus error={pdf.err === "wrong" ? t.wrongPassword : undefined} />
          </div>
          <Button type="submit" isLoading={pdf.busy} disabled={!pw}>
            {t.unlock}
          </Button>
        </form>
      )}
      {pdf.err === "bad" && <ErrorText msg={t.badPdf} />}
    </div>
  );
}
