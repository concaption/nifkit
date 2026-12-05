"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, Segmented, baseName, type ToolProps } from "./kit";
import { pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { readEncryption, type Encryption } from "./_pdf-2/inspect";
import { PermissionsEditor } from "./_pdf-2/Security";
import { KeyValues, ResultCard } from "./_pdf-2/ui";
import { pdfSample } from "./_pdf/sample";
import { ALL_PERMS, encryptPdf, randomPassword, type Perms } from "./_pdf-2/util";

type Action = "change" | "remove";

export default function PdfChangePassword({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [enc, setEnc] = useState<Encryption | null>(null);
  const [action, setAction] = useState<Action>("change");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [restrict, setRestrict] = useState(false);
  const [owner, setOwner] = useState("");
  const [perms, setPerms] = useState<Perms>(ALL_PERMS);
  const [algo, setAlgo] = useState<"AES-256" | "AES-128">("AES-256");
  const [out, setOut] = useState<Blob | null>(null);
  const [generated, setGenerated] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setEnc(null);
    if (!pdf.orig) return;
    readEncryption(pdf.orig)
      .then((e) => {
        setEnc(e);
        if (e) {
          const p = e.perms;
          const limited = !p.print || !p.printHigh || !p.copy || !p.modify || !p.annotate || !p.fillForms || !p.assemble;
          setRestrict(limited);
          setPerms({ print: !p.print ? "none" : p.printHigh ? "high" : "low", copy: p.copy, modify: p.modify, annotate: p.annotate, fillForms: p.fillForms, assemble: p.assemble, accessibility: p.accessibility });
        }
      })
      .catch(() => null);
  }, [pdf.orig]);
  useEffect(() => (setOut(null), setGenerated("")), [pdf.bytes, action, pw, pw2, restrict, owner, perms, algo]);

  const mismatch = pw2.length > 0 && pw !== pw2;
  const canRun = action === "remove" || (pw === pw2 && (pw.length > 0 || restrict));

  const run = async () => {
    if (!pdf.bytes || !canRun) return;
    setBusy(true);
    setErr("");
    try {
      if (action === "remove") setOut(pdfBlob(pdf.bytes));
      else {
        const gen = restrict && !owner ? randomPassword() : "";
        const ownerPw = restrict ? owner || gen : pw;
        setOut(pdfBlob(await encryptPdf(pdf.bytes, { user: pw, owner: ownerPw, perms: restrict ? perms : ALL_PERMS, algorithm: algo })));
        setGenerated(gen);
      }
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} hint={t.hint} sample={pdfSample({ restrict: true, file: "protected-report.pdf" })} />
      {pdf.bytes && (
        <>
          <KeyValues
            title={t.current}
            items={[
              [t.encryption, enc ? (enc.algorithm === "None" ? "-" : `${enc.algorithm} ${enc.bits}-bit`) : t.notProtected],
              [t.openPassword, pdf.usedPassword ? t.yes : t.no],
            ]}
          />
          <Segmented
            label={t.action}
            value={action}
            onChange={setAction}
            options={[
              { value: "change", label: t.change },
              { value: "remove", label: t.remove },
            ]}
          />
          {action === "change" ? (
            <>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  run();
                }}
              >
                <div className="panel grid gap-4 sm:grid-cols-2">
                  <div>
                    <Input type={type} label={t.newPw} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" dir="ltr" />
                    <p className="mt-1 text-xs text-text-tertiary">{t.newPwHint}</p>
                  </div>
                  <Input type={type} label={t.confirmPw} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" dir="ltr" error={mismatch ? t.noMatch : undefined} />
                  <Select
                    label={t.algorithm}
                    value={algo}
                    onChange={(v) => setAlgo(v as typeof algo)}
                    options={[
                      { value: "AES-256", label: t.aes256 },
                      { value: "AES-128", label: t.aes128 },
                    ]}
                  />
                  <div className="flex flex-wrap items-end gap-x-6">
                    <Check label={t.showPw} v={show} set={setShow} />
                    <Check label={t.restrictLabel} v={restrict} set={setRestrict} />
                  </div>
                  {restrict && (
                    <div className="sm:col-span-2">
                      <Input type={type} label={t.ownerPw} value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="new-password" dir="ltr" />
                      <p className="mt-1 text-xs text-text-tertiary">{t.ownerHint}</p>
                    </div>
                  )}
                </div>
                {restrict && <PermissionsEditor t={t} perms={perms} set={setPerms} />}
                <Button type="submit" variant="primary" size="lg" isLoading={busy} disabled={!canRun}>
                  {t.save}
                </Button>
              </form>
            </>
          ) : (
            <div className="panel space-y-3">
              <p className="text-sm text-text-secondary">{t.removeInfo}</p>
              <Button variant="primary" isLoading={busy} onClick={run}>
                {t.removeBtn}
              </Button>
            </div>
          )}
          <ErrorText msg={err} />
          <div aria-live="polite">
            <ResultCard c={c} blob={out} filename={`${baseName(pdf.file!.name)}-${action === "remove" ? "unlocked" : "protected"}.pdf`} />
          </div>
          {out && generated && (
            <div className="panel flex flex-wrap items-center gap-3 text-sm">
              <span className="text-text-secondary">{t.generated}</span>
              <code className="rounded-lg bg-surface-section px-2 py-1 font-mono" dir="ltr">
                {generated}
              </code>
              <CopyButton text={generated} c={c} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
