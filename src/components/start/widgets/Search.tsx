"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Globe } from "@/components/icons";
import EngineMenu from "../os/Engines";
import VoiceSearch, { type VoiceUi } from "@/components/VoiceSearch";
import ToolIcon from "@/components/ToolIcon";
import { loadIndex, rememberTool } from "@/lib/palette";
import { prepareIndex } from "@/lib/palette-index";
import { search } from "@/lib/search";
import { ENGINES, webSearchUrl, type StartPrefs } from "@/lib/start";
import { cn } from "@/lib/utils";
import { useIndex, type Ui } from "./common";

export default function StartSearch({ locale, ui, engine }: { locale: string; ui: Ui; engine: StartPrefs["engine"] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState(0);
  const [need, setNeed] = useState(false);
  const ix = useIndex(locale, need);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // Focus the box on desktop (a new tab should be ready to type), and "/" jumps back to it from anywhere.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const voiceUi = Object.fromEntries(["voiceSearch", "voiceStop", "voiceListening", "voiceDownloading", "voiceCloudNote", "voiceCloudOk", "voiceCancel", "voiceDenied", "voiceNothing", "voiceFailed"].map((k) => [k, ui[k]])) as VoiceUi;
  const engineName = ENGINES.find((e) => e.id === engine)?.name ?? ENGINES[0].name;
  const results = useMemo(() => (ix && q.trim() ? search(ix.engine, q, 6) : []), [ix, q]);
  const options = q.trim() ? results.length + 1 : 0;
  useEffect(() => setActive(0), [q]);

  const openTool = (slug: string) => {
    rememberTool(slug);
    router.push(`/${locale}/${slug}/`);
  };
  const web = () => {
    location.href = webSearchUrl(engine, q.trim());
  };
  const submit = async () => {
    if (!q.trim()) return;
    if (active < results.length) return openTool(results[active].slug);
    if (active === results.length && results.length) return web();
    // The index may still be loading: wait for it, so a tool name never goes to the web by accident.
    const p = ix ?? (await loadIndex(locale).then(prepareIndex).catch(() => null));
    const hit = p ? search(p.engine, q, 1)[0] : undefined;
    if (hit) openTool(hit.slug);
    else web();
  };
  const open = focus && options > 0;
  return (
    <div className="relative mx-auto w-full max-w-xl">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="start-card start-field relative flex h-13 items-center gap-2 rounded-2xl border border-border bg-surface-card px-4 shadow-card transition-[border-color,box-shadow] focus-within:border-brand-primary focus-within:shadow-focus"
      >
        <EngineMenu engine={engine} label={ui.startEngineIs ?? "{engine}"} title={ui.startEngine} />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setNeed(true);
          }}
          onFocus={() => {
            setFocus(true);
            setNeed(true);
          }}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && options) {
              e.preventDefault();
              setActive((a) => (a + 1) % options);
            } else if (e.key === "ArrowUp" && options) {
              e.preventDefault();
              setActive((a) => (a - 1 + options) % options);
            } else if (e.key === "Escape") setQ("");
          }}
          placeholder={ui.startSearchPlaceholder}
          aria-label={ui.startSearchPlaceholder}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          className="h-13 min-w-0 flex-1 bg-transparent py-3.5 text-[15px] text-text-primary outline-none placeholder:text-text-tertiary"
        />
        <kbd className="hidden shrink-0 rounded-md border border-border px-1.5 py-0.5 font-mono text-[11px] text-text-tertiary sm:inline-block touch:!hidden" aria-hidden="true">
          /
        </kbd>
        <span className="-me-2 flex">
          <VoiceSearch
            locale={locale}
            ui={voiceUi}
            onText={(text) => {
              setQ(text);
              setNeed(true);
              input.current?.focus();
            }}
          />
        </span>
      </form>
      {open && (
        <div id={`${id}-list`} role="listbox" aria-label={ui.startSearchPlaceholder} className="animate-pop-in absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-border bg-surface-card p-1.5 shadow-2xl">
          {results.map((t, i) => (
            <a
              key={t.slug}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              href={`/${locale}/${t.slug}/`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setActive(i)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                openTool(t.slug);
              }}
              className={cn("flex items-center gap-3 rounded-xl px-2.5 py-2", i === active && "bg-surface-section")}
            >
              <ToolIcon slug={t.slug} category={t.category} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-text-primary">{t.name}</span>
                <span className="block truncate text-[12px] text-text-tertiary">{t.desc}</span>
              </span>
            </a>
          ))}
          <button
            type="button"
            id={`${id}-${results.length}`}
            role="option"
            aria-selected={active === results.length}
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => setActive(results.length)}
            onClick={web}
            className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start", active === results.length && "bg-surface-section")}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-section text-text-secondary" aria-hidden="true">
              <Globe size={17} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[14px] text-text-primary">{ui.startSearchWeb.replace("{engine}", engineName).replace("{q}", q.trim())}</span>
          </button>
        </div>
      )}
    </div>
  );
}
