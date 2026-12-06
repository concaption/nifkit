"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { ChipGroup, DataTable, EmptyState, FileDrop, KeyValue, fmt, formatBytes, type ToolProps } from "./kit";
import { sniff } from "./_developer/b64";
import { MIMES } from "./_developer/mimes";
import { CopyIcon } from "./_developer/ui";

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
        <ChipGroup label={t.mimeType} value={top} onChange={setTop} options={TOP.map((k) => ({ value: k, label: k === "all" ? t.all : k }))} />
      </div>
      {asMime && (
        <div className="panel">
          <p className="text-sm text-text-secondary">{fmt(t.extensionsFor, { mime: asMime })}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{exts.length ? exts.map((e) => <Badge key={e} variant="brand"><span dir="ltr">{e}</span></Badge>) : <span className="text-sm text-text-tertiary">{t.none}</span>}</div>
        </div>
      )}
      {rows.length ? (
        <DataTable
          caption={t.mimeType}
          maxHeight="28rem"
          rows={rows.slice(0, 300)}
          rowKey={([ext]) => ext}
          columns={[
            { header: t.extension, mono: true, render: ([ext]) => `.${ext}` },
            { header: t.mimeType, mono: true, wrap: true, render: ([, mime]) => mime },
            { header: "", align: "end", width: "3rem", render: ([, mime]) => <CopyIcon text={mime} c={c} /> },
          ]}
        />
      ) : (
        <EmptyState title={t.none} />
      )}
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
          <KeyValue
            framed
            mono
            items={[
                [t.fileName, file.name],
                [t.size, formatBytes(file.size)],
                [t.byExtension, MIMES.find(([e]) => e === file.name.split(".").pop()?.toLowerCase())?.[1] ?? t.unknown],
                [t.byBrowser, file.type || t.unknown],
                [t.byContent, file.sniffed ?? t.unknown],
            ]}
          />
        )}
      </div>
    </div>
  );
}
