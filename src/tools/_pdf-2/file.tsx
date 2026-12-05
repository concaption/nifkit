"use client";
// One-PDF picker for the pdf-2 pack: reads bytes, counts pages, and unlocks protected
// files (asks for the password when one is needed). `bytes` is always plain, editable PDF.
import { useState } from "react";
import { FileText, Lock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorText, FileDrop, formatBytes, type Common } from "../kit";
import { loadPdfLib } from "../pdf";
import { decryptPdf, isEncryptedError } from "./util";
import { pdfSample } from "../_pdf/sample";
import { Cover } from "../_pdf/Cover";

export type PdfState = ReturnType<typeof usePdfFile>;

export function usePdfFile(onReady?: (bytes: Uint8Array, file: File) => void) {
  const [file, setFile] = useState<File | null>(null);
  const [orig, setOrig] = useState<Uint8Array | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState(0);
  const [encrypted, setEncrypted] = useState(false);
  const [needPassword, setNeedPassword] = useState(false);
  const [wrongPassword, setWrongPassword] = useState(false);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [usedPassword, setUsedPassword] = useState(false);

  const finish = async (plain: Uint8Array, f: File) => {
    const { PDFDocument } = await loadPdfLib();
    const doc = await PDFDocument.load(plain, { updateMetadata: false });
    setPages(doc.getPageCount());
    setBytes(plain);
    setNeedPassword(false);
    onReady?.(plain, f);
  };

  const pick = async (f: File) => {
    setFile(f);
    setBytes(null);
    setPages(0);
    setBad(false);
    setEncrypted(false);
    setNeedPassword(false);
    setWrongPassword(false);
    setUsedPassword(false);
    setBusy(true);
    try {
      const raw = new Uint8Array(await f.arrayBuffer());
      setOrig(raw);
      try {
        await finish(raw, f);
      } catch (e) {
        if (!isEncryptedError(e)) throw e;
        setEncrypted(true);
        try {
          await finish(await decryptPdf(raw, ""), f);
        } catch (e2) {
          if (e2 instanceof Error && e2.message === "password") setNeedPassword(true);
          else throw e2;
        }
      }
    } catch {
      setBad(true);
    } finally {
      setBusy(false);
    }
  };

  const unlock = async (password: string) => {
    if (!orig || !file) return;
    setBusy(true);
    setWrongPassword(false);
    try {
      await finish(await decryptPdf(orig, password), file);
      setUsedPassword(true);
    } catch {
      setWrongPassword(true);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setFile(null);
    setOrig(null);
    setBytes(null);
    setPages(0);
    setBad(false);
    setEncrypted(false);
    setNeedPassword(false);
  };

  return { file, orig, bytes, pages, encrypted, needPassword, usedPassword, wrongPassword, bad, busy, pick, unlock, reset };
}

/** Strings each tool passes in from its own `t`. */
export type PickerText = { pages: string; badPdf: string; locked: string; password: string; unlock: string; wrongPassword: string };

export function FileCard({ c, name, size, detail, onChange, error, bytes }: { c: Common; name: string; size: number; detail?: string; onChange: () => void; error?: boolean; bytes?: Uint8Array | null }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
      {bytes !== undefined ? (
        <Cover bytes={bytes} className="h-12 w-9" />
      ) : (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-primary-light text-brand-primary">
          <FileText size={18} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-text-primary" dir="auto">
          {name}
        </div>
        <div className="text-xs text-text-secondary">
          {formatBytes(size)}
          {detail && ` · ${detail}`}
          {error && <span className="text-semantic-error"> · {c.error}</span>}
        </div>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={onChange}>
        {c.change}
      </Button>
    </div>
  );
}

/** Drop zone, then a file card; shows a password form for locked files. */
export function PdfPicker({ c, pdf, tx, hint, sample }: { c: Common; pdf: PdfState; tx: PickerText; hint?: string; sample?: (() => File[] | Promise<File[]>) | null }) {
  const [pw, setPw] = useState("");
  if (!pdf.file) return <FileDrop c={c} accept="application/pdf,.pdf" hint={hint} sample={sample === undefined ? pdfSample() : sample ?? undefined} onFiles={(f) => pdf.pick(f[0])} />;
  return (
    <div className="space-y-3">
      <FileCard c={c} bytes={pdf.bytes} name={pdf.file.name} size={pdf.file.size} detail={pdf.pages ? `${pdf.pages} ${tx.pages}` : pdf.busy ? c.processing : undefined} onChange={pdf.reset} />
      {pdf.bad && <ErrorText msg={tx.badPdf} />}
      {pdf.needPassword && (
        <form
          className="panel flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            pdf.unlock(pw);
          }}
        >
          <div className="flex w-full items-center gap-2 text-sm text-text-secondary">
            <Lock size={15} aria-hidden="true" />
            {tx.locked}
          </div>
          <div className="min-w-56 flex-1">
            <Input type="password" label={tx.password} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" error={pdf.wrongPassword ? tx.wrongPassword : undefined} />
          </div>
          <Button type="submit" variant="primary" isLoading={pdf.busy}>
            {tx.unlock}
          </Button>
        </form>
      )}
    </div>
  );
}

/** Pick the picker strings out of a tool's `t`. */
export const pickerText = (t: Record<string, string>): PickerText => ({
  pages: t.pages ?? "pages",
  badPdf: t.badPdf ?? "",
  locked: t.locked ?? "",
  password: t.password ?? "",
  unlock: t.unlock ?? "",
  wrongPassword: t.wrongPassword ?? "",
});

/** Shared English picker strings; tools spread these into their `t` block in en.json. */
export const PICKER_KEYS = ["pages", "badPdf", "locked", "password", "unlock", "wrongPassword"] as const;
