"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, ErrorText, baseName, type ToolProps, MoreOptions } from "./kit";
import { pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { PermissionsEditor } from "./_pdf-2/Security";
import { ResultCard } from "./_pdf-2/ui";
import { encryptPdf, randomPassword, type Perms } from "./_pdf-2/util";

const PRESETS: Record<string, Perms> = {
  noCopy: { print: "high", copy: false, modify: false, annotate: true, fillForms: true, assemble: false, accessibility: true },
  readOnly: { print: "none", copy: false, modify: false, annotate: false, fillForms: false, assemble: false, accessibility: true },
  noEdit: { print: "high", copy: true, modify: false, annotate: false, fillForms: true, assemble: false, accessibility: true },
};

export default function PdfRestrict({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [preset, setPreset] = useState("noCopy");
  const [perms, setPerms] = useState<Perms>(PRESETS.noCopy);
  const [owner, setOwner] = useState("");
  const [show, setShow] = useState(false);
  const [algo, setAlgo] = useState<"AES-256" | "AES-128">("AES-256");
  const [out, setOut] = useState<Blob | null>(null);
  const [used, setUsed] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => (setOut(null), setUsed("")), [pdf.bytes, perms, owner, algo]);

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const pw = owner || randomPassword();
      setOut(pdfBlob(await encryptPdf(pdf.bytes, { user: "", owner: pw, perms, algorithm: algo })));
      setUsed(owner ? "" : pw);
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <>
          <Controls>
            <Select
              label={t.preset}
              value={preset}
              onChange={(v) => {
                setPreset(v);
                if (PRESETS[v]) setPerms(PRESETS[v]);
              }}
              containerClassName="w-full sm:w-80"
              options={[
                { value: "noCopy", label: t.presetNoCopy },
                { value: "noEdit", label: t.presetNoEdit },
                { value: "readOnly", label: t.presetReadOnly },
                { value: "custom", label: t.presetCustom },
              ]}
            />
            <MoreOptions c={c} key={preset === "custom" ? "custom" : "preset"} defaultOpen={preset === "custom"} className="w-full">
              <Select
                label={t.algorithm}
                value={algo}
                onChange={(v) => setAlgo(v as typeof algo)}
                containerClassName="w-full sm:w-72"
                options={[
                  { value: "AES-256", label: t.aes256 },
                  { value: "AES-128", label: t.aes128 },
                ]}
              />
              <div className="w-full">
                <PermissionsEditor
                  t={t}
                  perms={perms}
                  set={(p) => {
                    setPerms(p);
                    setPreset("custom");
                  }}
                />
              </div>
            </MoreOptions>
          </Controls>
          <div className="panel flex flex-wrap items-end gap-4">
            <div className="min-w-60 flex-1">
              <Input type={show ? "text" : "password"} label={t.ownerPw} value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="new-password" dir="ltr" />
              <p className="mt-1 text-xs text-text-tertiary">{t.ownerHint}</p>
            </div>
            <Check label={t.showPw} v={show} set={setShow} />
            <Button variant="primary" size="lg" isLoading={busy} onClick={run}>
              {t.apply}
            </Button>
          </div>
          <p className="text-sm text-text-secondary">{t.info}</p>
          <ErrorText msg={err} />
          <ResultCard c={c} blob={out} filename={`${baseName(pdf.file!.name)}-restricted.pdf`} />
          {out && used && (
            <div className="panel flex flex-wrap items-center gap-3 text-sm">
              <span className="text-text-secondary">{t.generated}</span>
              <code className="rounded-lg bg-surface-section px-2 py-1 font-mono" dir="ltr">
                {used}
              </code>
              <CopyButton text={used} c={c} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
