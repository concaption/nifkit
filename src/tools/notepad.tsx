"use client";
// Notepad: Notion-style notes that save in this browser. Rich text with "/" blocks and markdown shortcuts
// (_notepad/RichEditor, on the Word editor's engine), paper themes, a notes sidebar, version history with restore,
// recently deleted notes, and .md / .txt / .html downloads. Zen mode turns it into a full-screen writing surface.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { marked } from "marked";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Download, FileText, History, MoreHorizontal, Palette, Plus, Trash2, Upload } from "@/components/icons";
import { Check, CopyButton, Segmented, download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { htmlToBlocks, sanitizeHtml } from "./_ed-word-editor/model";
import { textToHtml } from "./_ed-word-editor/io";
import { toMarkdown, toText } from "./_ed-word-editor/text";
import { RichEditor, type EditorHandle } from "./_notepad/RichEditor";
import { HistoryDialog } from "./_notepad/History";
import { Popover } from "./_notepad/Popover";
import { THEMES } from "./_notepad/themes";
import { ago, countWords, emptyTrash, loadNotes, loadOpts, newNote, recordVersion, saveNotes, saveOpts, titleOf, trashNote, untrash, type Note, type Opts, type Version } from "./_notepad/store";
import { cn } from "@/lib/utils";
import { intlLocale } from "@/lib/i18n";
import "./_notepad/notepad.css";

const SIZE = { s: "text-[15px] leading-7", m: "text-[16.5px] leading-[1.75]", l: "text-[19px] leading-[1.8]" };

export default function Notepad({ t, c }: ToolProps) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [active, setActive] = useState("");
  const [opts, setOpts] = useState<Opts | null>(null);
  const [saved, setSaved] = useState(true);
  const [rev, setRev] = useState(0); // bump to reload the editor from storage (restore, open file)
  const [menu, setMenu] = useState<"" | "look" | "download" | "more">("");
  const [history, setHistory] = useState(false);
  const editor = useRef<EditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Recorded only: notes are kept by the notepad itself, so a restore would open a duplicate note.
  const record = useRecordFiles();
  const lang = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";

  useEffect(() => {
    const list = loadNotes();
    setNotes(list);
    setActive([...list].sort((a, b) => b.updated - a.updated)[0].id);
    setOpts(loadOpts());
  }, []);

  // Persist on every change (the editor already debounces typing), and keep a version every few minutes.
  const first = useRef(true);
  useEffect(() => {
    if (!notes) return;
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved(saveNotes(notes));
    const n = notes.find((x) => x.id === active);
    if (n) recordVersion(n);
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep a version when leaving the page.
  const notesRef = useRef(notes);
  notesRef.current = notes;
  useEffect(() => {
    const leave = () => {
      editor.current?.flush();
      const n = notesRef.current?.find((x) => x.id === active);
      if (n) recordVersion(n, true);
    };
    addEventListener("pagehide", leave);
    return () => removeEventListener("pagehide", leave);
  }, [active]);

  const setOpt = <K extends keyof Opts>(k: K, v: Opts[K]) =>
    setOpts((o) => {
      const next = { ...(o ?? loadOpts()), [k]: v };
      saveOpts(next);
      return next;
    });

  const note = notes?.find((n) => n.id === active) ?? notes?.[0];
  const stats = useMemo(() => ({ words: countWords(note?.text ?? ""), chars: [...(note?.text ?? "")].length }), [note?.text]);

  const onChange = useCallback(
    (html: string, text: string) => {
      setSaved(false);
      setNotes((list) => list && list.map((n) => (n.id === active ? { ...n, html, text, updated: Date.now() } : n)));
    },
    [active],
  );

  const switchTo = (id: string) => {
    editor.current?.flush();
    if (note) recordVersion(note, true);
    setActive(id);
    setMenu("");
  };
  const add = (html?: string, text?: string) => {
    editor.current?.flush();
    if (note) recordVersion(note, true);
    const n = newNote(html, text);
    setNotes((list) => [n, ...(list ?? [])]);
    setActive(n.id);
    setMenu("");
  };
  const remove = () => {
    if (!notes || !note) return;
    editor.current?.flush();
    trashNote(note);
    const rest = notes.filter((n) => n.id !== note.id);
    const next = rest.length ? rest : [newNote()];
    setNotes(next);
    setActive([...next].sort((a, b) => b.updated - a.updated)[0].id);
    setMenu("");
  };
  const restore = (v: Version) => {
    if (!note) return;
    editor.current?.flush();
    recordVersion(note, true);
    setNotes((list) => list && list.map((n) => (n.id === note.id ? { ...n, html: v.html, text: v.text, updated: Date.now() } : n)));
    setRev((r) => r + 1);
    setHistory(false);
  };
  const undelete = (id: string) => {
    const n = untrash(id);
    if (!n) return;
    editor.current?.flush();
    setNotes((list) => [n, ...(list ?? []).filter((x) => x.id !== n.id)]);
    setActive(n.id);
    setHistory(false);
  };
  const openFile = async (f: File) => {
    const raw = await f.text();
    const name = f.name.toLowerCase();
    const html = /\.(html?|xhtml)$/.test(name) ? sanitizeHtml(raw, { collapse: true }) : /\.(md|markdown)$/.test(name) ? sanitizeHtml(await marked.parse(raw), { collapse: true }) : textToHtml(raw);
    add(html, toText(htmlToBlocks(html)));
  };

  if (!notes || !note || !opts) return <div className="h-[60vh]" aria-busy="true" />;
  const sorted = [...notes].sort((a, b) => b.updated - a.updated);
  const title = titleOf(note.text, t.untitled);
  const base = title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "note";
  const exportAs = (kind: "md" | "txt" | "html") => {
    editor.current?.flush();
    const html = editor.current?.html() ?? note.html;
    if (kind === "md") download(toMarkdown(htmlToBlocks(html)), `${base}.md`, "text/markdown;charset=utf-8");
    else if (kind === "txt") download(toText(htmlToBlocks(html)), `${base}.txt`);
    else download(`<!doctype html>\n<html><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title><style>body{font:16px/1.7 system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem}ul[data-type=check]{list-style:none;padding-inline-start:0}li[data-checked=true]{text-decoration:line-through;opacity:.6}pre{background:#f3f4f6;padding:.75em 1em;border-radius:.5em;white-space:pre-wrap}blockquote{border-inline-start:3px solid #ccc;margin-inline:0;padding-inline-start:1em}</style></head><body>${html}</body></html>`, `${base}.html`, "text/html;charset=utf-8");
    setMenu("");
  };
  const toggle = (m: typeof menu) => setMenu((cur) => (cur === m ? "" : m));
  const menuItem = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-sm text-text-primary transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none touch:py-3";

  return (
    <div className="grid gap-4 md:grid-cols-[13.5rem_minmax(0,1fr)]">
      {/* Notes sidebar (md and up). Phones use the select in the toolbar. */}
      <aside className="hidden min-w-0 md:block" aria-label={t.notes}>
        <Button variant="secondary" size="sm" className="mb-2 w-full justify-start gap-1.5" onClick={() => add()}>
          <Plus size={15} aria-hidden="true" />
          {t.newNote}
        </Button>
        <ul className="max-h-[calc(100dvh-16rem)] space-y-0.5 overflow-y-auto pe-1">
          {sorted.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => n.id !== note.id && switchTo(n.id)}
                aria-current={n.id === note.id ? "true" : undefined}
                className={cn("w-full rounded-lg px-2.5 py-2 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none", n.id === note.id ? "bg-surface-section" : "hover:bg-surface-section/60")}
              >
                <span className={cn("block truncate text-sm", n.id === note.id ? "font-medium text-text-primary" : "text-text-secondary")} dir="auto">
                  {titleOf(n.text, t.untitled)}
                </span>
                <span className="block text-xs text-text-tertiary">{ago(n.updated, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <div className="min-w-0 space-y-3">
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1 md:hidden">
            <Select aria-label={t.notes} value={note.id} onChange={switchTo} options={sorted.map((n) => ({ value: n.id, label: titleOf(n.text, t.untitled) }))} />
          </div>
          <IconButton label={t.newNote} variant="secondary" className="md:hidden" onClick={() => add()}>
            <Plus />
          </IconButton>
          <span className="hidden min-w-0 flex-1 truncate text-[13px] text-text-tertiary md:block" aria-live="polite">
            {saved ? fmt(t.savedAgo, { when: ago(note.updated, lang) }) : t.saving}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton label={t.history} onClick={() => (editor.current?.flush(), setHistory(true))}>
              <History />
            </IconButton>
            <div className="relative" data-popover-anchor="">
              <IconButton label={t.look} aria-expanded={menu === "look"} active={menu === "look"} onClick={() => toggle("look")}>
                <Palette />
              </IconButton>
              <Popover open={menu === "look"} onClose={() => setMenu("")} label={t.look} className="space-y-4 p-4 sm:w-80">
                <div>
                  <p className="label">{t.theme}</p>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t.theme}>
                    {THEMES.map((th) => (
                      <button
                        key={th.id}
                        type="button"
                        role="radio"
                        aria-checked={opts.theme === th.id}
                        onClick={() => setOpt("theme", th.id)}
                        className={cn("overflow-hidden rounded-lg border text-start transition-shadow focus-visible:shadow-focus focus-visible:outline-none", opts.theme === th.id ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}
                      >
                        <span className="block px-2 pb-1.5 pt-2" style={{ background: th.bg, color: th.fg }}>
                          <span className="block text-[15px] font-semibold leading-none">Aa</span>
                          <span className="mt-1.5 block h-1 w-8 rounded-full" style={{ background: th.accent }} />
                        </span>
                        <span className="block truncate border-t border-border bg-surface-card px-2 py-1 text-xs text-text-secondary">{t[`theme_${th.id}`]}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <Segmented label={t.font} showLabel value={opts.font} onChange={(v) => setOpt("font", v)} options={[{ value: "sans", label: t.fontSans }, { value: "serif", label: t.fontSerif }, { value: "mono", label: t.fontMono }]} />
                <Segmented label={t.size} showLabel value={opts.size} onChange={(v) => setOpt("size", v)} options={[{ value: "s", label: t.sizeS }, { value: "m", label: t.sizeM }, { value: "l", label: t.sizeL }]} />
                <Segmented label={t.width} showLabel value={opts.wide ? "wide" : "normal"} onChange={(v) => setOpt("wide", v === "wide")} options={[{ value: "normal", label: t.widthNormal }, { value: "wide", label: t.widthWide }]} />
                <Check label={t.spell} v={opts.spell} set={(v) => setOpt("spell", v)} />
              </Popover>
            </div>
            <CopyButton text={note.text} c={c} variant="ghost" className="hidden sm:inline-flex" />
            <div className="relative" data-popover-anchor="">
              <IconButton label={c.download} aria-expanded={menu === "download"} active={menu === "download"} onClick={() => toggle("download")}>
                <Download />
              </IconButton>
              <Popover open={menu === "download"} onClose={() => setMenu("")} label={c.download} className="p-1.5 sm:w-56">
                {(
                  [
                    ["md", t.downloadMd],
                    ["txt", t.downloadTxt],
                    ["html", t.downloadHtml],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" className={menuItem} onClick={() => exportAs(k)}>
                    <FileText size={15} className="text-text-tertiary" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </Popover>
            </div>
            <div className="relative" data-popover-anchor="">
              <IconButton label={t.more} aria-expanded={menu === "more"} active={menu === "more"} onClick={() => toggle("more")}>
                <MoreHorizontal />
              </IconButton>
              <Popover open={menu === "more"} onClose={() => setMenu("")} label={t.more} className="p-1.5 sm:w-56">
                <button type="button" className={menuItem} onClick={() => (setMenu(""), fileInput.current?.click())}>
                  <Upload size={15} className="text-text-tertiary" aria-hidden="true" />
                  {t.open}
                </button>
                <button type="button" className={cn(menuItem, "sm:hidden")} onClick={() => (navigator.clipboard?.writeText(note.text).catch(() => {}), setMenu(""))}>
                  <FileText size={15} className="text-text-tertiary" aria-hidden="true" />
                  {c.copy}
                </button>
                <button type="button" className={cn(menuItem, "text-semantic-error")} onClick={remove}>
                  <Trash2 size={15} aria-hidden="true" />
                  {t.delete}
                </button>
              </Popover>
            </div>
          </div>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".txt,.md,.markdown,.html,.htm,.csv,.json,.log,text/*"
            onChange={(e) => {
              const f = record(e.target.files)[0];
              e.target.value = "";
              if (f) void openFile(f);
            }}
          />
        </div>

        <div data-np-theme={opts.theme} className={cn("np-paper rounded-2xl border border-border shadow-xs", opts.font === "serif" && "font-serif", opts.font === "mono" && "font-mono")}>
          <div className={cn("mx-auto px-5 py-6 sm:px-10 sm:py-10", opts.wide ? "max-w-none" : "max-w-[44rem]")}>
            <RichEditor
              key={`${note.id}:${rev}`}
              ref={editor}
              initial={note.html}
              onChange={onChange}
              t={t}
              spell={opts.spell}
              autoFocus
              className={cn("min-h-[55vh]", SIZE[opts.size])}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
          <span dir="auto">
            {fmt(t.counts, { words: stats.words.toLocaleString(lang), chars: stats.chars.toLocaleString(lang) })}
            <span className="md:hidden">
              <span className="mx-2 text-text-muted" aria-hidden="true">
                ·
              </span>
              {saved ? t.saved : t.saving}
            </span>
          </span>
          <span className="text-text-tertiary">{t.local}</span>
        </div>
      </div>

      <HistoryDialog
        open={history}
        onClose={() => setHistory(false)}
        note={note}
        t={t}
        lang={lang}
        closeLabel={t.close}
        onRestore={restore}
        onUndelete={undelete}
        onEmptyTrash={() => (emptyTrash(), setHistory(false))}
      />
    </div>
  );
}
