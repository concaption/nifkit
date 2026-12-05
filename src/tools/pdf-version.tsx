"use client";
import { useEffect, useState } from "react";
import { ErrorText, Stat, Stats, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { readEncryption, scanBytes, type Encryption } from "./_pdf-2/inspect";
import { SecurityPanel } from "./_pdf-2/report";
import { KeyValues, Progress, YesNo, useAnalysis } from "./_pdf-2/ui";

const FEATURES: [string, string][] = [
  ["1.0", "v10"],
  ["1.1", "v11"],
  ["1.2", "v12"],
  ["1.3", "v13"],
  ["1.4", "v14"],
  ["1.5", "v15"],
  ["1.6", "v16"],
  ["1.7", "v17"],
  ["2.0", "v20"],
];

export default function PdfVersion({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { report: r, failed, busy } = useAnalysis(pdf);
  const [quick, setQuick] = useState<{ header: string; linearized: boolean; updates: number; enc: Encryption | null } | null>(null);

  // Header and encryption can be read even when the file is locked.
  useEffect(() => {
    setQuick(null);
    if (!pdf.orig) return;
    const s = scanBytes(pdf.orig);
    readEncryption(pdf.orig)
      .catch(() => null)
      .then((enc) => setQuick({ header: s.header, linearized: s.linearized, updates: s.updates, enc }));
  }, [pdf.orig]);

  const yn = (v: boolean) => <YesNo v={v} yes={t.yes} no={t.no} />;
  const version = r?.version || quick?.header || "";
  const enc = r?.encryption ?? quick?.enc ?? null;
  const note = FEATURES.find(([v]) => v === version)?.[1];

  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} hint={t.hint} />
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={failed ? t.failed : ""} />
      {quick && (
        <>
          <Stats>
            <Stat label={t.version} value={version ? `PDF ${version}` : "?"} hint={note ? t[note] : undefined} />
            <Stat label={t.encrypted} value={enc ? `${enc.algorithm} ${enc.bits || ""}`.trim() : t.no} />
            <Stat label={t.tagged} value={r ? (r.tagged || r.structTree ? t.yes : t.no) : "-"} />
            <Stat label={t.fastWeb} value={quick.linearized ? t.yes : t.no} />
          </Stats>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <KeyValues
              title={t.details}
              items={[
                [t.headerVersion, quick.header],
                [t.catalogVersion, r?.catalogVersion ?? ""],
                [t.fastWeb, yn(quick.linearized)],
                [t.updates, quick.updates],
                [t.tagged, r ? yn(r.tagged || r.structTree) : ""],
                [t.language, r?.lang ?? ""],
                [t.pdfa, r?.pdfa ?? ""],
                [t.pdfua, r?.pdfua ?? ""],
                [t.pdfx, r?.pdfx ?? ""],
                [t.producer, r?.info.producer ?? ""],
                [t.creator, r?.info.creator ?? ""],
              ]}
            />
            {r ? <SecurityPanel t={t} report={r} needsOpenPassword={pdf.usedPassword} /> : enc && <SecurityPanel t={t} report={{ encryption: enc } as never} needsOpenPassword={pdf.needPassword} />}
          </div>
          {pdf.needPassword && <p className="text-sm text-text-secondary">{t.lockedNote}</p>}
        </>
      )}
    </div>
  );
}
