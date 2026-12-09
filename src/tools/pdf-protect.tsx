"use client";
import { useEffect, useState } from "react";
import { Key, Lock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, MoreOptions, baseName, type ToolProps } from "./kit";
import { pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { PermissionsEditor } from "./_pdf-2/Security";
import { ResultCard } from "./_pdf-2/ui";
import { Strength } from "./_security/ui";
import { ALL_PERMS, encryptPdf, randomPassword, type Perms } from "./_pdf-2/util";

/** Rough strength of a typed password: length x log2(character pool), scaled down for repeated characters. */
function pwBits(p: string) {
  if (!p) return 0;
  const pool = (/[a-z]/.test(p) ? 26 : 0) + (/[A-Z]/.test(p) ? 26 : 0) + (/[0-9]/.test(p) ? 10 : 0) + (/[^A-Za-z0-9]/.test(p) ? 33 : 0);
  return p.length * Math.log2(Math.max(pool, 2)) * (new Set(p).size / p.length);
}

export default function PdfProtect({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const [owner, setOwner] = useState("");
  const [perms, setPerms] = useState<Perms>({ ...ALL_PERMS, copy: false, modify: false });
  const [algo, setAlgo] = useState<"AES-256" | "AES-128">("AES-256");
  const [out, setOut] = useState<Blob | null>(null);
  const [generated, setGenerated] = useState("");
  const [suggested, setSuggested] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => (setOut(null), setGenerated("")), [pdf.bytes, pw, pw2, restrict, owner, perms, algo]);

  const mismatch = pw2.length > 0 && pw !== pw2;
  const run = async () => {
    if (!pdf.bytes || !pw || pw !== pw2) return;
    setBusy(true);
    setErr("");
    try {
      // Without restrictions the owner password equals the open password: full access once opened.
      const gen = restrict && !owner ? randomPassword() : "";
      const ownerPw = restrict ? owner || gen : pw;
      const bytes = await encryptPdf(pdf.bytes, { user: pw, owner: ownerPw, perms: restrict ? perms : ALL_PERMS, algorithm: algo });
      setOut(pdfBlob(bytes));
      setGenerated(gen);
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";
  const suggest = () => {
    const p = randomPassword(20);
    setPw(p);
    setPw2(p);
    setShow(true);
    setSuggested(p);
  };
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          {pdf.encrypted && <p className="text-sm text-text-secondary">{t.alreadyProtected}</p>}
          <div className="panel space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input type={type} label={t.openPw} value={pw} onChange={(e) => (setPw(e.target.value), setSuggested(""))} autoComplete="new-password" dir="ltr" />
              <Input type={type} label={t.confirmPw} value={pw2} onChange={(e) => (setPw2(e.target.value), setSuggested(""))} autoComplete="new-password" dir="ltr" error={mismatch ? t.noMatch : undefined} />
            </div>
            {pw && <Strength bits={pwBits(pw)} l={{ weak: t.weak, fair: t.fair, strong: t.strong, veryStrong: t.veryStrong, bits: t.bits }} />}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Check label={t.showPw} v={show} set={setShow} />
              <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={suggest}>
                <Key size={15} aria-hidden="true" />
                {t.suggest}
              </Button>
            </div>
            {suggested && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-text-secondary">{t.suggested}</span>
                <CopyButton text={suggested} c={c} />
              </div>
            )}
            <MoreOptions c={c} defaultOpen={restrict}>
              <div className="grid w-full gap-4 sm:grid-cols-2">
                <Select
                  label={t.algorithm}
                  value={algo}
                  onChange={(v) => setAlgo(v as typeof algo)}
                  options={[
                    { value: "AES-256", label: t.aes256 },
                    { value: "AES-128", label: t.aes128 },
                  ]}
                />
                <div className="flex items-end pb-2">
                  <Check label={t.alsoRestrict} v={restrict} set={setRestrict} />
                </div>
                {restrict && (
                  <div className="sm:col-span-2">
                    <Input type={type} label={t.ownerPw} value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="new-password" dir="ltr" />
                    <p className="mt-1 text-xs text-text-tertiary">{t.ownerHint}</p>
                  </div>
                )}
              </div>
            </MoreOptions>
          </div>
          {restrict && <PermissionsEditor t={t} perms={perms} set={setPerms} />}
          <Button type="submit" variant="primary" size="lg" className="w-full gap-1.5 sm:w-auto" isLoading={busy} disabled={!pw || pw !== pw2}>
            <Lock size={16} aria-hidden="true" />
            {t.protect}
          </Button>
          <ErrorText msg={err} />
          <div aria-live="polite" className="space-y-4">
            <ResultCard c={c} blob={out} filename={`${baseName(pdf.file!.name)}-protected.pdf`} text={algo} />
            {out && generated && (
              <div className="panel flex flex-wrap items-center gap-3 text-sm">
                <span className="text-text-secondary">{t.generated}</span>
                <code className="rounded-lg bg-surface-section px-2 py-1 font-mono" dir="ltr">
                  {generated}
                </code>
                <CopyButton text={generated} c={c} />
              </div>
            )}
            {out && <p className="text-xs text-text-tertiary">{t.remember}</p>}
          </div>
        </form>
      )}
    </div>
  );
}
