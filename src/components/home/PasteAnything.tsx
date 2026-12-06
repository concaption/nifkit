"use client";
// Home page: paste (Ctrl/Cmd+V) or drop anything - a file, several files, a link, JSON, a colour... -
// and see the tools that can take it. Picking one opens the tool with the input already loaded.
// Nothing is uploaded: detection runs here and the input is handed over in memory (lib/handoff.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileImport, Paste, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import Modal from "@/components/Modal";
import type ToolCardType from "@/components/ToolCard";
import { loadIndex, type SearchIndex } from "@/lib/palette";
import type { TextKind } from "@/lib/handoff";
import { track } from "@/lib/analytics";
import type { Category } from "@/lib/tools";

export type PasteUi = {
  hint: string;
  hintTouch: string;
  paste: string;
  choose: string;
  drop: string;
  titleFile: string;
  titleFiles: string;
  titleText: string;
  looksLike: string;
  showAll: string;
  anyFile: string;
  none: string;
  pasteFailed: string;
  close: string;
  kinds: Record<string, string>;
};

type Found =
  | { kind: "files"; files: File[]; slugs: string[]; generic: string[] }
  | { kind: "text"; text: string; kinds: TextKind[]; slugs: string[] };

const SHOWN = 12;
// Wrapped in LTR isolates so the size reads "12 KB" inside right-to-left text (ar, ur).
const fmtSize = (n: number) => `\u2066${n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`}\u2069`;
const extOf = (f: File) => (/\.([a-z0-9]{1,8})$/i.exec(f.name)?.[1] ?? f.type.split("/")[1] ?? "").toUpperCase();
const typingIn = (el: EventTarget | null) => !!(el as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]");
// Input detection (lib/handoff.ts, with the format map and tool registry) and the result card are fetched on the
// first paste, drop or drag, not with the home page.
type Handoff = typeof import("@/lib/handoff");
let handoffMod: Promise<Handoff> | null = null;
const loadHandoff = () => (handoffMod ??= import("@/lib/handoff"));
let cardMod: Promise<typeof ToolCardType> | null = null;
const loadCard = () => (cardMod ??= import("@/components/ToolCard").then((m) => m.default));
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

export default function PasteAnything({ locale, ui }: { locale: string; ui: PasteUi }) {
  const [found, setFound] = useState<Found | null>(null);
  const [all, setAll] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState("");
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [ToolCard, setToolCard] = useState<typeof ToolCardType | null>(null);
  const handoff = useRef<Handoff | null>(null);
  const [touch, setTouch] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const depth = useRef(0);

  useEffect(() => setTouch(matchMedia("(hover: none)").matches), []);

  const show = useCallback(
    (f: Found, source: string) => {
      setFound(f);
      setAll(false);
      setNote("");
      Promise.all([loadIndex(locale), loadCard()])
        .then(([ix, card]) => {
          setToolCard(() => card);
          setIndex(ix);
        })
        .catch(() => {});
      // Only the kind of input is counted, never names, contents or sizes.
      track("Paste Anything", { source, input: f.kind === "files" ? extOf(f.files[0]).toLowerCase() || "file" : f.kinds[0], matches: f.slugs.length });
    },
    [locale],
  );
  const takeFiles = useCallback(
    (files: File[], source: string) => {
      if (!files.length) return;
      loadHandoff()
        .then((h) => {
          handoff.current = h;
          const { specific, generic } = h.toolsForFiles(files);
          show({ kind: "files", files, slugs: specific, generic }, source);
        })
        .catch(() => {});
    },
    [show],
  );
  const takeText = useCallback(
    (text: string, source: string) => {
      if (!text.trim()) return;
      loadHandoff()
        .then((h) => {
          handoff.current = h;
          const asFile = h.textAsFile(text);
          if (asFile) return takeFiles([asFile], source);
          const kinds = h.detectText(text);
          show({ kind: "text", text, kinds, slugs: h.toolsForText(kinds) }, source);
        })
        .catch(() => {});
    },
    [show, takeFiles],
  );

  // Ctrl/Cmd+V anywhere on the page (files always; text only when not typing in a field).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (document.querySelector('[role="dialog"]') && !found) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        return takeFiles(files, "paste");
      }
      if (typingIn(e.target)) return;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text.trim()) {
        e.preventDefault();
        takeText(text, "paste");
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [found, takeFiles, takeText]);

  // Drag files (or text) over the window: show a drop target over the whole page.
  useEffect(() => {
    const enter = (e: DragEvent) => {
      if (!hasFiles(e) && !e.dataTransfer?.types.includes("text/plain")) return;
      depth.current++;
      setDragging(true);
      loadIndex(locale).then(setIndex).catch(() => {});
      loadCard().then((c) => setToolCard(() => c)).catch(() => {});
      loadHandoff().catch(() => {});
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e) || e.dataTransfer?.types.includes("text/plain")) e.preventDefault();
    };
    const leave = () => {
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      depth.current = 0;
      setDragging(false);
      if (!e.dataTransfer) return;
      const files = Array.from(e.dataTransfer.files);
      if (files.length) {
        e.preventDefault();
        return takeFiles(files, "drop");
      }
      const text = e.dataTransfer.getData("text/plain");
      if (text.trim() && !typingIn(e.target)) {
        e.preventDefault();
        takeText(text, "drop");
      }
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [locale, takeFiles, takeText]);

  // The Paste button (phones and tablets have no Ctrl+V): read the clipboard, images first.
  async function pasteButton() {
    setNote("");
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const it of items) {
          const type = it.types.find((t) => !t.startsWith("text/"));
          if (type) files.push(new File([await it.getType(type)], `pasted.${type.split("/")[1]?.replace("svg+xml", "svg") ?? "bin"}`, { type }));
        }
        if (files.length) return takeFiles(files, "button");
        const textItem = items.find((it) => it.types.includes("text/plain"));
        if (textItem) return takeText(await (await textItem.getType("text/plain")).text(), "button");
      } else if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text.trim()) return takeText(text, "button");
      }
      setNote(ui.pasteFailed);
    } catch {
      setNote(ui.pasteFailed);
    }
  }

  const skeleton = (n: number) =>
    Array.from({ length: n }, (_, i) => <div key={i} className="h-[86px] animate-pulse rounded-2xl border border-border bg-surface-section motion-reduce:animate-none" />);
  const tools = index ? new Map(index.tools.map(([slug, category, name, desc]) => [slug, { category, name, desc }])) : null;
  const card = (slug: string) => {
    const t = tools?.get(slug);
    if (!t || !ToolCard) return null;
    return (
      <div
        key={slug}
        onClickCapture={() => {
          if (!found) return;
          handoff.current?.setHandoff(found.kind === "files" ? { slug, files: found.files } : { slug, text: found.text });
          track("Paste Anything Pick", { tool: slug });
        }}
      >
        <ToolCard href={`/${locale}/${slug}/`} name={t.name} desc={t.desc} slug={slug} category={t.category as Category} />
      </div>
    );
  };

  let title = "";
  let sub = "";
  if (found?.kind === "files") {
    const size = found.files.reduce((n, f) => n + f.size, 0);
    title = found.files.length > 1 ? ui.titleFiles.replace("{count}", String(found.files.length)) : ui.titleFile.replace("{name}", found.files[0].name);
    sub = [...new Set(found.files.map(extOf).filter(Boolean))].slice(0, 4).join(", ") + ` · ${fmtSize(size)}`;
  } else if (found) {
    title = ui.titleText;
    sub = ui.looksLike.replace("{kind}", ui.kinds[found.kinds[0]] ?? found.kinds[0]);
  }
  const slugs = found?.slugs ?? [];
  const shown = all ? slugs : slugs.slice(0, SHOWN);

  return (
    <>
      <div className="mt-4 flex flex-col items-center gap-2">
        <p className="text-[13px] text-text-secondary text-pretty">{touch ? ui.hintTouch : ui.hint}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={pasteButton}>
            <Paste size={15} aria-hidden="true" />
            {ui.paste}
          </Button>
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => picker.current?.click()}>
            <FileImport size={15} aria-hidden="true" />
            {ui.choose}
          </Button>
          <input ref={picker} type="file" multiple hidden onChange={(e) => (takeFiles(Array.from(e.target.files ?? []), "picker"), (e.target.value = ""))} />
        </div>
        {note && (
          <p role="status" className="text-xs text-text-tertiary">
            {note}
          </p>
        )}
      </div>

      {dragging &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-surface-page/70 p-4 backdrop-blur-sm">
            <div className="flex w-full max-w-xl flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-brand-primary bg-surface-card/90 px-6 py-14 text-center shadow-elevated">
              <Upload size={32} aria-hidden="true" className="text-brand-primary" />
              <p className="text-lg font-semibold text-text-primary">{ui.drop}</p>
            </div>
          </div>,
          document.body,
        )}

      <Modal open={!!found} onClose={() => setFound(null)} title={title} closeLabel={ui.close} wide>
        <p className="-mt-1 mb-3 truncate text-[13px] text-text-secondary" dir="auto">
          {sub}
        </p>
        {found?.kind === "text" && (
          <pre className="mb-4 max-h-24 overflow-hidden whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section px-3 py-2 font-mono text-[12px] leading-5 text-text-secondary" dir="ltr">
            {found.text.slice(0, 400)}
          </pre>
        )}
        {!slugs.length && !(found?.kind === "files" && found.generic.length) ? (
          <p className="py-6 text-center text-sm text-text-secondary">{ui.none}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">{index && ToolCard ? shown.map(card) : skeleton(Math.min(shown.length || 2, 6))}</div>
        )}
        {index && slugs.length > SHOWN && !all && (
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" size="sm" onClick={() => setAll(true)}>
              {ui.showAll.replace("{count}", String(slugs.length))}
            </Button>
          </div>
        )}
        {index && found?.kind === "files" && found.generic.length > 0 && (
          <>
            <h3 className="mb-2 mt-5 text-[13px] font-medium text-text-tertiary">{ui.anyFile}</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">{found.generic.slice(0, all ? undefined : 4).map(card)}</div>
          </>
        )}
      </Modal>
    </>
  );
}
