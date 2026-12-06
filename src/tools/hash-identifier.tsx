"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton, DataTable, PaneHeader, fmt, type ToolProps } from "./kit";
import { analyse } from "./_hashes-crypto/identify";

const SAMPLE = [
  "5d41402abc4b2a76b9719d911017c592",
  "$2y$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW",
  "$apr1$r31.....$HqJZimcKQFAMYayBlzkrA/",
  "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
  "root:$6$abcdefgh$yVfUwsw5T.JApa8POvClA1pQ5peiq97DUNyXCZN5IrF.BMSkiaLQ5kvpuEm/VQ1Tvh/KV2TcaWh8qinoW5dhA1:19000:0:99999:7:::",
].join("\n");

export default function HashIdentifier({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const rows = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 500)
        .map(analyse),
    [text],
  );
  const charsetLabel = { hex: t.csHex, base64: t.csBase64, crypt: t.csCrypt, other: t.csOther };
  const summary = rows.map((r) => `${r.input}\t${r.candidates[0]?.name ?? t.unknown}`).join("\n");

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.hashes} htmlFor="hid-in" />
        <textarea id="hid-in" className="field min-h-36 resize-y font-mono text-[13px]" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} spellCheck={false} />
        <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-secondary">{fmt(t.count, { n: rows.length })}</span>
          <CopyButton text={summary} c={c} label={t.copySummary} />
        </div>
      )}

      <div className="space-y-3" aria-live="polite">
        {rows.map((r, i) => (
          <div key={i} className="panel">
            <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
              {r.input}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {r.user && <Badge>{fmt(t.user, { u: r.user })}</Badge>}
              <Badge>{fmt(t.length, { n: r.length })}</Badge>
              <Badge>{charsetLabel[r.charset]}</Badge>
              {r.bits && r.charset === "hex" && <Badge>{fmt(t.bits, { n: r.bits })}</Badge>}
            </div>
            {r.candidates.length ? (
              <DataTable
                framed={false}
                dense
                maxHeight={null}
                className="mt-3 overflow-hidden rounded-xl border border-border"
                rows={r.candidates.map((cand, j) => ({ cand, j }))}
                columns={[
                  {
                    key: "name",
                    header: t.algorithm,
                    wrap: true,
                    render: ({ cand, j }) => (
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {cand.name}
                        {j === 0 && r.candidates.length > 1 && <Badge variant="brand">{t.mostLikely}</Badge>}
                        {cand.note === "kdf" && <Badge variant="success">{t.slowHash}</Badge>}
                      </span>
                    ),
                  },
                  { key: "hc", header: t.hashcat, mono: true, className: "text-text-secondary", render: ({ cand }) => cand.hashcat ?? "-" },
                  { key: "john", header: t.john, mono: true, className: "text-text-secondary", render: ({ cand }) => cand.john ?? "-" },
                ]}
              />
            ) : (
              <p className="mt-3 text-sm text-text-secondary">{t.unknownHelp}</p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
