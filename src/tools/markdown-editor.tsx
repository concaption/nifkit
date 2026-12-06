"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Bold, Code, Image as ImageIcon, Italic, Link as LinkIcon, List, ListChecks, ListOrdered, Minus, Quote, Strikethrough, Table, Upload } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, Segmented, fmt, type ToolProps, useRecordFiles } from "./kit";
import { PROSE, htmlDocument } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { countWords } from "./_text/text";

const KEY = "toolkit:markdown-editor";
const SAMPLE = `# Welcome to the Markdown editor

Write on the left, see the result on the right. Your draft is **saved in this browser** as you type.

## Formatting

- **Bold**, *italic*, ~~strikethrough~~ and \`inline code\`
- [Links](https://example.com) and images
- [x] Task lists
- [ ] Tables and code blocks

| Feature | Supported |
| --- | :---: |
| GitHub tables | Yes |
| Task lists | Yes |

\`\`\`js
console.log("Hello, Markdown");
\`\`\`

> Tip: use Ctrl+B, Ctrl+I and Ctrl+K for bold, italic and links.
`;

type View = "split" | "write" | "preview";

export default function MarkdownEditor({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const [view, setView] = useState<View>("split");
  const [name, setName] = useState("document");
  const ta = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  // Recorded only: the editor keeps its own text across reloads.
  const record = useRecordFiles();
  const loaded = useRef(false);
  const { html } = useMarkdown(src, { newTab: true });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved !== null) setSrc(saved);
    } catch {}
    // Below lg, split stacks the panes: start on Write, with Preview one tap away.
    if (window.matchMedia("(max-width: 1023px)").matches) setView("write");
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, src);
      } catch {}
    }, 400);
    return () => clearTimeout(id);
  }, [src]);

  /** Replace the selection, then restore a sensible selection. */
  const edit = (fn: (sel: string, before: string, after: string) => { text: string; selStart: number; selEnd: number }) => {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const r = fn(value.slice(a, b), value.slice(0, a), value.slice(b));
    const next = value.slice(0, a) + r.text + value.slice(b);
    setSrc(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + r.selStart, a + r.selEnd);
    });
  };
  const wrap = (pre: string, post = pre, placeholder = t.text) =>
    edit((sel) => {
      const inner = sel || placeholder;
      if (sel.startsWith(pre) && sel.endsWith(post) && sel.length >= pre.length + post.length) {
        const un = sel.slice(pre.length, sel.length - post.length);
        return { text: un, selStart: 0, selEnd: un.length };
      }
      return { text: pre + inner + post, selStart: pre.length, selEnd: pre.length + inner.length };
    });
  const linePrefix = (prefix: (i: number) => string) =>
    edit((sel, before) => {
      const atLineStart = before === "" || before.endsWith("\n");
      const lines = (sel || t.text).split("\n");
      const allHave = lines.every((l, i) => l.startsWith(prefix(i)));
      const text = (atLineStart ? "" : "\n") + lines.map((l, i) => (allHave ? l.slice(prefix(i).length) : prefix(i) + l)).join("\n");
      return { text, selStart: atLineStart ? 0 : 1, selEnd: text.length };
    });
  const insertBlock = (block: string) =>
    edit((_sel, before) => {
      const lead = before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const text = lead + block + "\n";
      return { text, selStart: text.length, selEnd: text.length };
    });
  const link = (image = false) =>
    edit((sel) => {
      const label = sel || (image ? t.altText : t.linkText);
      const text = `${image ? "!" : ""}[${label}](https://)`;
      const urlStart = text.length - 9;
      return { text, selStart: urlStart, selEnd: urlStart + 8 };
    });

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      wrap("**");
    } else if (mod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      wrap("*");
    } else if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      link();
    } else if (e.key === "Tab" && !e.shiftKey && ta.current && ta.current.selectionStart === ta.current.selectionEnd) {
      e.preventDefault();
      edit(() => ({ text: "  ", selStart: 2, selEnd: 2 }));
    } else if (e.key === "Enter" && ta.current) {
      // continue lists
      const el = ta.current;
      const before = el.value.slice(0, el.selectionStart);
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const m = line.match(/^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?(.*)$/);
      if (!m || el.selectionStart !== el.selectionEnd) return;
      e.preventDefault();
      if (!m[5].trim()) {
        // empty item: end the list
        const start = before.length - line.length;
        const next = el.value.slice(0, start) + el.value.slice(el.selectionStart);
        setSrc(next);
        requestAnimationFrame(() => el.setSelectionRange(start, start));
        return;
      }
      const num = /\d/.test(m[2]) ? `${parseInt(m[2], 10) + 1}${m[2].slice(-1)}` : m[2];
      const ins = `\n${m[1]}${num}${m[3]}${m[4] ? "[ ] " : ""}`;
      edit(() => ({ text: ins, selStart: ins.length, selEnd: ins.length }));
    }
  };

  const wordCount = countWords(src);
  const tools: [string, React.ReactNode, () => void][] = [
    [t.bold, <Bold key="b" size={16} />, () => wrap("**")],
    [t.italic, <Italic key="i" size={16} />, () => wrap("*")],
    [t.strike, <Strikethrough key="s" size={16} />, () => wrap("~~")],
    [t.inlineCode, <Code key="c" size={16} />, () => wrap("`")],
    [t.link, <LinkIcon key="l" size={16} />, () => link()],
    [t.image, <ImageIcon key="im" size={16} />, () => link(true)],
    [t.quote, <Quote key="q" size={16} />, () => linePrefix(() => "> ")],
    [t.bulletList, <List key="ul" size={16} />, () => linePrefix(() => "- ")],
    [t.numberedList, <ListOrdered key="ol" size={16} />, () => linePrefix((i) => `${i + 1}. `)],
    [t.taskList, <ListChecks key="tl" size={16} />, () => linePrefix(() => "- [ ] ")],
    [t.codeBlock, <span key="cb" className="font-mono text-xs">{"{ }"}</span>, () => wrap("```\n", "\n```", t.code)],
    [t.table, <Table key="tb" size={16} />, () => insertBlock(`| ${t.column} 1 | ${t.column} 2 |\n| --- | --- |\n| ${t.cell} | ${t.cell} |`)],
    [t.rule, <Minus key="hr" size={16} />, () => insertBlock("---")],
  ];

  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-2 p-2">
        <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label={t.formatting}>
          {[1, 2, 3].map((lvl) => (
            <IconButton key={lvl} label={fmt(t.heading, { n: lvl })} size="sm" onClick={() => linePrefix(() => "#".repeat(lvl) + " ")}>
              <span className="text-xs font-semibold">H{lvl}</span>
            </IconButton>
          ))}
          {tools.map(([label, icon, fn]) => (
            <IconButton key={label} label={label} size="sm" onClick={fn}>
              {icon}
            </IconButton>
          ))}
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Segmented
            label={t.view}
            value={view}
            onChange={setView}
            options={[
              { value: "write", label: t.write },
              { value: "split", label: t.split },
              { value: "preview", label: t.preview },
            ]}
          />
        </div>
      </div>
      <div className={cn("grid gap-4", view === "split" && "lg:grid-cols-2")}>
        {view !== "preview" && (
          <textarea
            ref={ta}
            className="code-field min-h-[60vh] text-sm leading-6"
            value={src}
            onChange={(e) => setSrc(e.target.value)}
            onKeyDown={onKey}
            spellCheck
            dir="auto"
            aria-label={t.editor}
          />
        )}
        {view !== "write" && (
          <div className="panel min-h-[60vh] overflow-auto p-6">
            <div className={PROSE} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-auto text-sm text-text-secondary">
          {fmt(t.stats, { words: wordCount.toLocaleString(), chars: src.length.toLocaleString() })} · {t.saved}
        </span>
        <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          {t.openFile}
        </Button>
        <input
          ref={file}
          type="file"
          hidden
          accept=".md,.markdown,.mdx,.txt,text/*"
          onChange={async (e) => {
            const f = record(e.target.files)[0];
            e.target.value = "";
            if (!f) return;
            setSrc(await f.text());
            setName(f.name.replace(/\.[^.]+$/, ""));
          }}
        />
        <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
          {c.clear}
        </Button>
        <DownloadButton data={src} filename={`${name}.md`} type="text/markdown;charset=utf-8" c={c} label=".md" variant="primary" />
        <DownloadButton data={htmlDocument(html, name)} filename={`${name}.html`} type="text/html;charset=utf-8" c={c} label=".html" />
        <CopyButton text={src} c={c} />
        </div>
      </div>
    </div>
  );
}
