"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, FileDrop, PaneHeader, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { countLatex } from "./_latex/texcount";
import { TEMPLATES } from "./_latex/templates";

export default function LatexWordCount({ t, c }: ToolProps) {
  const [src, setSrc] = useState(TEMPLATES.article.files[0].data as string);
  const [includeFootnotes, setIncludeFootnotes] = useState(false);
  const [includeBibliography, setIncludeBibliography] = useState(false);
  const [countNumbers, setCountNumbers] = useState(true);
  const r = useMemo(() => countLatex(src, { includeFootnotes, includeBibliography, countNumbers }), [src, includeFootnotes, includeBibliography, countNumbers]);
  const T = r.total;
  const words = T.text + T.headers + T.captions;

  const summary = [
    fmt(t.sumTotal, { n: words }),
    fmt(t.sumText, { n: T.text }),
    fmt(t.sumHeaders, { n: T.headers }),
    fmt(t.sumCaptions, { n: T.captions }),
    !includeFootnotes ? fmt(t.sumFootnotes, { n: T.footnotes }) : null,
    fmt(t.sumHeadings, { n: T.headings }),
    fmt(t.sumFloats, { n: T.floats }),
    fmt(t.sumInline, { n: T.inline }),
    fmt(t.sumDisplay, { n: T.display }),
    "",
    ...r.sections.map((s) => `${"  ".repeat(Math.max(0, s.level - 1))}${s.title || t.beforeFirst}: ${s.text}+${s.headers}+${s.captions}`),
  ]
    .filter((x) => x !== null)
    .join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.includeFootnotes} v={includeFootnotes} set={setIncludeFootnotes} />
        <Check label={t.includeBibliography} v={includeBibliography} set={setIncludeBibliography} />
        <Check label={t.countNumbers} v={countNumbers} set={setCountNumbers} />
      </Controls>

      <Stats>
        <Stat label={t.words} value={words.toLocaleString()} hint={t.wordsHint} live />
        <Stat label={t.textWords} value={T.text.toLocaleString()} />
        <Stat label={t.headerWords} value={T.headers.toLocaleString()} />
        <Stat label={t.captionWords} value={T.captions.toLocaleString()} />
        {!includeFootnotes && <Stat label={t.footnoteWords} value={T.footnotes.toLocaleString()} />}
        <Stat label={t.inlineMath} value={T.inline.toLocaleString()} />
        <Stat label={t.displayMath} value={T.display.toLocaleString()} />
        <Stat label={t.headings} value={T.headings.toLocaleString()} hint={fmt(t.floatsHint, { n: T.floats })} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.input} htmlFor="lwc-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="lwc-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} />
          <FileDrop c={c} compact accept=".tex,.ltx,.txt" onFiles={(fs) => void fs[0]?.text().then(setSrc)} />
          {!r.hasDocument && src.trim() && <p className="text-xs text-text-tertiary">{t.noDocument}</p>}
        </div>
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.bySection}>
            <CopyButton text={summary} c={c} label={t.copySummary} />
          </PaneHeader>
          <Panel className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-text-secondary">
                  <th className="px-3 py-2 text-start font-medium">{t.section}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.colText}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.colHeaders}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.colCaptions}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.colMath}</th>
                </tr>
              </thead>
              <tbody>
                {r.sections.map((s, i) => (
                  <tr key={i} className="border-b border-border last:border-0">
                    <td className="px-3 py-2 text-text-primary" style={{ paddingInlineStart: `${0.75 + Math.max(0, s.level - 1) * 0.9}rem` }} dir="auto">
                      {s.title || <span className="text-text-tertiary">{t.beforeFirst}</span>}
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">{s.text}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{s.headers}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{s.captions}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{s.inline + s.display}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <p className="text-xs text-text-tertiary">{t.how}</p>
        </div>
      </div>
    </div>
  );
}
