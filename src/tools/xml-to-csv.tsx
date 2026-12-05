"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { flatten, repeatingPaths, rowsToTable, selectPath, type XEl } from "./_web-dev-3/data";
import { toCsv } from "./csv";
import { TextInput } from "./_text/TextInput";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<catalog>
  <book id="bk101" lang="en">
    <author>Gambardella, Matthew</author>
    <title>XML Developer's Guide</title>
    <genre>Computer</genre>
    <price currency="USD">44.95</price>
    <published>2000-10-01</published>
    <tags><tag>xml</tag><tag>reference</tag></tags>
  </book>
  <book id="bk102" lang="en">
    <author>Ralls, Kim</author>
    <title>Midnight Rain</title>
    <genre>Fantasy</genre>
    <price currency="USD">5.95</price>
    <published>2000-12-16</published>
  </book>
  <book id="bk103" lang="fr">
    <author>Corets, Eva</author>
    <title>Maeve Ascendant</title>
    <genre>Fantasy</genre>
    <price currency="EUR">5.95</price>
    <published>2000-11-17</published>
    <tags><tag>series</tag></tags>
  </book>
</catalog>`;

const DELIMS: Record<string, string> = { comma: ",", semicolon: ";", tab: "\t" };

export default function XmlToCsv({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [path, setPath] = useState("");
  const [attrs, setAttrs] = useState(true);
  const [delim, setDelim] = useState("comma");
  const [bom, setBom] = useState(false);
  const text = useDeferredValue(s);
  const parsed = useMemo(() => {
    if (!text.trim()) return { err: null as string | null, root: null as Element | null, paths: [] as { path: string; count: number }[] };
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const pe = doc.getElementsByTagName("parsererror")[0];
    if (pe) return { err: fmt(t.badXml, { msg: (pe.textContent ?? "").split("\n").filter(Boolean).slice(0, 2).join(" ") }), root: null, paths: [] };
    const root = doc.documentElement;
    return { err: null, root, paths: repeatingPaths(root as unknown as XEl) };
  }, [text, t]);
  const chosen = parsed.paths.some((p) => p.path === path) ? path : parsed.paths[0]?.path ?? (parsed.root ? parsed.root.tagName + "/" + (parsed.root.children[0]?.tagName ?? "") : "");
  const table = useMemo(() => {
    if (!parsed.root || !chosen) return { head: [] as string[], body: [] as string[][] };
    const recs = selectPath(parsed.root as unknown as XEl, chosen);
    return rowsToTable(recs.map((r) => flatten(r, { attrs, attrPrefix: "@", sep: "/", joinRepeats: "; " })));
  }, [parsed.root, chosen, attrs]);
  const csv = table.head.length ? (bom ? "\uFEFF" : "") + toCsv([table.head, ...table.body], DELIMS[delim]) : "";
  return (
    <div className="space-y-4">
      <Controls>
        {parsed.paths.length > 0 && (
          <Select label={t.record} value={chosen} onChange={setPath} options={parsed.paths.slice(0, 50).map((p) => ({ value: p.path, label: `${p.path} (${p.count})` }))} containerClassName="min-w-56" />
        )}
        <Segmented
          label={t.delimiter}
          showLabel
          value={delim}
          onChange={setDelim}
          options={[
            { value: "comma", label: t.comma },
            { value: "semicolon", label: t.semicolon },
            { value: "tab", label: t.tab },
          ]}
        />
        <Check label={t.attrs} v={attrs} set={setAttrs} />
        <Check label={t.bom} v={bom} set={setBom} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput value={s} set={setS} c={c} label="XML" openLabel={t.openFile} accept=".xml,.rss,.atom,.svg,.kml,.gpx,text/xml,application/xml" example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} mono className="min-h-72" />
        <div className="min-w-0">
          <PaneHeader label="CSV">
            <DownloadButton data={csv} filename="data.csv" type="text/csv;charset=utf-8" c={c} disabled={!csv} />
            <CopyButton text={csv} c={c} />
          </PaneHeader>
          <textarea readOnly value={csv} spellCheck={false} dir="ltr" aria-label="CSV" className="code-field min-h-72 bg-surface-section" />
          <ErrorText msg={parsed.err} />
          {!parsed.err && table.head.length > 0 && <p className="mt-2 text-sm text-text-secondary">{fmt(t.summary, { rows: table.body.length.toLocaleString(), cols: table.head.length })}</p>}
        </div>
      </div>
      {table.head.length > 0 && (
        <Panel className="min-w-0">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.preview}</h2>
          <div className="max-h-96 overflow-auto" dir="ltr">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 bg-surface-card">
                <tr>
                  {table.head.map((h) => (
                    <th key={h} className="border-b border-border px-2 py-1.5 text-start font-mono text-xs font-medium text-text-secondary">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.body.slice(0, 200).map((r, i) => (
                  <tr key={i} className="border-b border-border last:border-0">
                    {r.map((v, j) => (
                      <td key={j} className="max-w-xs truncate px-2 py-1.5 text-text-primary" title={v}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.body.length > 200 && <p className="mt-2 text-xs text-text-tertiary">{fmt(t.previewLimit, { n: table.body.length.toLocaleString() })}</p>}
        </Panel>
      )}
    </div>
  );
}
