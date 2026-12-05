"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { CopyButton, ErrorText, FileDrop, PaneHeader, Segmented, Stat, Stats, download, formatBytes, type ToolProps } from "./kit";
import { EXT_BY_MIME, b64ToBytes, parseDataUrl, sniff } from "./_developer/b64";
import { fromUtf8, toHex } from "./_developer/bytes";
import { useDeferredText } from "./_developer/ui";

export default function Base64Decode({ t, c }: ToolProps) {
  const [input, setInput] = useState("VGhlIHF1aWNrIGJyb3duIGZveCBqdW1wcyBvdmVyIHRoZSBsYXp5IGRvZy4=");
  const [view, setView] = useState<"auto" | "text" | "hex">("auto");
  const d = useDeferredText(input.trim());

  const res = useMemo(() => {
    if (!d) return null;
    const du = parseDataUrl(d);
    try {
      let bytes: Uint8Array;
      if (du && !du.base64) bytes = new TextEncoder().encode(decodeURIComponent(du.data));
      else bytes = b64ToBytes(du ? du.data : d);
      const declared = du?.mime;
      const guess = sniff(bytes);
      const txt = fromUtf8(bytes);
      const printable = txt.ok && !/[\x00-\x08\x0e-\x1f]/.test(txt.text.slice(0, 4096));
      const mime = declared && declared !== "text/plain" ? declared : guess?.mime ?? (printable ? "text/plain" : "application/octet-stream");
      const ext = EXT_BY_MIME[mime] ?? guess?.ext ?? (printable ? "txt" : "bin");
      return { bytes, mime, ext, text: txt.text, printable, error: null as string | null };
    } catch {
      return { error: t.invalid } as { error: string };
    }
  }, [d, t.invalid]);

  const ok = res && !res.error && "bytes" in res ? res : null;
  const isImage = ok?.mime.startsWith("image/");
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!ok || !isImage) return setImgUrl(null);
    const u = URL.createObjectURL(new Blob([ok.bytes as BlobPart], { type: ok.mime }));
    setImgUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [ok, isImage]);

  const mode = view === "auto" ? (ok?.printable ? "text" : "hex") : view;
  const hexDump = useMemo(() => {
    if (!ok || mode !== "hex") return "";
    const b = ok.bytes.subarray(0, 64 * 1024);
    const lines: string[] = [];
    for (let i = 0; i < b.length; i += 16) {
      const row = b.subarray(i, i + 16);
      const hx = toHex(row).replace(/(..)/g, "$1 ").padEnd(48, " ");
      const asc = Array.from(row, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : ".")).join("");
      lines.push(`${i.toString(16).padStart(8, "0")}  ${hx} ${asc}`);
    }
    return lines.join("\n");
  }, [ok, mode]);

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.inputLabel}>
          <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea className="code-field min-h-40 break-all" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.placeholder} spellCheck={false} dir="ltr" aria-label={t.inputLabel} />
        <ErrorText msg={res?.error} />
      </div>
      <FileDrop c={c} compact hint={t.fileHint} accept=".txt,.b64,.base64,text/plain" onFiles={async (f) => setInput(await f[0].text())} />
      {ok && (
        <>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.size} value={formatBytes(ok.bytes.length)} />
            <Stat label={t.type} value={<span className="break-all text-base">{ok.mime}</span>} />
            <Stat label={t.encoding} value={ok.printable ? "UTF-8" : t.binary} />
          </Stats>
          <div className="panel flex flex-wrap items-center gap-3">
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: "auto", label: t.auto },
                { value: "text", label: t.text },
                { value: "hex", label: "Hex" },
              ]}
              label={t.view}
            />
            <div className="ms-auto flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="primary" className="gap-1.5" onClick={() => download(new Blob([ok.bytes as BlobPart], { type: ok.mime }), `decoded.${ok.ext}`)}>
                <Download size={15} aria-hidden="true" />
                {t.downloadFile} (.{ok.ext})
              </Button>
              {mode === "text" && <CopyButton text={ok.text} c={c} />}
            </div>
          </div>
          {isImage && imgUrl && (
            <div className="panel grid place-items-center bg-surface-section">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imgUrl} alt={t.preview} className="max-h-96 max-w-full rounded-lg" />
            </div>
          )}
          <textarea
            readOnly
            value={mode === "text" ? ok.text : hexDump}
            className="code-field min-h-40 bg-surface-section"
            dir={mode === "hex" ? "ltr" : "auto"}
            aria-label={c.output}
            spellCheck={false}
          />
          {mode === "hex" && ok.bytes.length > 64 * 1024 && <p className="text-xs text-text-tertiary">{t.hexCut}</p>}
        </>
      )}
    </div>
  );
}
