"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Upload } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, DownloadButton, MoreOptions, PaneHeader, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { EMOJI, INVISIBLE, SPACES, fancyToPlain, straightDashes, straightEllipsis, straightQuotes } from "./_text/clean";
import { detectKind, markdownToText, type InputKind } from "./_tk-dev/text";
import { htmlToText } from "./_tk-dev/html";
import { Select } from "@/components/ui/Select";
import { markdownToPlain, type MdTextOpts } from "./_tk-rc-dev/md2text";

type Mode = "auto" | InputKind;

const SAMPLE = `<h2>Quarterly <b>update</b></h2>
<p>Revenue grew <strong>18%</strong> and churn fell to <em>2.1%</em>. Read the <a href="https://example.com/report">full report</a>.</p>
<ul><li>𝗡𝗲𝘄 𝗵𝗶𝗿𝗲𝘀: 4</li><li>“Launch” moved to May</li></ul>`;

export default function RemoveFormatting({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [mode, setMode] = useState<Mode>("auto");
  const [fancy, setFancy] = useState(true);
  const [invisible, setInvisible] = useState(true);
  const [quotes, setQuotes] = useState(true);
  const [dashes, setDashes] = useState(false);
  const [spaces, setSpaces] = useState(true);
  const [links, setLinks] = useState(false);
  const [lists, setLists] = useState(true);
  const [emoji, setEmoji] = useState(false);
  const [pasted, setPasted] = useState(false);
  // Markdown: an accurate token-based converter (marked, loaded on demand); the quick regex one covers the first paint.
  const [lex, setLex] = useState<((src: string) => unknown[]) | null>(null);
  const [mdLinks, setMdLinks] = useState<MdTextOpts["links"]>("drop");
  const [mdTables, setMdTables] = useState<MdTextOpts["tables"]>("aligned");
  const [mdHeadings, setMdHeadings] = useState<MdTextOpts["headings"]>("plain");
  const [mdCode, setMdCode] = useState<MdTextOpts["code"]>("keep");
  const [mdImages, setMdImages] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  useUrlState({ mode: { value: mode, set: (v) => {
        if (["auto", "html", "markdown", "plain"].includes(v)) setMode(v as Mode);
      }, default: "auto" } });

  const [deferred, setDeferred] = useState(input);
  useEffect(() => {
    if (input.length < 200_000) return setDeferred(input);
    const id = setTimeout(() => setDeferred(input), 250);
    return () => clearTimeout(id);
  }, [input]);

  const kind: InputKind = mode === "auto" ? detectKind(deferred) : mode;
  useEffect(() => {
    if (kind !== "markdown" || lex) return;
    let live = true;
    import("marked").then(
      (m) => live && setLex(() => (src: string) => m.marked.lexer(src) as unknown[]),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [kind, lex]);
  const output = useMemo(() => {
    if (!deferred) return "";
    let s = kind === "html" ? htmlToText(deferred, { keepLinks: links, keepLists: lists }) : kind === "markdown" ? (lex ? markdownToPlain(deferred, lex, { links: mdLinks, lists, tables: mdTables, headings: mdHeadings, code: mdCode, images: mdImages ? "alt" : "drop" }) : markdownToText(deferred, { keepLinks: mdLinks !== "drop", keepLists: lists })) : deferred;
    if (kind === "plain" && !lists) s = s.replace(/^(\s*)(?:[-*+•]|\d{1,3}[.)])\s+/gm, "$1");
    if (fancy) s = fancyToPlain(s, { combining: true, keepAccents: true, upsideDown: false });
    if (invisible) s = s.replace(INVISIBLE, "");
    if (spaces) s = s.replace(SPACES, " ").replace(/[ \t]{2,}/g, " ");
    if (quotes) s = straightQuotes(s);
    if (dashes) s = straightEllipsis(straightDashes(s));
    if (emoji) s = s.replace(EMOJI, "").replace(/ {2,}/g, " ");
    return s.trim();
  }, [deferred, kind, fancy, invisible, quotes, dashes, spaces, links, lists, emoji, lex, mdLinks, mdTables, mdHeadings, mdCode, mdImages]);

  const kindLabel = { html: t.kindHtml, markdown: t.kindMarkdown, plain: t.kindPlain }[kind];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.inputType}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "auto", label: t.auto },
            { value: "html", label: "HTML" },
            { value: "markdown", label: "Markdown" },
            { value: "plain", label: t.kindPlain },
          ]}
        />
        <Check label={t.fancy} v={fancy} set={setFancy} />
        <Check label={t.quotes} v={quotes} set={setQuotes} />
        <MoreOptions c={c} className="basis-full">
          <Check label={t.invisible} v={invisible} set={setInvisible} />
          <Check label={t.spaces} v={spaces} set={setSpaces} />
          <Check label={t.dashes} v={dashes} set={setDashes} />
          <Check label={t.lists} v={lists} set={setLists} />
          {kind !== "markdown" && <Check label={t.links} v={links} set={setLinks} />}
          <Check label={t.emoji} v={emoji} set={setEmoji} />
        </MoreOptions>
        {kind === "markdown" && (
          <div className="flex basis-full flex-wrap items-end gap-3">
            <Select size="sm" label={t.mdLinks} value={mdLinks} onChange={(v) => setMdLinks(v as MdTextOpts["links"])} containerClassName="w-full sm:w-52" options={[{ value: "drop", label: t.mdLinksDrop }, { value: "inline", label: t.mdLinksInline }, { value: "footnotes", label: t.mdLinksNotes }]} />
            <Select size="sm" label={t.mdTables} value={mdTables} onChange={(v) => setMdTables(v as MdTextOpts["tables"])} containerClassName="w-full sm:w-44" options={[{ value: "aligned", label: t.mdTablesAligned }, { value: "tabs", label: t.mdTablesTabs }]} />
            <Select size="sm" label={t.mdHeadings} value={mdHeadings} onChange={(v) => setMdHeadings(v as MdTextOpts["headings"])} containerClassName="w-full sm:w-44" options={[{ value: "plain", label: t.mdHeadPlain }, { value: "upper", label: t.mdHeadUpper }, { value: "underline", label: t.mdHeadUnderline }]} />
            <Select size="sm" label={t.mdCode} value={mdCode} onChange={(v) => setMdCode(v as MdTextOpts["code"])} containerClassName="w-full sm:w-44" options={[{ value: "keep", label: t.mdCodeKeep }, { value: "indent", label: t.mdCodeIndent }, { value: "drop", label: t.mdCodeDrop }]} />
            <Check label={t.mdImages} v={mdImages} set={setMdImages} />
          </div>
        )}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={c.input} htmlFor="rf-in">
            {!input && (
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setInput(SAMPLE)}>
                <Sparkles size={15} aria-hidden="true" />
                {c.trySample}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => file.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {c.openFile}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea
            id="rf-in"
            className="code-field"
            value={input}
            placeholder={t.placeholder}
            spellCheck={false}
            dir="auto"
            onChange={(e) => {
              setInput(e.target.value);
              setPasted(false);
            }}
            onPaste={(e) => {
              // Rich text from Word, Google Docs or a web page: keep its structure by converting the HTML flavour.
              const html = e.clipboardData.getData("text/html");
              const ta = e.currentTarget;
              const whole = ta.selectionStart === 0 && ta.selectionEnd === ta.value.length;
              if (html && (whole || !input || input === SAMPLE)) {
                e.preventDefault();
                setInput(html);
                setMode("auto");
                setPasted(true);
              }
            }}
          />
          <p className="mt-1.5 text-xs text-text-tertiary">{pasted ? t.pastedRich : t.pasteHint}</p>
          <input
            ref={file}
            type="file"
            hidden
            accept=".html,.htm,.md,.markdown,.txt,text/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setInput(await f.text());
              e.target.value = "";
            }}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={c.output} htmlFor="rf-out">
            <DownloadButton data={output} filename="plain-text.txt" c={c} />
            <CopyButton text={output} c={c} variant="primary" />
          </PaneHeader>
          <textarea id="rf-out" className={cn("code-field bg-surface-section")} value={output} readOnly spellCheck={false} dir="auto" />
          <div className="mt-2 flex min-h-6 flex-wrap gap-1.5" aria-live="polite">
            {deferred && <Badge variant="brand">{fmt(t.detected, { kind: kindLabel })}</Badge>}
            {deferred && <Badge>{fmt(t.chars, { a: deferred.length.toLocaleString(), b: output.length.toLocaleString() })}</Badge>}
          </div>
        </div>
      </div>
    </div>
  );
}
