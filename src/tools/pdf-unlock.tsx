"use client";
import { useState } from "react";
import { Download, Lock, Unlock } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorText, baseName, download, formatBytes, type ToolProps } from "./kit";
import { PdfDrop } from "./_pdf/PdfFile";
import { pdfSample } from "./_pdf/sample";
import { pdfBlob } from "./_pdf/core";
import { PasswordError, UnsupportedEncryptionError, decryptPdf, looksEncrypted } from "./_pdf/decrypt";

type State = { file: File; raw: Uint8Array; status: "plain" | "locked" | "done" | "wrong" | "unsupported" | "bad"; out?: Uint8Array };

export default function PdfUnlock({ t, c }: ToolProps) {
  const [s, setS] = useState<State | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);

  const attempt = async (file: File, raw: Uint8Array, password: string) => {
    setBusy(true);
    try {
      if (!looksEncrypted(raw)) setS({ file, raw, status: "plain" });
      else setS({ file, raw, status: "done", out: await decryptPdf(raw, password) });
    } catch (e) {
      setS({ file, raw, status: e instanceof PasswordError ? (password ? "wrong" : "locked") : e instanceof UnsupportedEncryptionError ? "unsupported" : "bad" });
    }
    setBusy(false);
  };
  const pick = async (f: File) => {
    setPw("");
    await attempt(f, new Uint8Array(await f.arrayBuffer()), "");
  };
  const name = s ? `${baseName(s.file.name)}-unlocked.pdf` : "";
  return (
    <div className="space-y-4">
      {!s ? (
        <PdfDrop c={c} sample={pdfSample({ restrict: true, file: "restricted-report.pdf" })} onFiles={(f) => f[0] && pick(f[0])} />
      ) : (
        <div className="panel space-y-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-section text-text-secondary">{s.status === "done" || s.status === "plain" ? <Unlock size={18} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-text-primary">{s.file.name}</div>
              <div className="text-xs text-text-secondary">{formatBytes(s.file.size)}</div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setS(null)}>
              {c.change}
            </Button>
          </div>
          {s.status === "plain" && <Badge variant="info">{t.notProtected}</Badge>}
          {(s.status === "locked" || s.status === "wrong") && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                attempt(s.file, s.raw, pw);
              }}
            >
              <p className="w-full text-sm text-text-secondary">{t.needPassword}</p>
              <div className="min-w-48 flex-1">
                <Input type="password" label={t.password} value={pw} autoComplete="off" autoFocus onChange={(e) => setPw(e.target.value)} error={s.status === "wrong" ? t.wrongPassword : undefined} />
              </div>
              <Button type="submit" isLoading={busy} disabled={!pw}>
                {t.unlock}
              </Button>
            </form>
          )}
          {s.status === "done" && s.out && (
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="success">{t.unlocked}</Badge>
              <span className="text-sm text-text-secondary">{t.unlockedHint}</span>
              <Button className="ms-auto gap-1.5" onClick={() => download(pdfBlob(s.out!), name)}>
                <Download size={16} aria-hidden="true" />
                {c.download}
              </Button>
            </div>
          )}
          {s.status === "unsupported" && <ErrorText msg={t.unsupported} />}
          {s.status === "bad" && <ErrorText msg={t.badPdf} />}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.legal}</p>
    </div>
  );
}
