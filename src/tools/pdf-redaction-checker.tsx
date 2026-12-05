"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ScanSearch, ShieldCheck } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, usePdf } from "./_pdf-4/picker";
import { redactionSample } from "./_pdf-4/sample";
import { hex, scanPdf, type Finding, type ScanResult } from "./_pdf-4/redaction";

export default function PdfRedactionChecker({ t, c }: ToolProps) {
  const pdf = usePdf();
  const [light, setLight] = useState(true);
  const [invisible, setInvisible] = useState(true);
  const [res, setRes] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState("");
  const cancel = useRef(false);

  useEffect(() => {
    setRes(null);
    setErr("");
    setNeedPw(false);
    setPw("");
  }, [pdf.bytes]);

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    setRes(null);
    cancel.current = false;
    try {
      const r = await scanPdf(pdf.bytes, { lightBoxes: light, invisible, onProgress: (p, n) => setProgress(fmt(t.scanning, { p, n })), cancelled: () => cancel.current }, pw || undefined);
      setRes(r);
      setNeedPw(false);
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "PasswordException") {
        setNeedPw(true);
        if (pw) setErr(t.wrongPassword);
      } else setErr(t.failed);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const coverLabel = (f: Finding) => {
    if (!f.cover) return t.kindInvisible;
    if (f.cover.kind === "redact") return t.kindRedact;
    if (f.cover.kind === "annotation") return fmt(t.kindAnnot, { type: f.cover.annot ?? "" });
    if (f.cover.kind === "image") return t.kindImage;
    return fmt(t.kindBox, { color: hex(f.cover.color) });
  };

  const report = res
    ? [fmt(t.reportHead, { name: pdf.file?.name ?? "", n: res.findings.length, pages: res.pages }), "", ...res.findings.map((f) => `${fmt(t.pageN, { n: f.page })} - ${coverLabel(f)}\n${f.text}\n`)].join("\n")
    : "";
  const pagesHit = res ? new Set(res.findings.map((f) => f.page)).size : 0;
  const covered = res ? res.findings.filter((f) => f.kind !== "invisible").length : 0;

  return (
    <div className="space-y-4">
      <PdfPicker pdf={pdf} c={c} hint={t.hint} sample={redactionSample} />
      {pdf.bytes && (
        <>
          <Controls>
            <Check label={t.light} v={light} set={setLight} />
            <Check label={t.invisible} v={invisible} set={setInvisible} />
            {needPw && (
              <div className="w-56">
                <Input type="password" label={t.password} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" />
              </div>
            )}
            <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={run}>
              <ScanSearch size={16} aria-hidden="true" />
              {t.scan}
            </Button>
            {busy && (
              <Button variant="ghost" onClick={() => (cancel.current = true)}>
                {t.stop}
              </Button>
            )}
          </Controls>
          {needPw && !err && <p className="text-sm text-text-secondary">{t.locked}</p>}
          {progress && (
            <p className="text-sm text-text-secondary" aria-live="polite">
              {progress}
            </p>
          )}
          <ErrorText msg={err} />
        </>
      )}
      {res && (
        <>
          <Stats>
            <Stat label={t.statPages} value={res.pages} />
            <Stat label={t.statCovered} value={covered} />
            <Stat label={t.statInvisible} value={res.findings.length - covered} />
            <Stat label={t.statPagesHit} value={pagesHit} />
          </Stats>
          {res.textItems === 0 ? (
            <p className="panel text-sm text-text-secondary">{t.noText}</p>
          ) : res.findings.length === 0 ? (
            <div className="panel flex items-start gap-3">
              <ShieldCheck size={22} className="mt-0.5 shrink-0 text-semantic-success" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-text-primary">{t.clean}</p>
                <p className="mt-1 text-sm text-text-secondary">{t.cleanHint}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="panel flex items-start gap-3">
                <AlertTriangle size={22} className="mt-0.5 shrink-0 text-semantic-warning" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-text-primary">{fmt(t.found, { n: res.findings.length, pages: pagesHit })}</p>
                  <p className="mt-1 text-sm text-text-secondary">{t.fixHint}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <CopyButton text={report} c={c} />
                  <DownloadButton data={report} filename={`${pdf.file ? baseName(pdf.file.name) : "document"}-redaction-report.txt`} c={c} />
                </div>
              </div>
              <ul className="space-y-3">
                {res.findings.map((f, i) => (
                  <li key={i} className="panel space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">{fmt(t.pageN, { n: f.page })}</Badge>
                      <Badge variant={f.kind === "invisible" ? "info" : "warning"}>{coverLabel(f)}</Badge>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
                      {f.crop && (
                        <figure className="min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={f.crop} alt={t.cropAlt} className="max-h-40 max-w-full rounded-md border border-border bg-white" />
                          <figcaption className="mt-1 text-xs text-text-tertiary">{t.cropCaption}</figcaption>
                        </figure>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs text-text-tertiary">{t.exposed}</p>
                        <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-surface-section p-3 font-mono text-[13px] text-text-primary" dir="auto">
                          {f.text}
                        </pre>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="text-xs text-text-tertiary">{t.limits}</p>
        </>
      )}
    </div>
  );
}
