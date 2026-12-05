"use client";
// The notepad's writing surface: a Notion-style rich text editor on the Word editor's engine (contentEditable +
// block model). Markdown shortcuts as you type, a "/" menu for blocks, a small toolbar over selected text,
// clickable checklists, clean paste, and undo. Saves (debounced) through onChange(html, text).
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Engine } from "../_ed-word-editor/engine";
import { sanitizeHtml, type PStyle, type ListType } from "../_ed-word-editor/model";
import { textToHtml } from "../_ed-word-editor/io";
import { toText } from "../_ed-word-editor/text";
import { Bold, Code, Italic, Link, List, ListChecks, ListOrdered, Minus, Quote, Strikethrough, Type, Underline, Check } from "@/components/icons";
import { cn } from "@/lib/utils";

export type EditorHandle = { flush: () => void; focus: () => void; html: () => string; text: () => string };
type T = Record<string, string>;
type Cmd = { id: string; label: string; hint: string; icon: ReactNode; keys: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const glyph = (s: string) => <span className="text-[12px] font-semibold">{s}</span>;

export const RichEditor = forwardRef<EditorHandle, { initial: string; onChange: (html: string, text: string) => void; t: T; spell: boolean; className?: string; autoFocus?: boolean }>(function RichEditor(
  { initial, onChange, t, spell, className, autoFocus },
  ref,
) {
  const root = useRef<HTMLDivElement>(null);
  const eng = useRef<Engine | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [empty, setEmpty] = useState(false);
  const [slash, setSlash] = useState<{ x: number; y: number; q: string; i: number } | null>(null);
  const slashRef = useRef(slash);
  slashRef.current = slash;
  const [bubble, setBubble] = useState<{ x: number; y: number; marks: Record<string, unknown> } | null>(null);
  const [linkMode, setLinkMode] = useState(false);

  const commands: Cmd[] = [
    { id: "p", label: t.blockText, hint: t.blockTextHint, icon: <Type size={16} />, keys: "text paragraph" },
    { id: "h1", label: t.blockH1, hint: t.blockH1Hint, icon: glyph("H1"), keys: "h1 heading title #" },
    { id: "h2", label: t.blockH2, hint: t.blockH2Hint, icon: glyph("H2"), keys: "h2 heading subtitle ##" },
    { id: "h3", label: t.blockH3, hint: t.blockH3Hint, icon: glyph("H3"), keys: "h3 heading ###" },
    { id: "ul", label: t.blockBullets, hint: t.blockBulletsHint, icon: <List size={16} />, keys: "bullet list unordered -" },
    { id: "ol", label: t.blockNumbers, hint: t.blockNumbersHint, icon: <ListOrdered size={16} />, keys: "numbered list ordered 1." },
    { id: "check", label: t.blockTodo, hint: t.blockTodoHint, icon: <ListChecks size={16} />, keys: "todo checklist task check []" },
    { id: "quote", label: t.blockQuote, hint: t.blockQuoteHint, icon: <Quote size={16} />, keys: "quote blockquote >" },
    { id: "code", label: t.blockCode, hint: t.blockCodeHint, icon: <Code size={16} />, keys: "code snippet ```" },
    { id: "hr", label: t.blockDivider, hint: t.blockDividerHint, icon: <Minus size={16} />, keys: "divider line hr ---" },
  ];
  const filtered = slash ? commands.filter((c) => !slash.q || `${c.label} ${c.keys}`.toLowerCase().includes(slash.q.toLowerCase())) : [];

  // ---- saving --------------------------------------------------------------------------------------
  const emit = useCallback(() => {
    const e = eng.current;
    if (!e) return;
    const blocks = e.blocks();
    const text = toText(blocks).replace(/​/g, "");
    changeRef.current(e.html(), text);
  }, []);
  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      emit();
    }
  }, [emit]);
  const changed = useCallback(() => {
    const r = root.current;
    if (r) setEmpty(r.childElementCount <= 1 && !(r.textContent || "").replace(/​/g, "").trim() && !r.querySelector("li,hr,img"));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      emit();
    }, 300);
  }, [emit]);

  useImperativeHandle(ref, () => ({
    flush,
    focus: () => root.current?.focus(),
    html: () => eng.current?.html() ?? "",
    text: () => (eng.current ? toText(eng.current.blocks()) : ""),
  }));

  useLayoutEffect(() => {
    const e = new Engine(root.current!, () => changed());
    eng.current = e;
    // New blocks from Enter must be <p>, not <div>: rewriting a <div> later loses the caret.
    document.execCommand("defaultParagraphSeparator", false, "p");
    e.load(initial);
    setEmpty(!(root.current!.textContent || "").trim() && !root.current!.querySelector("li,hr"));
    if (autoFocus && matchMedia("(pointer: fine)").matches) {
      root.current!.focus({ preventScroll: true });
      e.setSel(e.linearText().length);
    }
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        emit();
      }
    };
    // Mounted once per note (the parent keys this component by note id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- helpers -------------------------------------------------------------------------------------
  /** Text of the current block from its start up to the caret. */
  const beforeCaret = () => {
    const e = eng.current!;
    const s = document.getSelection();
    const block = e.currentBlock();
    if (!s || !s.rangeCount || !block || !s.isCollapsed) return null;
    const r = document.createRange();
    r.setStart(block, 0);
    r.setEnd(s.anchorNode!, s.anchorOffset);
    return { block, text: r.toString().replace(/​/g, ""), range: r };
  };
  const listType = (b: Element | null): ListType | null => {
    if (!b || b.tagName !== "LI") return null;
    const l = b.parentElement!;
    return l.getAttribute("data-type") === "check" ? "check" : l.tagName === "OL" ? "ol" : "ul";
  };
  const clearIfEmpty = (block: HTMLElement) => {
    if (!(block.textContent || "").replace(/​/g, "")) {
      block.innerHTML = "<br>";
      eng.current!.caretIn(block);
    }
  };
  /** Turn the current block into `id` (a paragraph style, a list, or a divider). */
  const apply = (id: string) => {
    const e = eng.current!;
    const block = e.currentBlock();
    if (id === "hr") {
      e.checkpoint();
      const hr = document.createElement("hr");
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      const target = block?.tagName === "LI" ? block.closest("ul,ol")! : block;
      if (target && !(block!.textContent || "").trim() && block!.tagName !== "LI") target.replaceWith(hr, p);
      else if (target) target.after(hr, p);
      else e.root.append(hr, p);
      e.caretIn(p);
      e.ensureStructure();
      changed();
      return;
    }
    if (id === "ul" || id === "ol" || id === "check") {
      if (listType(block) !== id) e.toggleList(id);
      return;
    }
    const cur = listType(block);
    if (cur) e.toggleList(cur);
    e.setStyle(id as PStyle);
  };

  // ---- markdown shortcuts, slash menu, keys --------------------------------------------------------
  useEffect(() => {
    const r = root.current!;
    const e = eng.current!;
    const SPACE: Record<string, string> = { "#": "h1", "##": "h2", "###": "h3", "-": "ul", "*": "ul", "+": "ul", "1.": "ol", "1)": "ol", "[]": "check", "[ ]": "check", ">": "quote" };
    const beforeinput = (ev: InputEvent) => {
      const it = ev.inputType;
      if (it === "historyUndo" || it === "historyRedo") {
        ev.preventDefault();
        return void (it === "historyUndo" ? e.undo() : e.redo());
      }
      const fm: Record<string, "b" | "i" | "u" | "s"> = { formatBold: "b", formatItalic: "i", formatUnderline: "u", formatStrikeThrough: "s" };
      if (it.startsWith("format")) {
        ev.preventDefault();
        if (fm[it]) e.toggleMark(fm[it]);
        return;
      }
      if (it === "insertText" && (ev.data === " " || ev.data === "`" || ev.data === "-")) {
        const b = beforeCaret();
        if (b && b.block.tagName === "P") {
          const key = ev.data === " " ? b.text : b.text + ev.data;
          const id = ev.data === " " ? SPACE[key] : key === "```" ? "code" : key === "---" ? "hr" : undefined;
          if (id) {
            ev.preventDefault();
            e.checkpoint();
            b.range.deleteContents();
            clearIfEmpty(b.block);
            e.remember();
            apply(id);
            return;
          }
        }
      }
      e.beforeTyping(it);
    };
    const input = (ev: Event) => {
      const it = (ev as InputEvent).inputType;
      // Chrome copies computed styles into <span style>/<font> when blocks merge: unwrap them.
      r.querySelectorAll("span[style]:not([data-x-color]):not([data-x-bg]):not([data-x-size]):not([data-x-font]),font").forEach((s) => s.replaceWith(...Array.from(s.childNodes)));
      const block = e.currentBlock();
      if (it === "insertParagraph" && block) {
        // Enter after a heading starts a normal paragraph.
        const prev = block.previousElementSibling;
        if (!(block.textContent || "").trim() && prev && prev.tagName === block.tagName && /^H[1-6]$/.test(block.tagName)) {
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          block.replaceWith(p);
          e.caretIn(p);
        }
        if (block.tagName === "LI" && block.parentElement?.getAttribute("data-type") === "check") block.setAttribute("data-checked", "false");
      }
      const s = e.saveSel();
      if (e.ensureStructure()) e.setSel(s.a, s.f);
      // Slash menu: open on "/" at the start of a block or after a space; follow the typed filter.
      const b = beforeCaret();
      const cur = slashRef.current;
      if (b) {
        const m = /(?:^|\s)\/([^\s/]{0,20})$/.exec(b.text);
        if (m && (cur || (it === "insertText" && (ev as InputEvent).data === "/"))) {
          const rect = caretRect();
          setSlash({ x: rect.left, y: rect.bottom, q: m[1], i: cur && cur.q === m[1] ? cur.i : 0 });
        } else if (cur) setSlash(null);
      } else if (cur) setSlash(null);
      changed();
    };
    const keydown = (ev: KeyboardEvent) => {
      const cur = slashRef.current;
      if (cur) {
        const list = filteredRef.current;
        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
          ev.preventDefault();
          const n = list.length || 1;
          setSlash({ ...cur, i: (cur.i + (ev.key === "ArrowDown" ? 1 : n - 1)) % n });
          return;
        }
        if ((ev.key === "Enter" || ev.key === "Tab") && list.length) {
          ev.preventDefault();
          pick(list[Math.min(cur.i, list.length - 1)].id);
          return;
        }
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          setSlash(null);
          return;
        }
      }
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === "e") {
        ev.preventDefault();
        return e.toggleMark("code");
      }
      if (mod && !ev.altKey && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        if (!document.getSelection()?.isCollapsed) openLink();
        return;
      }
      if (mod && ev.shiftKey && /^[1-9]$/.test(ev.code.replace("Digit", ""))) {
        const map: Record<string, string> = { "1": "h1", "2": "h2", "3": "h3", "7": "ol", "8": "ul", "9": "check", "0": "p" };
        const id = map[ev.code.replace("Digit", "")];
        if (id) {
          ev.preventDefault();
          return apply(id);
        }
      }
      if (ev.key === "Tab") {
        const block = e.currentBlock();
        if (block?.tagName === "LI") {
          ev.preventDefault();
          e.indent(ev.shiftKey ? -1 : 1);
        }
        return;
      }
      if (ev.key === "Backspace" && !mod) {
        // At the very start of a heading, quote, code block or list item: turn it back into a paragraph.
        const b = beforeCaret();
        if (b && b.text === "" && b.block.tagName !== "P") {
          ev.preventDefault();
          const lt = listType(b.block);
          if (lt) e.toggleList(lt);
          else e.setStyle("p");
        }
      }
    };
    const paste = (ev: ClipboardEvent) => {
      const dt = ev.clipboardData;
      if (!dt) return;
      ev.preventDefault();
      const html = dt.getData("text/html");
      const text = dt.getData("text/plain").replace(/\r\n?/g, "\n").replace(/​/g, "");
      if (html && /<(p|div|h\d|li|span|b|i|strong|em|a|br|pre|blockquote)\b/i.test(html)) {
        const clean = sanitizeHtml(html, { collapse: true }).replace(/<img\b[^>]*>/gi, "");
        if (clean.replace(/<[^>]+>/g, "").trim()) return e.insertHtml(clean);
      }
      if (text) e.insertHtml(text.includes("\n") ? textToHtml(text) : esc(text));
    };
    const mousedown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement;
      const li = target.closest("li");
      if (li && target === li && li.parentElement?.getAttribute("data-type") === "check" && r.contains(li)) {
        const rect = li.getBoundingClientRect();
        const rtl = getComputedStyle(li).direction === "rtl";
        const x = rtl ? rect.right - ev.clientX : ev.clientX - rect.left;
        if (x >= 0 && x < 28) {
          ev.preventDefault();
          e.toggleCheck(li);
        }
      }
      const a = target.closest("a");
      if (a && (ev.ctrlKey || ev.metaKey) && r.contains(a)) {
        ev.preventDefault();
        const href = a.getAttribute("href") || "";
        if (/^(https?:|mailto:)/i.test(href)) window.open(href, "_blank", "noopener,noreferrer");
      }
    };
    r.addEventListener("beforeinput", beforeinput);
    r.addEventListener("input", input);
    r.addEventListener("keydown", keydown);
    r.addEventListener("paste", paste);
    r.addEventListener("mousedown", mousedown);
    return () => {
      r.removeEventListener("beforeinput", beforeinput);
      r.removeEventListener("input", input);
      r.removeEventListener("keydown", keydown);
      r.removeEventListener("paste", paste);
      r.removeEventListener("mousedown", mousedown);
    };
    // Handlers read live state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;

  const caretRect = () => {
    const s = document.getSelection();
    if (s && s.rangeCount) {
      const rr = s.getRangeAt(0).cloneRange();
      const rects = rr.getClientRects();
      if (rects.length) return rects[rects.length - 1];
      const block = eng.current?.currentBlock();
      if (block) return block.getBoundingClientRect();
    }
    return root.current!.getBoundingClientRect();
  };

  /** Replace the typed "/query" with the chosen block. */
  const pick = (id: string) => {
    const e = eng.current!;
    const b = beforeCaret();
    setSlash(null);
    if (!b) return;
    const idx = b.text.lastIndexOf("/");
    const s = document.getSelection()!;
    for (let k = 0; k < b.text.length - idx; k++) s.modify("extend", "backward", "character");
    e.checkpoint();
    s.getRangeAt(0).deleteContents();
    clearIfEmpty(b.block);
    e.remember();
    apply(id);
    root.current?.focus({ preventScroll: true });
  };

  // ---- selection toolbar and the empty-line hint ---------------------------------------------------
  useEffect(() => {
    let hinted: Element | null = null;
    const onSel = () => {
      const e = eng.current;
      const r = root.current;
      if (!e || !r) return;
      const s = document.getSelection();
      const inside = !!s && s.rangeCount > 0 && r.contains(s.anchorNode);
      // "Type / for commands" on the empty paragraph with the caret.
      const block = inside ? e.currentBlock() : null;
      const want = block && block.tagName === "P" && !(block.textContent || "").replace(/​/g, "") && r.childElementCount > 1 ? block : null;
      if (hinted !== want) {
        hinted?.removeAttribute("data-hint");
        want?.setAttribute("data-hint", "");
        hinted = want;
      }
      if (inside && s && !s.isCollapsed && s.toString().trim()) {
        e.remember();
        const rect = s.getRangeAt(0).getBoundingClientRect();
        setBubble({ x: rect.left + rect.width / 2, y: rect.top, marks: e.activeMarks() as Record<string, unknown> });
      } else if (!linkOpen.current) setBubble(null);
      if (slashRef.current && !inside) setSlash(null);
    };
    document.addEventListener("selectionchange", onSel);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      hinted?.removeAttribute("data-hint");
    };
  }, []);
  const linkOpen = useRef(false);
  linkOpen.current = linkMode;
  const [href, setHref] = useState("");
  const openLink = () => {
    const e = eng.current!;
    e.remember();
    setHref(String(e.activeMarks().href ?? ""));
    setLinkMode(true);
    const s = document.getSelection();
    if (s && s.rangeCount) {
      const rect = s.getRangeAt(0).getBoundingClientRect();
      setBubble({ x: rect.left + rect.width / 2, y: rect.top, marks: e.activeMarks() as Record<string, unknown> });
    }
  };
  const applyLink = () => {
    const e = eng.current!;
    e.restore();
    const v = href.trim();
    if (!v) e.setMarks({ href: "" });
    else e.insertLink(/^[a-z][\w+.-]*:/i.test(v) ? v : `https://${v}`);
    setLinkMode(false);
    setBubble(null);
  };

  const mark = (k: "b" | "i" | "u" | "s" | "code") => {
    const e = eng.current!;
    e.restore();
    e.toggleMark(k);
    setBubble((b) => (b ? { ...b, marks: e.activeMarks() as Record<string, unknown> } : b));
  };

  const BUBBLE: [string, "b" | "i" | "u" | "s" | "code", ReactNode][] = [
    [t.bold, "b", <Bold key="b" size={15} />],
    [t.italic, "i", <Italic key="i" size={15} />],
    [t.underline, "u", <Underline key="u" size={15} />],
    [t.strike, "s", <Strikethrough key="s" size={15} />],
    [t.inlineCode, "code", <Code key="c" size={15} />],
  ];
  const vw = typeof window !== "undefined" ? window.innerWidth : 1000;

  return (
    <>
      <div
        ref={root}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t.editorLabel}
        spellCheck={spell}
        dir="auto"
        data-empty={empty ? "" : undefined}
        style={{ ["--np-ph" as string]: JSON.stringify(t.placeholder), ["--np-hint" as string]: JSON.stringify(t.slashHint) }}
        className={cn("np-doc notepad-area outline-none", className)}
      />
      {slash &&
        filtered.length > 0 &&
        createPortal(
          <div
            role="listbox"
            aria-label={t.blocks}
            onMouseDown={(ev) => ev.preventDefault()}
            style={{ insetInlineStart: undefined, left: Math.max(8, Math.min(slash.x, vw - 288)), top: slash.y + 6 }}
            className="animate-dropdown-in fixed z-[70] max-h-80 w-[17rem] overflow-y-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
          >
            <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-medium text-text-tertiary">{t.blocks}</p>
            {filtered.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === slash.i}
                onClick={() => pick(c.id)}
                onMouseEnter={() => setSlash((s) => (s ? { ...s, i } : s))}
                className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start touch:py-2.5", i === slash.i ? "bg-surface-section" : "")}
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-border bg-surface-page text-text-secondary">{c.icon}</span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-medium text-text-primary">{c.label}</span>
                  <span className="block truncate text-[12px] text-text-tertiary">{c.hint}</span>
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
      {bubble &&
        createPortal(
          <div
            onMouseDown={(ev) => (ev.target as HTMLElement).tagName !== "INPUT" && ev.preventDefault()}
            style={{ left: Math.max(8, Math.min(bubble.x - 110, vw - 228)), top: Math.max(8, bubble.y - 46) }}
            className="animate-dropdown-in fixed z-[70] flex items-center gap-0.5 rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
          >
            {linkMode ? (
              <form
                className="flex items-center gap-1"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  applyLink();
                }}
              >
                <input
                  autoFocus
                  value={href}
                  onChange={(ev) => setHref(ev.target.value)}
                  onKeyDown={(ev) => ev.key === "Escape" && (setLinkMode(false), setBubble(null), eng.current?.restore())}
                  placeholder={t.linkPlaceholder}
                  aria-label={t.link}
                  dir="ltr"
                  className="h-8 w-48 rounded-lg bg-surface-section px-2 text-[13px] text-text-primary outline-none"
                />
                <button type="submit" aria-label={t.linkApply} title={t.linkApply} className="grid h-8 w-8 place-items-center rounded-lg text-text-secondary hover:bg-surface-section hover:text-text-primary">
                  <Check size={15} />
                </button>
              </form>
            ) : (
              <>
                {BUBBLE.map(([label, k, icon]) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={!!bubble.marks[k]}
                    onClick={() => mark(k)}
                    className={cn("grid h-8 w-8 place-items-center rounded-lg transition-colors touch:h-10 touch:w-10", bubble.marks[k] ? "bg-surface-section text-brand-primary-ink" : "text-text-secondary hover:bg-surface-section hover:text-text-primary")}
                  >
                    {icon}
                  </button>
                ))}
                <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
                <button
                  type="button"
                  aria-label={t.link}
                  title={`${t.link} (Ctrl+K)`}
                  aria-pressed={!!bubble.marks.href}
                  onClick={openLink}
                  className={cn("grid h-8 w-8 place-items-center rounded-lg transition-colors touch:h-10 touch:w-10", bubble.marks.href ? "bg-surface-section text-brand-primary-ink" : "text-text-secondary hover:bg-surface-section hover:text-text-primary")}
                >
                  <Link size={15} />
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
});
