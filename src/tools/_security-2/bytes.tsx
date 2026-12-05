"use client";
// Byte field: shows bytes as base64 or hex, accepts either when typed or pasted.
import { b64ToBytes, bytesToB64, hex, hexToBytes } from "./asn1";
import { CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";

export type Enc = "base64" | "hex";
export const encode = (b: Uint8Array | null, enc: Enc) => (b ? (enc === "hex" ? hex(b) : bytesToB64(b)) : "");
export function decodeBytes(s: string): Uint8Array | null {
  const t = s.trim();
  if (!t) return null;
  try {
    if (/^[0-9a-f\s]+$/i.test(t) && t.replace(/\s/g, "").length % 2 === 0) return hexToBytes(t);
    return b64ToBytes(t);
  } catch {
    return null;
  }
}

export function BytesField({ id, label, value, onChange, c, readOnly, rows = 3, filename, sizeLabel }: { id: string; label: string; value: string; onChange?: (s: string) => void; c: Common; readOnly?: boolean; rows?: number; filename?: string; sizeLabel?: string }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label} htmlFor={id}>
        {sizeLabel && <span className="text-xs text-text-tertiary">{sizeLabel}</span>}
        {filename && <DownloadButton data={value} filename={filename} c={c} />}
        <CopyButton text={value} c={c} />
      </PaneHeader>
      <textarea
        id={id}
        rows={rows}
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange?.(e.target.value)}
        spellCheck={false}
        dir="ltr"
        className={`field resize-y break-all font-mono text-[12px] leading-5 ${readOnly ? "bg-surface-section" : ""}`}
      />
    </div>
  );
}
