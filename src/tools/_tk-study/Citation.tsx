"use client";
// Citation generator shared by citation-generator and the apa/mla/chicago/harvard landing tools: one form for
// books, web pages and journal articles, the reference entry with italics, the in-text citations, and a
// reference list kept in this browser. Copies as rich text (italics survive in Word and Google Docs) or plain text.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Check as CheckIcon, Copy, Plus, Trash2 } from "@/components/icons";
import { Check, ChipGroup, CopyButton, DownloadButton, Field, Segmented, copyText, fmt, useUrlState, type Common, type ToolProps } from "../kit";
import { STYLES, format, htmlText, plainText, sortKey, type Kind, type Run, type Source, type Style } from "./cite";

const LIST_KEY = "nifkit:citations";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const EMPTY = (kind: Kind): Source => ({ kind, authors: "", title: "", container: "", publisher: "", place: "", edition: "", year: "", date: "", accessed: "", volume: "", issue: "", pages: "", doi: "", url: "" });
const SAMPLES: Record<Kind, Partial<Source>> = {
  book: { authors: "Kahneman, Daniel", title: "Thinking, Fast and Slow", publisher: "Farrar, Straus and Giroux", place: "New York", year: "2011" },
  journal: { authors: "Watson, James D.\nCrick, Francis H. C.", title: "Molecular structure of nucleic acids: A structure for deoxyribose nucleic acid", container: "Nature", volume: "171", issue: "4356", pages: "737-738", year: "1953", doi: "10.1038/171737a0" },
  website: { authors: "=World Health Organization", title: "Physical activity", container: "World Health Organization", date: "2024-06-26", url: "https://www.who.int/news-room/fact-sheets/detail/physical-activity" },
};

async function copyRich(html: string, plain: string) {
  try {
    if (typeof ClipboardItem === "undefined") throw new Error("no rich clipboard");
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) })]);
  } catch {
    await copyText(plain);
  }
}

function RichCopy({ runs, c, label }: { runs: Run[] | Run[][]; c: Common; label: string }) {
  const [done, setDone] = useState(false);
  const many = Array.isArray(runs[0]);
  const list = (many ? runs : [runs]) as Run[][];
  return (
    <Button
      type="button"
      size="sm"
      variant="primary"
      className="gap-1.5"
      disabled={!list.length || !list[0].length}
      onClick={async () => {
        await copyRich(list.map((r) => `<p>${htmlText(r)}</p>`).join(""), list.map(plainText).join("\n\n"));
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      {done ? c.copied : label}
    </Button>
  );
}

function Entry({ runs, hanging = true }: { runs: Run[]; hanging?: boolean }) {
  return (
    <p className={"text-[15px] leading-relaxed text-text-primary [overflow-wrap:anywhere] " + (hanging ? "ps-8 -indent-8" : "")} dir="ltr">
      {runs.map((r, i) => (r.i ? <i key={i}>{r.text}</i> : <span key={i}>{r.text}</span>))}
    </p>
  );
}

export default function Citation({ t, c, style: initialStyle }: ToolProps & { style: Style }) {
  const [style, setStyle] = useState<Style>(initialStyle);
  const [src, setSrc] = useState<Source>(() => ({ ...EMPTY("journal"), ...SAMPLES.journal }));
  const [sentence, setSentence] = useState(false);
  const [list, setList] = useState<Source[]>([]);
  useUrlState({ style: { value: style, set: setStyle, default: initialStyle, parse: (v) => ((STYLES as string[]).includes(v) ? (v as Style) : null) } });
  useEffect(() => {
    setSrc((s) => (s.accessed ? s : { ...s, accessed: today() }));
    try {
      const raw = localStorage.getItem(LIST_KEY);
      if (raw) setList(JSON.parse(raw) as Source[]);
    } catch {}
  }, []);
  const saveList = (l: Source[]) => {
    setList(l);
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(l));
    } catch {}
  };

  const set = (k: keyof Source) => (v: string) => setSrc((s) => ({ ...s, [k]: v }));
  const out = useMemo(() => format(src, style, { sentence }), [src, style, sentence]);
  const empty = !src.title.trim();
  const ordered = useMemo(() => (style === "vancouver" ? list : [...list].sort((a, b) => sortKey(a).localeCompare(sortKey(b)))), [list, style]);
  const refRuns = ordered.map((s, i) => format(s, style, { sentence, n: i + 1 }).entry);

  const input = (k: keyof Source, label: string, opts: { hint?: string; ph?: string; w?: string; ltr?: boolean } = {}) => (
    <div className={opts.w ?? "min-w-0 flex-1 basis-56"}>
      <label className="label" htmlFor={`cite-${k}`}>
        {label}
      </label>
      <input id={`cite-${k}`} className="field" dir={opts.ltr ? "ltr" : "auto"} value={src[k] as string} placeholder={opts.ph} onChange={(e) => set(k)(e.target.value)} />
      {opts.hint && <p className="mt-1 text-xs text-text-tertiary">{opts.hint}</p>}
    </div>
  );

  const kinds: { value: Kind; label: string }[] = [
    { value: "journal", label: t.journal },
    { value: "book", label: t.book },
    { value: "website", label: t.website },
  ];
  const styleName = t[`s_${style}`];

  return (
    <div className="space-y-4">
      <ChipGroup label={t.style} value={style} onChange={setStyle} options={STYLES.map((s) => ({ value: s, label: t[`s_${s}`] }))} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="panel space-y-3" aria-label={t.source}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented label={t.source} value={src.kind} onChange={(k) => setSrc((s) => ({ ...s, kind: k as Kind }))} options={kinds} />
            <div className="flex gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setSrc({ ...EMPTY(src.kind), ...SAMPLES[src.kind], accessed: today() })}>
                {c.trySample}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSrc({ ...EMPTY(src.kind), accessed: today() })}>
                {c.clear}
              </Button>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="cite-authors">
              {t.authors}
            </label>
            <textarea id="cite-authors" className="field min-h-[4.5rem] py-2" rows={3} dir="auto" value={src.authors} placeholder={"Watson, James D.\nCrick, Francis"} onChange={(e) => set("authors")(e.target.value)} />
            <p className="mt-1 text-xs text-text-tertiary">{t.authorsHint}</p>
          </div>
          <div className="flex flex-wrap gap-3">{input("title", src.kind === "website" ? t.pageTitle : src.kind === "journal" ? t.articleTitle : t.bookTitle)}</div>
          {src.kind === "journal" && (
            <div className="flex flex-wrap gap-3">
              {input("container", t.journalName)}
              {input("year", t.year, { w: "w-24", ltr: true })}
              {input("volume", t.volume, { w: "w-20", ltr: true })}
              {input("issue", t.issue, { w: "w-20", ltr: true })}
              {input("pages", t.pages, { w: "w-28", ltr: true, ph: "12-34" })}
              {input("doi", t.doi, { ltr: true, ph: "10.1000/xyz123" })}
              {input("url", t.url, { ltr: true, hint: t.urlHint })}
            </div>
          )}
          {src.kind === "book" && (
            <div className="flex flex-wrap gap-3">
              {input("publisher", t.publisher)}
              {input("place", t.place, { hint: t.placeHint })}
              {input("year", t.year, { w: "w-24", ltr: true })}
              {input("edition", t.edition, { w: "w-24", ltr: true, ph: "2" })}
              {input("doi", t.doiOrUrl, { ltr: true })}
            </div>
          )}
          {src.kind === "website" && (
            <div className="flex flex-wrap gap-3">
              {input("container", t.siteName)}
              {input("url", t.url, { ltr: true })}
              <div className="w-full sm:w-auto sm:min-w-48">
                <DatePicker label={t.published} value={src.date} onChange={set("date")} clearable />
              </div>
              <div className="w-full sm:w-auto sm:min-w-48">
                <DatePicker label={t.accessed} value={src.accessed} onChange={set("accessed")} clearable />
              </div>
            </div>
          )}
          {style === "apa" && <Check label={t.sentenceCase} v={sentence} set={setSentence} />}
        </section>

        <section className="space-y-4 lg:sticky lg:top-20 lg:self-start" aria-live="polite">
          <div className="panel space-y-3 border-brand-primary/30 bg-brand-primary-light/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{fmt(t.reference, { style: styleName })}</h2>
              <div className="flex flex-wrap gap-1.5">
                <RichCopy runs={out.entry} c={c} label={c.copy} />
                <CopyButton text={plainText(out.entry)} c={c} label={t.copyPlain} />
              </div>
            </div>
            {empty ? <p className="text-sm text-text-tertiary">{t.empty}</p> : <Entry runs={out.entry} />}
            {!empty && (
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => saveList([...list, src])}>
                <Plus size={15} aria-hidden="true" />
                {t.addToList}
              </Button>
            )}
          </div>
          {!empty && (
            <div className="panel space-y-2 text-sm">
              {[
                [t.inText, out.inText],
                [t.narrative, out.narrative],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-text-secondary">{k}</span>
                  <span className="flex items-center gap-2">
                    <code className="rounded bg-surface-section px-2 py-0.5 text-[13px] text-text-primary" dir="ltr">
                      {v}
                    </code>
                    <CopyButton text={v} c={c} />
                  </span>
                </div>
              ))}
              {style === "vancouver" && <p className="text-xs text-text-tertiary">{t.vancouverNote}</p>}
              {style === "mla" && <p className="text-xs text-text-tertiary">{t.mlaNote}</p>}
              {out.note && (
                <div className="space-y-1 border-t border-border pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-secondary">{t.footnote}</span>
                    <RichCopy runs={out.note} c={c} label={c.copy} />
                  </div>
                  <Entry runs={out.note} hanging={false} />
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {list.length > 0 && (
        <section className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{fmt(t.list, { n: list.length, style: styleName })}</h2>
            <div className="flex flex-wrap gap-1.5">
              <RichCopy runs={refRuns} c={c} label={t.copyAll} />
              <DownloadButton c={c} data={refRuns.map(plainText).join("\n\n")} filename={`references-${style}.txt`} />
              <Button size="sm" variant="ghost" onClick={() => saveList([])}>
                {t.clearList}
              </Button>
            </div>
          </div>
          <ol className="space-y-2">
            {ordered.map((s, i) => (
              <li key={i} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Entry runs={refRuns[i]} />
                </div>
                <IconButton label={t.remove} size="sm" variant="ghost" onClick={() => saveList(list.filter((x) => x !== s))}>
                  <Trash2 size={15} />
                </IconButton>
              </li>
            ))}
          </ol>
          <p className="text-xs text-text-tertiary">{t.listNote}</p>
        </section>
      )}
    </div>
  );
}
