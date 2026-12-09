"use client";
// Unlock PDF: removes the password and the print/copy/edit restrictions from PDFs you can open. Takes several files
// at once (bank statements usually share one password): restriction-only files unlock straight away, the rest wait
// for one password that is tried on all of them.
import { useState } from "react";
import { Download, Eye, EyeOff, Lock, Unlock, X } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DownloadButton, FileResult, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { PdfDrop } from "./_pdf/PdfFile";
import { pdfSample } from "./_pdf/sample";
import { pdfBlob } from "./_pdf/core";
import { zipFiles } from "./_pdf/ops";
import { PasswordError, UnsupportedEncryptionError, decryptPdf, looksEncrypted } from "./_pdf/decrypt";

type Status = "plain" | "locked" | "done" | "wrong" | "unsupported" | "bad";
type Item = { id: number; file: File; raw: Uint8Array; status: Status; out?: Blob };

let seq = 0;
const outName = (f: File) => `${baseName(f.name)}-unlocked.pdf`;

async function attempt(it: Omit<Item, "status" | "out">, password: string): Promise<Item> {
  try {
    if (!looksEncrypted(it.raw)) return { ...it, status: "plain" };
    return { ...it, status: "done", out: pdfBlob(await decryptPdf(it.raw, password)) };
  } catch (e) {
    return { ...it, status: e instanceof PasswordError ? (password ? "wrong" : "locked") : e instanceof UnsupportedEncryptionError ? "unsupported" : "bad" };
  }
}

export default function PdfUnlock({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const add = async (files: File[]) => {
    setBusy(true);
    const next = await Promise.all(files.map(async (file) => attempt({ id: ++seq, file, raw: new Uint8Array(await file.arrayBuffer()) }, "")));
    setItems((cur) => [...cur, ...next]);
    setBusy(false);
  };
  const tryPassword = async () => {
    setBusy(true);
    const next = await Promise.all(items.map((it) => (it.status === "locked" || it.status === "wrong" ? attempt(it, pw) : it)));
    setItems(next);
    if (next.some((it) => it.status === "done")) setShow(false);
    setBusy(false);
  };

  const waiting = items.filter((it) => it.status === "locked" || it.status === "wrong");
  const wrong = items.some((it) => it.status === "wrong");
  const done = items.filter((it) => it.status === "done" && it.out);
  const single = items.length === 1 ? items[0] : null;

  const zipAll = async () => download(await zipFiles(done.map((it) => ({ name: outName(it.file), data: it.out! }))), "unlocked-pdfs.zip");

  return (
    <div className="space-y-4">
      {!items.length ? (
        <PdfDrop c={c} multiple hint={t.dropHint} sample={pdfSample({ restrict: true, file: "restricted-report.pdf" })} onFiles={add} />
      ) : (
        <div className="panel space-y-4">
          <ul className="divide-y divide-border">
            {items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-section text-text-secondary">
                  {it.status === "done" || it.status === "plain" ? <Unlock size={18} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-text-primary">{it.file.name}</div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-text-secondary">
                    {formatBytes(it.file.size)}
                    {it.status === "done" && <Badge variant="success">{t.unlocked}</Badge>}
                    {it.status === "plain" && <Badge variant="info">{t.notProtected}</Badge>}
                    {(it.status === "locked" || it.status === "wrong") && <Badge variant="warning">{t.needsPassword}</Badge>}
                    {it.status === "unsupported" && <span className="text-semantic-error">{t.unsupported}</span>}
                    {it.status === "bad" && <span className="text-semantic-error">{t.badPdf}</span>}
                  </div>
                </div>
                {!single && it.status === "done" && it.out && (
                  <div className="max-sm:order-last max-sm:w-full max-sm:ps-[3.25rem]">
                    <DownloadButton data={it.out} filename={outName(it.file)} c={c} />
                  </div>
                )}
                <Button size="sm" variant="ghost" className="touch:h-11 touch:w-11 h-8 w-8 p-0" aria-label={fmt(t.remove, { name: it.file.name })} onClick={() => setItems(items.filter((x) => x.id !== it.id))}>
                  <X size={16} aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          <PdfDrop c={c} multiple compact sample={null} onFiles={add} />

          {waiting.length > 0 && (
            <form
              className="space-y-2 border-t border-border pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                tryPassword();
              }}
            >
              <p className="text-sm text-text-secondary">{waiting.length > 1 ? fmt(t.needPasswordN, { n: waiting.length }) : t.needPassword}</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <div className="relative min-w-0 flex-1">
                  <Input
                    type={show ? "text" : "password"}
                    aria-label={t.password}
                    placeholder={t.password}
                    value={pw}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    autoFocus
                    dir="ltr"
                    className="pe-12"
                    onChange={(e) => setPw(e.target.value)}
                    error={wrong ? t.wrongPassword : undefined}
                  />
                  <button
                    type="button"
                    className="absolute end-1 top-1 grid h-9 w-10 place-items-center rounded-lg text-text-tertiary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:top-0.5 touch:h-10"
                    aria-label={show ? t.hidePassword : t.showPassword}
                    aria-pressed={show}
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                <Button type="submit" size="lg" className="w-full sm:w-auto" isLoading={busy} disabled={!pw}>
                  {t.unlock}
                </Button>
              </div>
            </form>
          )}

          {done.length > 1 && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <span className="text-sm text-text-secondary">{fmt(t.unlockedN, { n: done.length })}</span>
              <Button className="ms-auto gap-1.5" onClick={zipAll}>
                <Download size={16} aria-hidden="true" />
                {t.downloadZip}
              </Button>
            </div>
          )}
        </div>
      )}
      {single?.status === "done" && single.out && <FileResult c={c} blob={single.out} filename={outName(single.file)} extra={<span className="text-sm text-text-secondary">{t.unlockedHint}</span>} />}
      <p className="text-xs text-text-tertiary">{t.legal}</p>
    </div>
  );
}
