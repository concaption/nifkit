"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Search } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, PaneHeader, fmt, type ToolProps } from "./kit";
import { cleanBib, parseBib, writeBib } from "./_latex/bibtex";

const SAMPLE = `10.1038/nature14539
https://doi.org/10.1145/3065386
arXiv:1706.03762`;

/** Pull DOIs (and arXiv ids, which have DataCite DOIs) out of free text. */
export function extractDois(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const s = raw.trim().replace(/[).,;]+$/, "");
    if (!s) continue;
    const ax = s.match(/^(?:arxiv:|https?:\/\/arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5})(?:v\d+)?/i);
    if (ax) {
      out.push(`10.48550/arXiv.${ax[1]}`);
      continue;
    }
    const m = s.match(/10\.\d{4,9}\/[^\s"<>]+/);
    if (m) out.push(decodeURIComponent(m[0]));
  }
  return [...new Set(out)];
}

type Row = { doi: string; bib?: string; err?: string };

export default function DoiToBibtex({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [tidy, setTidy] = useState(true);
  const [keys, setKeys] = useState(true);
  const dois = extractDois(text);

  async function run() {
    setBusy(true);
    setRows([]);
    const out: Row[] = [];
    for (const doi of dois.slice(0, 100)) {
      try {
        const res = await fetch(`https://doi.org/${encodeURI(doi)}`, { headers: { Accept: "application/x-bibtex; charset=utf-8" } });
        if (res.status === 404) throw new Error(t.notFound);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const bib = (await res.text()).trim();
        if (!bib.startsWith("@")) throw new Error(t.notBibtex);
        out.push({ doi, bib });
      } catch (e) {
        out.push({ doi, err: e instanceof Error ? e.message : String(e) });
      }
      setRows([...out]);
    }
    setBusy(false);
  }

  const raw = rows.filter((r) => r.bib).map((r) => r.bib!).join("\n\n");
  let result = raw;
  if (raw && tidy) {
    const parsed = parseBib(raw);
    const { entries } = cleanBib(parsed, { sort: "none", dedupe: true, normalizeKeys: keys, protect: "acronyms", dropEmpty: true, dropFields: [], pagesDash: true, monthMacros: true, doiBare: true, fieldOrder: true, align: true, indent: "  " });
    result = writeBib(entries, { align: true, indent: "  " });
  }

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.input} htmlFor="doi-in">
          <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="doi-in" className="code-field min-h-32" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="10.1038/nature14539" />
        <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
      </div>
      <Controls>
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!dois.length} onClick={run}>
          <Search size={15} aria-hidden="true" />
          {fmt(t.fetch, { n: dois.length })}
        </Button>
        <Check label={t.tidy} v={tidy} set={setTidy} />
        <Check label={t.keys} v={keys} set={setKeys} disabled={!tidy} />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>

      {rows.some((r) => r.err) && (
        <ul className="space-y-1 text-sm">
          {rows
            .filter((r) => r.err)
            .map((r) => (
              <li key={r.doi} className="text-semantic-error">
                <code dir="ltr">{r.doi}</code>: {r.err}
              </li>
            ))}
        </ul>
      )}

      <div>
        <PaneHeader label={fmt(t.output, { n: rows.filter((r) => r.bib).length })}>
          <DownloadButton data={result} filename="references.bib" c={c} />
          <CopyButton text={result} c={c} />
        </PaneHeader>
        <textarea readOnly className="code-field min-h-72 bg-surface-section" dir="ltr" spellCheck={false} value={result} aria-label={t.outputLabel} />
      </div>
    </div>
  );
}
