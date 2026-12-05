"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckCircle2, XCircle } from "@/components/icons";
import { FileDrop, PaneHeader, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { ErrorLine } from "./_developer/ErrorLine";
import { useDeferredText } from "./_developer/ui";
import { parseXml, xmlStats } from "./_developer/xml";

const SAMPLE = `<?xml version="1.0"?>
<note>
  <to>Tove</to>
  <from>Jani</from>
  <heading>Reminder</heading>
  <body>Don't forget me this weekend!</body>
</note>`;

export default function XmlValidator({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [file, setFile] = useState<string | null>(null);
  const d = useDeferredText(input);
  const res = useMemo(() => (d.trim() ? parseXml(d) : null), [d]);
  const stats = res?.doc ? xmlStats(res.doc) : null;

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={file ?? t.inputLabel} htmlFor="xml-in">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!input}
            onClick={() => {
              setInput("");
              setFile(null);
            }}
          >
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="xml-in" className="code-field min-h-72" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="ltr" placeholder="<root>...</root>" />
      </div>
      <FileDrop
        c={c}
        compact
        accept=".xml,.svg,.xsd,.xsl,.xslt,.rss,.atom,.plist,.config,.csproj,text/xml,application/xml"
        onFiles={async (f) => {
          setFile(`${f[0].name} · ${formatBytes(f[0].size)}`);
          setInput(await f[0].text());
        }}
      />
      {res && (
        <div className={`panel flex items-start gap-3 ${res.error ? "border-semantic-error/50" : "border-semantic-success/50"}`} role="status">
          {res.error ? <XCircle size={22} className="mt-0.5 shrink-0 text-semantic-error" aria-hidden="true" /> : <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-semantic-success" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className={`font-medium ${res.error ? "text-semantic-error" : "text-semantic-success"}`}>{res.error ? t.invalid : t.valid}</p>
            {res.error && (
              <>
                <p className="mt-1 break-words text-sm text-text-primary">
                  {res.error.line ? fmt(t.errorAt, { line: res.error.line, col: res.error.col ?? "?" }) + " " : ""}
                  {res.error.message}
                </p>
                <ErrorLine src={d} line={res.error.line} col={res.error.col} />
              </>
            )}
          </div>
        </div>
      )}
      {stats && (
        <>
          <Stats className="lg:grid-cols-5">
            <Stat label={t.root} value={<span className="break-all font-mono text-base">{stats.root}</span>} />
            <Stat label={t.elements} value={stats.elements} />
            <Stat label={t.attributes} value={stats.attributes} />
            <Stat label={t.depth} value={stats.depth} />
            <Stat label={t.comments} value={stats.comments} />
          </Stats>
          {stats.namespaces.length > 0 && (
            <div className="panel">
              <span className="label">{t.namespaces}</span>
              <ul className="space-y-1 font-mono text-[13px] text-text-primary" dir="ltr">
                {stats.namespaces.map((n) => (
                  <li key={n} className="break-all">
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.scope}</p>
    </div>
  );
}
