"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { FileDrop, fmt, formatBytes, type ToolProps } from "./kit";
import { sniff } from "./_developer/b64";
import { MIMES } from "./_developer/mimes";
import { CopyIcon, KV, Table, td } from "./_developer/ui";

const TOP = ["all", "text", "image", "audio", "video", "font", "application", "model"] as const;

export default function MimeLookup({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [top, setTop] = useState<(typeof TOP)[number]>("all");
  const [file, setFile] = useState<{ name: string; size: number; type: string; sniffed: string | null } | null>(null);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^\*?\./, "");
    return MIMES.filter(([ext, mime]) => (top === "all" || mime.startsWith(top + "/")) && (!s || ext === s || ext.startsWith(s) || mime.includes(s))).sort(([a], [b]) => {
      // exact extension matches first
      const s2 = q.trim().toLowerCase().replace(/^\*?\./, "");
      return (a === s2 ? -1 : 0) - (b === s2 ? -1 : 0) || a.localeCompare(b);
    });
  }, [q, top]);

  // Reverse view: one MIME type -> all its extensions
  const asMime = /^[a-z]+\/[\w.+-]+$/i.test(q.trim()) ? q.trim().toLowerCase() : null;
  const exts = asMime ? MIMES.filter(([, m]) => m === asMime).map(([e]) => "." + e) : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        <div className="flex flex-wrap gap-1.5">
          {TOP.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={top === k}
              onClick={() => setTop(k)}
              className={`min-h-9 rounded-full border px-3 py-1 text-sm transition-colors ${top === k ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover"}`}
            >
              {k === "all" ? t.all : k}
            </button>
          ))}
        </div>
      </div>
      {asMime && (
        <div className="panel">
          <p className="text-sm text-text-secondary">{fmt(t.extensionsFor, { mime: asMime })}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{exts.length ? exts.map((e) => <Badge key={e} variant="brand"><span dir="ltr">{e}</span></Badge>) : <span className="text-sm text-text-tertiary">{t.none}</span>}</div>
        </div>
      )}
      <Table head={[t.extension, t.mimeType, ""]} className="max-h-[28rem]">
        {rows.slice(0, 300).map(([ext, mime]) => (
          <tr key={ext}>
            <td className={`${td} font-mono`} dir="ltr">
              .{ext}
            </td>
            <td className={`${td} break-all font-mono`} dir="ltr">
              {mime}
            </td>
            <td className={`${td} w-12 text-end`}>
              <CopyIcon text={mime} c={c} />
            </td>
          </tr>
        ))}
      </Table>
      {!rows.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-text-primary">{t.detectTitle}</h3>
        <FileDrop
          c={c}
          compact
          hint={t.detectHint}
          onFiles={async (f) => {
            const x = f[0];
            const head = new Uint8Array(await x.slice(0, 512).arrayBuffer());
            setFile({ name: x.name, size: x.size, type: x.type, sniffed: sniff(head)?.mime ?? null });
          }}
        />
        {file && (
          <div className="panel">
            <KV
              rows={[
                [t.fileName, file.name],
                [t.size, formatBytes(file.size)],
                [t.byExtension, MIMES.find(([e]) => e === file.name.split(".").pop()?.toLowerCase())?.[1] ?? t.unknown],
                [t.byBrowser, file.type || t.unknown],
                [t.byContent, file.sniffed ?? t.unknown],
              ]}
            />
          </div>
        )}
      </div>
    </div>
  );
}
