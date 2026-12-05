"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, DownloadButton, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { MiniStats } from "./_ai-writing/MiniStats";
import { HTML_SAMPLE } from "./_ai-writing/samples";
import { TextInput } from "./_ai-writing/TextInput";

type H = { level: number; text: string; line?: number; problems: string[] };
type Problem = { key: string; vars?: Record<string, string | number>; idx?: number };
const LONG = 70;

function parseHeadings(src: string, aria: boolean): { list: { level: number; text: string; line?: number }[]; format: "html" | "markdown" } {
  const isHtml = /<\s*(h[1-6]|html|body|div|p|section|article)\b/i.test(src);
  if (!isHtml) {
    const list: { level: number; text: string; line: number }[] = [];
    let fence = false;
    src.split(/\r?\n/).forEach((l, i, arr) => {
      if (/^\s*(```|~~~)/.test(l)) fence = !fence;
      if (fence) return;
      const m = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/.exec(l);
      if (m) list.push({ level: m[1].length, text: (m[2] ?? "").trim(), line: i + 1 });
      // Setext headings: a line underlined with === or ---.
      else if (i + 1 < arr.length && l.trim() && /^ {0,3}(=+|-+)\s*$/.test(arr[i + 1]) && !/^\s*[-*+]\s/.test(l)) list.push({ level: arr[i + 1].trim()[0] === "=" ? 1 : 2, text: l.trim(), line: i + 1 });
    });
    return { list, format: "markdown" };
  }
  if (typeof DOMParser === "undefined") return { list: [], format: "html" };
  const doc = new DOMParser().parseFromString(src, "text/html");
  const sel = aria ? "h1,h2,h3,h4,h5,h6,[role=heading]" : "h1,h2,h3,h4,h5,h6";
  const list = [...doc.querySelectorAll(sel)].map((el) => {
    const tag = el.tagName.toLowerCase();
    const lvl = /^h[1-6]$/.test(tag) ? +tag[1] : Math.min(6, Math.max(1, parseInt(el.getAttribute("aria-level") ?? "2", 10) || 2));
    const level = el.getAttribute("role") === "heading" && el.hasAttribute("aria-level") ? Math.min(6, Math.max(1, parseInt(el.getAttribute("aria-level")!, 10) || lvl)) : lvl;
    const img = el.querySelector("img[alt]")?.getAttribute("alt") ?? "";
    return { level, text: (el.textContent ?? "").replace(/\s+/g, " ").trim() || img.trim() };
  });
  return { list, format: "html" };
}

export default function HeadingAnalyzer({ t, c }: ToolProps) {
  const [src, setSrc] = useState(HTML_SAMPLE);
  const [aria, setAria] = useState(true);
  const [exportAs, setExportAs] = useState<"md" | "text">("md");
  const deferred = useDeferredValue(src);

  const { heads, problems, format } = useMemo(() => {
    const { list, format } = parseHeadings(deferred, aria);
    const heads: H[] = list.map((h) => ({ ...h, problems: [] }));
    const problems: Problem[] = [];
    const h1s = heads.filter((h) => h.level === 1).length;
    if (heads.length && !h1s) problems.push({ key: "noH1" });
    if (h1s > 1) problems.push({ key: "multiH1", vars: { n: h1s } });
    if (heads.length && heads[0].level !== 1) problems.push({ key: "firstNotH1", vars: { lvl: `H${heads[0].level}` } });
    const seen = new Map<string, number>();
    heads.forEach((h, i) => {
      const prev = i ? heads[i - 1].level : 0;
      if (h.level > prev + 1 && i > 0) {
        h.problems.push(fmt(t.pSkip, { from: `H${prev}`, to: `H${h.level}` }));
        problems.push({ key: "skip", vars: { from: `H${prev}`, to: `H${h.level}`, text: h.text || t.emptyText }, idx: i });
      }
      if (!h.text) {
        h.problems.push(t.pEmpty);
        problems.push({ key: "empty", vars: { lvl: `H${h.level}` }, idx: i });
      }
      if ([...h.text].length > LONG) {
        h.problems.push(fmt(t.pLong, { n: [...h.text].length }));
        problems.push({ key: "long", vars: { text: h.text.slice(0, 40) + "...", n: [...h.text].length }, idx: i });
      }
      const k = `${h.level}|${h.text.toLowerCase()}`;
      if (h.text && seen.has(k)) {
        h.problems.push(t.pDup);
        problems.push({ key: "dup", vars: { lvl: `H${h.level}`, text: h.text }, idx: i });
      }
      seen.set(k, i);
    });
    return { heads, problems, format };
  }, [deferred, aria, t]);

  const counts = [1, 2, 3, 4, 5, 6].map((l) => heads.filter((h) => h.level === l).length);
  const outline = useMemo(
    () => heads.map((h) => (exportAs === "md" ? `${"  ".repeat(h.level - 1)}- H${h.level}: ${h.text}` : `${"    ".repeat(h.level - 1)}H${h.level}  ${h.text}`)).join("\n"),
    [heads, exportAs],
  );
  const msg = (p: Problem) => fmt(t[`m_${p.key}`], p.vars ?? {});

  return (
    <div className="space-y-4">
      <TextInput value={src} set={setSrc} c={c} label={t.source} openLabel={t.openFile} placeholder={t.placeholder} example={HTML_SAMPLE} exampleLabel={t.example} accept=".html,.htm,.xhtml,.md,.markdown,.txt,text/html" mono />
      <Controls className="py-3">
        <Check label={t.aria} v={aria} set={setAria} />
        <span className="text-[13px] text-text-tertiary">{fmt(t.detected, { f: format === "html" ? "HTML" : "Markdown" })}</span>
      </Controls>

      {heads.length === 0 ? (
        <p className="text-sm text-text-tertiary">{t.none}</p>
      ) : (
        <>
          <MiniStats className="grid-cols-3 sm:grid-cols-6" items={counts.map((n, i) => [`H${i + 1}`, String(n)])} />
          <Panel>
            {problems.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-text-primary">
                <CheckCircle size={18} aria-hidden="true" className="text-semantic-success" />
                {t.ok}
              </p>
            ) : (
              <>
                <p className="mb-2 text-sm font-medium text-text-primary">{fmt(t.problems, { n: problems.length })}</p>
                <ul className="space-y-1.5 text-sm">
                  {problems.map((p, i) => (
                    <li key={i} className="flex items-start gap-2 text-text-primary">
                      <AlertTriangle size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
                      <span dir="auto">{msg(p)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
          <Panel className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-text-primary">{fmt(t.outline, { n: heads.length })}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Segmented
                  label={t.exportAs}
                  value={exportAs}
                  onChange={setExportAs}
                  options={[
                    { value: "md", label: "Markdown" },
                    { value: "text", label: t.plain },
                  ]}
                />
                <CopyButton text={outline} c={c} />
                <DownloadButton data={outline} filename={exportAs === "md" ? "outline.md" : "outline.txt"} c={c} />
              </div>
            </div>
            <ol className="max-h-[70vh] space-y-1 overflow-auto">
              {heads.map((h, i) => (
                <li key={i} className="flex items-start gap-2" style={{ paddingInlineStart: `${(h.level - 1) * 1.25}rem` }}>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-5 min-w-8 shrink-0 items-center justify-center rounded-md px-1 text-[11px] font-semibold",
                      h.level === 1 ? "bg-brand-primary text-brand-on-primary" : "bg-brand-primary-light text-brand-primary",
                    )}
                  >
                    H{h.level}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("break-words text-sm", h.text ? "text-text-primary" : "italic text-text-tertiary", h.level <= 2 && "font-medium")} dir="auto">
                      {h.text || t.emptyText}
                    </span>
                    {h.line && <span className="ms-2 text-xs text-text-tertiary">{fmt(t.line, { n: h.line })}</span>}
                    {h.problems.length > 0 && <span className="block text-xs text-semantic-warning">{h.problems.join(" · ")}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </>
      )}
    </div>
  );
}
