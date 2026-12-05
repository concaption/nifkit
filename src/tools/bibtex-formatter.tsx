"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, MoreOptions, Panel, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cleanBib, parseBib, writeBib, type CleanOpts, type Protect, type SortBy } from "./_latex/bibtex";
import { formatBibliography, formatCitations, toCslJson, toRis, type Style } from "./_latex/cite";

const SAMPLE = `@article{LeCun_2015, title={Deep learning}, volume={521}, DOI={https://doi.org/10.1038/nature14539}, number={7553}, journal={Nature}, author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey}, year={2015}, month=May, pages={436-444} }

@inproceedings{vaswani,
  title={Attention is All you Need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, {\\L}ukasz and Polosukhin, Illia},
  booktitle={Advances in Neural Information Processing Systems},
  volume={30},
  year={2017}
}

@article{dup,
  author = "Yann LeCun and Yoshua Bengio and Geoffrey Hinton",
  title = "Deep Learning",
  journal = {Nature},
  year = 2015,
  doi = {10.1038/nature14539},
  abstract = {Deep learning allows computational models that are composed of multiple processing layers...}
}

@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The TeXbook},
  publisher = {Addison-Wesley},
  year      = {1984}
}`;

type View = "bibtex" | "refs" | "cites" | "csl" | "ris";

export default function BibtexFormatter({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const [sort, setSort] = useState<SortBy>("author");
  const [dedupe, setDedupe] = useState(true);
  const [normalizeKeys, setNormalizeKeys] = useState(false);
  const [protect, setProtect] = useState<Protect>("acronyms");
  const [dropEmpty, setDropEmpty] = useState(true);
  const [drop, setDrop] = useState("abstract, file, mendeley-tags, annote");
  const [pagesDash, setPagesDash] = useState(true);
  const [monthMacros, setMonthMacros] = useState(true);
  const [doiBare, setDoiBare] = useState(true);
  const [fieldOrder, setFieldOrder] = useState(true);
  const [align, setAlign] = useState(true);
  const [view, setView] = useState<View>("bibtex");
  const [style, setStyle] = useState<Style>("apa");
  const [html, setHtml] = useState(false);
  const [conv, setConv] = useState<{ text: string; err: string | null; busy: boolean }>({ text: "", err: null, busy: false });

  const bib = useMemo(() => parseBib(src), [src]);
  const opts: CleanOpts = { sort, dedupe, normalizeKeys, protect, dropEmpty, dropFields: drop.split(/[\s,]+/).filter(Boolean), pagesDash, monthMacros, doiBare, fieldOrder, align, indent: "  " };
  const { entries, report } = useMemo(() => cleanBib(bib, opts), [bib, sort, dedupe, normalizeKeys, protect, dropEmpty, drop, pagesDash, monthMacros, doiBare, fieldOrder, align]); // eslint-disable-line react-hooks/exhaustive-deps
  const cleaned = useMemo(() => writeBib(entries, opts, bib.strings, bib.preambles), [entries, bib, align]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conversions with citation-js run on the cleaned BibTeX, loaded only when one of those views is opened.
  useEffect(() => {
    if (view === "bibtex" || !cleaned.trim()) return;
    let live = true;
    setConv((s) => ({ ...s, busy: true, err: null }));
    const id = setTimeout(async () => {
      try {
        const text = view === "refs" ? (await formatBibliography(cleaned, style, html ? "html" : "text")).out : view === "cites" ? await formatCitations(cleaned, style) : view === "csl" ? await toCslJson(cleaned) : await toRis(cleaned);
        if (live) setConv({ text, err: null, busy: false });
      } catch (e) {
        if (live) setConv({ text: "", err: fmt(t.convertError, { msg: e instanceof Error ? e.message : String(e) }), busy: false });
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [view, cleaned, style, html, t.convertError]);

  const issueText = (code: string, vars?: Record<string, string | number>) => fmt(t["issue_" + code] ?? code, vars ?? {});
  const outText = view === "bibtex" ? cleaned : conv.text;
  const outName = view === "bibtex" ? "references.bib" : view === "csl" ? "references.json" : view === "ris" ? "references.ris" : html && view === "refs" ? "references.html" : "references.txt";

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.sort}
          value={sort}
          onChange={(v) => setSort(v as SortBy)}
          containerClassName="w-44"
          options={[
            { value: "none", label: t.sortNone },
            { value: "author", label: t.sortAuthor },
            { value: "year", label: t.sortYear },
            { value: "key", label: t.sortKey },
            { value: "type", label: t.sortType },
          ]}
        />
        <Select
          label={t.protect}
          value={protect}
          onChange={(v) => setProtect(v as Protect)}
          containerClassName="w-56"
          options={[
            { value: "none", label: t.protectNone },
            { value: "acronyms", label: t.protectAcronyms },
            { value: "capitals", label: t.protectCapitals },
          ]}
        />
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        <Check label={t.normalizeKeys} v={normalizeKeys} set={setNormalizeKeys} />
        <MoreOptions c={c}>
          <div className="w-64">
            <Input label={t.dropFields} value={drop} onChange={(e) => setDrop(e.target.value)} dir="ltr" />
          </div>
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.pagesDash} v={pagesDash} set={setPagesDash} />
          <Check label={t.monthMacros} v={monthMacros} set={setMonthMacros} />
          <Check label={t.doiBare} v={doiBare} set={setDoiBare} />
          <Check label={t.fieldOrder} v={fieldOrder} set={setFieldOrder} />
          <Check label={t.align} v={align} set={setAlign} />
        </MoreOptions>
      </Controls>

      <Stats>
        <Stat label={t.statEntries} value={entries.length} live />
        <Stat label={t.statIssues} value={bib.issues.length} />
        <Stat label={t.statDuplicates} value={report.removedDuplicates.length} />
        <Stat label={t.statRenamed} value={report.renamed.length} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="bib-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="bib-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="@article{key, ...}" />
          {bib.issues.length > 0 && (
            <Panel className="mt-3 max-h-64 space-y-1 overflow-auto">
              <p className="text-sm font-medium text-text-primary">{t.issues}</p>
              <ul className="space-y-1 text-sm">
                {bib.issues.map((i, n) => (
                  <li key={n} className={i.code === "missing" || i.code === "unknownType" ? "text-semantic-warning" : "text-semantic-error"}>
                    <span className="me-2 font-mono text-xs text-text-tertiary" dir="ltr">
                      {fmt(t.lineN, { n: i.line })}
                      {i.key ? ` ${i.key}` : ""}
                    </span>
                    {issueText(i.code, i.vars)}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <Segmented
            label={t.output}
            value={view}
            onChange={setView}
            options={[
              { value: "bibtex", label: t.viewBibtex },
              { value: "refs", label: t.viewRefs },
              { value: "cites", label: t.viewCites },
              { value: "csl", label: "CSL-JSON" },
              { value: "ris", label: "RIS" },
            ]}
          />
          {(view === "refs" || view === "cites") && (
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label={t.style}
                value={style}
                onChange={(v) => setStyle(v as Style)}
                containerClassName="w-56"
                options={[
                  { value: "apa", label: "APA 7th" },
                  { value: "mla", label: "MLA 9th" },
                  { value: "chicago", label: t.chicago },
                  { value: "ieee", label: "IEEE" },
                  { value: "harvard", label: t.harvard },
                  { value: "vancouver", label: "Vancouver" },
                ]}
              />
              {view === "refs" && <Check label={t.html} v={html} set={setHtml} />}
            </div>
          )}
          <div>
            <PaneHeader label={view === "bibtex" ? t.cleaned : t.result}>
              <DownloadButton data={outText} filename={outName} c={c} type={view === "csl" ? "application/json" : undefined} />
              <CopyButton text={outText} c={c} />
            </PaneHeader>
            {view === "refs" && !conv.busy && conv.text && (
              <div className="mb-3 space-y-2 rounded-xl border border-border bg-surface-card p-4 text-sm text-text-primary [&_.csl-entry]:mb-2 [&_.csl-entry]:ps-6 [&_.csl-entry]:-indent-6" dir="ltr">
                {html ? <div dangerouslySetInnerHTML={{ __html: conv.text }} /> : conv.text.trim().split("\n").map((l, i) => <p key={i} className="ps-6 -indent-6">{l}</p>)}
              </div>
            )}
            <textarea readOnly className="code-field min-h-80 bg-surface-section" dir="ltr" spellCheck={false} value={view !== "bibtex" && conv.busy ? c.processing : outText} aria-label={t.result} />
            <ErrorText msg={view !== "bibtex" ? conv.err : null} />
            {view !== "bibtex" && <p className="mt-1 text-xs text-text-tertiary">{t.citeNote}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
