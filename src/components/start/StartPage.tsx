"use client";
// The Start page (/<locale>/start/): a calm new-tab page. Every widget can be shown, hidden and reordered
// in the Customize sheet; all settings live in localStorage "nifkit:start" (src/lib/start.ts).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, ChevronDown, ChevronUp, Clock, Globe, Image as ImageIcon, ListChecks, PinOff, Plus, Search, SlidersHorizontal, Star, StickyNote, Trash2, Upload, X } from "@/components/icons";
import VoiceSearch, { type VoiceUi } from "@/components/VoiceSearch";
import ToolIcon from "@/components/ToolIcon";
import Modal from "@/components/Modal";
import SiteTile from "@/components/start/SiteTile";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { loadIndex, prepareIndex, readRecentTools, rememberTool, type PreparedIndex } from "@/components/CommandPalette";
import { search } from "@/lib/search";
import { usePrefs } from "@/lib/prefs";
import { useFavourites } from "@/lib/favourites";
import { addBookmark, cleanUrl, togglePin, useBookmarks } from "@/lib/bookmarks";
import { ENGINES, NOTE_KEY, TODO_KEY, deleteBgImage, loadBgImage, resetStartLook, saveBgImage, setStart, useStart, webSearchUrl, type StartPrefs, type WidgetId } from "@/lib/start";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";

type Ui = Record<string, string>;
type ToolRow = { slug: string; category: Category; name: string };

/** The search index, loaded once per page when something needs it. */
function useIndex(locale: string, need: boolean) {
  const [ix, setIx] = useState<PreparedIndex | null>(null);
  useEffect(() => {
    if (!need || ix) return;
    loadIndex(locale)
      .then((i) => setIx(prepareIndex(i)))
      .catch(() => {});
  }, [need, ix, locale]);
  return ix;
}

export default function StartPage({ locale, ui }: { locale: string; ui: Ui }) {
  const prefs = useStart();
  const [mounted, setMounted] = useState(false);
  const [customize, setCustomize] = useState(false);
  useEffect(() => setMounted(true), []);
  const image = prefs.bg === "image";
  const compact = prefs.density === "compact";

  const widgets: Record<WidgetId, ReactNode> = {
    clock: <Greeting locale={locale} ui={ui} name={prefs.name} hour={prefs.clock} onImage={image} compact={compact} />,
    search: <StartSearch locale={locale} ui={ui} engine={prefs.engine} />,
    shortcuts: <Shortcuts ui={ui} locale={locale} icons={prefs.icons} compact={compact} />,
    favourites: <ToolShelf kind="favourites" locale={locale} ui={ui} />,
    recent: <ToolShelf kind="recent" locale={locale} ui={ui} />,
    note: <QuickNote ui={ui} />,
    todo: <Todo ui={ui} />,
  };
  const shown = prefs.widgets.filter((w) => w.on);

  return (
    <>
      <StartBackground prefs={prefs} />
      <div data-img={image || undefined} className={cn("group/start relative mx-auto max-w-3xl", compact ? "pt-4" : "pt-6 sm:pt-8")}>
        <div className="flex items-center justify-end gap-2">
          <Link
            href={`/${locale}/bookmarks/`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-card/85 px-3 text-[13px] font-medium text-text-secondary shadow-xs backdrop-blur transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11"
          >
            <Bookmark size={15} aria-hidden="true" />
            {ui.bmTitle}
          </Link>
          <button
            type="button"
            onClick={() => setCustomize(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-card/85 px-3 text-[13px] font-medium text-text-secondary shadow-xs backdrop-blur transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11"
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            {ui.startCustomize}
          </button>
        </div>
        <h1 className="sr-only">{ui.startTitle}</h1>
        {mounted && (
          <div className={cn("animate-fade-in flex flex-col", compact ? "gap-5 pt-4" : "gap-8 pt-[6vh]")}>
            {shown.map((w) => (
              <div key={w.id}>{widgets[w.id]}</div>
            ))}
            {!shown.length && (
              <p className="py-16 text-center text-[14px] text-text-secondary">
                <button type="button" className="font-medium text-brand-primary hover:underline" onClick={() => setCustomize(true)}>
                  {ui.startCustomize}
                </button>
              </p>
            )}
          </div>
        )}
      </div>
      <Customize open={customize} onClose={() => setCustomize(false)} prefs={prefs} ui={ui} locale={locale} />
    </>
  );
}

/* ---------- Background ---------- */

function StartBackground({ prefs }: { prefs: StartPrefs }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (prefs.bg !== "image") return;
    let u: string | null = null;
    let live = true;
    loadBgImage().then((b) => {
      if (!live || !b) return;
      u = URL.createObjectURL(b);
      setUrl(u);
    });
    const reload = () => loadBgImage().then((b) => b && live && setUrl((old) => (old && URL.revokeObjectURL(old), URL.createObjectURL(b))));
    window.addEventListener("nifkit:start-bg", reload);
    return () => {
      live = false;
      window.removeEventListener("nifkit:start-bg", reload);
      if (u) URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [prefs.bg]);
  const on = prefs.bg === "gradient" || (prefs.bg === "image" && !!url);
  // The body paints the page colour; let the fixed layer below show through while a background is on.
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    // Over a photo the footer's muted text is unreadable, so give it the page colour back.
    const foot = prefs.bg === "image" ? document.querySelector<HTMLElement>("footer") : null;
    const prevFoot = foot?.style.background ?? "";
    if (foot) foot.style.background = "rgb(var(--fx-surface-page))";
    return () => {
      document.body.style.background = prev;
      if (foot) foot.style.background = prevFoot;
    };
  }, [on, prefs.bg]);
  if (!on) return null;
  // Portal to <body>: an ancestor with a transform would otherwise clip the fixed layer to the content width.
  if (prefs.bg === "gradient")
    return createPortal(
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(70% 55% at 12% 0%, rgb(var(--fx-brand-primary) / 0.20), transparent 70%), radial-gradient(55% 50% at 95% 20%, rgb(var(--fx-brand-primary-hover) / 0.16), transparent 70%), radial-gradient(60% 60% at 50% 110%, rgb(var(--fx-brand-primary-strong) / 0.14), transparent 70%), rgb(var(--fx-surface-page))",
        }}
      />,
      document.body,
    );
  return createPortal(
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center" style={{ backgroundImage: `url(${url})` }}>
      <div className="absolute inset-0 bg-black" style={{ opacity: prefs.dim / 100 }} />
    </div>,
    document.body,
  );
}

/** Shrink big photos before saving them, so the page stays quick to open. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.size < 1.5e6) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}

/* ---------- Widgets ---------- */

function Label({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-text-tertiary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]">
        {icon}
        {children}
      </h2>
      {action}
    </div>
  );
}

function Greeting({ locale, ui, name, hour, onImage, compact }: { locale: string; ui: Ui; name: string; hour: StartPrefs["clock"]; onImage: boolean; compact: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const h = now.getHours();
  const base = h < 5 ? ui.startGoodNight : h < 12 ? ui.startGoodMorning : h < 18 ? ui.startGoodAfternoon : ui.startGoodEvening;
  const greet = name.trim() ? ui.startGreetName.replace("{greeting}", base).replace("{name}", name.trim()) : base;
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", ...(hour === "auto" ? {} : { hour12: hour === "12" }) }).format(now);
  const date = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(now);
  return (
    <div className={cn("text-center", onImage ? "text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.35)]" : "text-text-primary")}>
      <p className={cn("text-[15px] font-medium", onImage ? "text-white/85" : "text-text-secondary")} dir="auto">{greet}</p>
      <p className={cn("mt-1 font-semibold tabular-nums tracking-tight", compact ? "text-[44px] leading-[52px]" : "text-[64px] leading-[72px] sm:text-[80px] sm:leading-[88px]")} aria-live="off">
        {time}
      </p>
      <p className={cn("mt-1 text-[14px]", onImage ? "text-white/80" : "text-text-secondary")}>{date}</p>
    </div>
  );
}

function StartSearch({ locale, ui, engine }: { locale: string; ui: Ui; engine: StartPrefs["engine"] }) {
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
        className="relative flex h-13 items-center gap-3 rounded-2xl border border-border bg-surface-card px-4 shadow-card transition-[border-color,box-shadow] focus-within:border-brand-primary focus-within:shadow-focus"
      >
        <Search size={19} aria-hidden="true" className="shrink-0 text-text-tertiary" />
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

function Shortcuts({ ui, locale, icons, compact }: { ui: Ui; locale: string; icons: boolean; compact: boolean }) {
  const data = useBookmarks();
  const [adding, setAdding] = useState(false);
  const byId = useMemo(() => new Map(data.items.map((b) => [b.id, b])), [data.items]);
  const pins = data.pins.map((p) => byId.get(p)).filter((b) => !!b);
  return (
    <section>
      <Label
        icon={<Bookmark size={13} aria-hidden="true" />}
        action={
          <Link href={`/${locale}/bookmarks/`} className="text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)] group-data-[img]/start:hover:text-white">
            {ui.startManage}
          </Link>
        }
      >
        {ui.startShortcuts}
      </Label>
      <ul className={cn("grid", compact ? "grid-cols-4 gap-1.5 sm:grid-cols-8" : "grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7")}>
        {pins.map((b) => (
          <li key={b.id} className="group relative">
            <a
              href={b.url}
              rel="noopener noreferrer"
              title={`${b.title}\n${b.url}`}
              className={cn(
                "flex flex-col items-center gap-2 rounded-2xl border border-transparent text-center transition-[background-color,border-color] hover:border-border hover:bg-surface-card/85 group-data-[img]/start:hover:border-white/15 group-data-[img]/start:hover:bg-black/30 focus-visible:shadow-focus focus-visible:outline-none",
                compact ? "px-1 py-2" : "px-2 py-3",
              )}
            >
              <SiteTile title={b.title} url={b.url} icons={icons} className={compact ? "h-10 w-10 rounded-xl text-[16px]" : "h-12 w-12 rounded-2xl text-[19px]"} />
              <span className="w-full truncate text-[12.5px] font-medium text-text-primary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]" dir="auto">
                {b.title}
              </span>
            </a>
            <IconButton
              label={ui.bmUnpin}
              size="sm"
              variant="secondary"
              onClick={() => togglePin(b.id)}
              className="absolute end-1 top-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:hidden"
            >
              <PinOff aria-hidden="true" />
            </IconButton>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={cn(
              "group/add flex w-full flex-col items-center gap-2 rounded-2xl border border-transparent text-center text-text-tertiary transition-colors hover:border-border hover:bg-surface-card/85 hover:text-text-primary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)] group-data-[img]/start:hover:border-white/15 group-data-[img]/start:hover:bg-black/30 group-data-[img]/start:hover:text-white focus-visible:shadow-focus focus-visible:outline-none",
              compact ? "px-1 py-2" : "px-2 py-3",
            )}
          >
            <span className={cn("grid place-items-center rounded-2xl border border-dashed border-border-hover group-data-[img]/start:border-white/50", compact ? "h-10 w-10" : "h-12 w-12")}>
              <Plus size={20} aria-hidden="true" />
            </span>
            <span className="w-full truncate text-[12.5px] font-medium">{ui.startAddShortcut}</span>
          </button>
        </li>
      </ul>
      {!pins.length && <Suggestions ui={ui} locale={locale} icons={icons} />}
      <AddShortcut open={adding} onClose={() => setAdding(false)} ui={ui} />
    </section>
  );
}

function AddShortcut({ open, onClose, ui }: { open: boolean; onClose: () => void; ui: Ui }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (open) {
      setTitle("");
      setUrl("");
      setErr("");
    }
  }, [open]);
  const save = () => {
    const u = cleanUrl(url);
    if (!u) return setErr(ui.bmInvalidUrl);
    addBookmark({ title, url: u, folder: null, pin: true });
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={ui.startAddShortcut}
      closeLabel={ui.startClose}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {ui.cancel}
          </Button>
          <Button variant="primary" size="sm" onClick={save}>
            {ui.bmSave}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input label={ui.bmUrl} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="example.com" dir="ltr" inputMode="url" error={err || undefined} />
        <Input label={ui.bmName} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

const MUTED = "text-[13px] text-text-tertiary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]";

function ToolChips({ rows, locale, className }: { rows: ToolRow[]; locale: string; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {rows.map((t) => (
        <li key={t.slug}>
          <Link
            href={`/${locale}/${t.slug}/`}
            prefetch={false}
            className="flex items-center gap-2 rounded-xl border border-border bg-surface-card/90 py-1.5 pe-3 ps-1.5 text-[13.5px] font-medium text-text-primary shadow-xs transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none motion-reduce:hover:translate-y-0"
          >
            <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-7 !w-7 !rounded-lg" />
            {t.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Well-known sites offered as one-click shortcuts while none are pinned. Monograms only, so nothing is fetched.
const SUGGESTED = [
  { title: "YouTube", url: "https://www.youtube.com/" },
  { title: "Gmail", url: "https://mail.google.com/" },
  { title: "GitHub", url: "https://github.com/" },
  { title: "Wikipedia", url: "https://www.wikipedia.org/" },
  { title: "Reddit", url: "https://www.reddit.com/" },
  { title: "Google Drive", url: "https://drive.google.com/" },
  { title: "LinkedIn", url: "https://www.linkedin.com/" },
  { title: "ChatGPT", url: "https://chatgpt.com/" },
];

function Suggestions({ ui, locale, icons }: { ui: Ui; locale: string; icons: boolean }) {
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-border-hover bg-surface-card/70 p-3 group-data-[img]/start:border-white/30 group-data-[img]/start:bg-black/30">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-text-secondary group-data-[img]/start:text-white/90">{ui.startSuggested}</p>
        <Link href={`/${locale}/bookmarks/`} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-primary hover:underline group-data-[img]/start:text-white">
          <Upload size={13} aria-hidden="true" />
          {ui.startImportBm}
        </Link>
      </div>
      <ul className="flex flex-wrap gap-2">
        {SUGGESTED.map((s) => (
          <li key={s.url}>
            <button
              type="button"
              onClick={() => addBookmark({ title: s.title, url: s.url, folder: null, pin: true })}
              aria-label={`${ui.startAddShortcut}: ${s.title}`}
              className="flex items-center gap-2 rounded-xl border border-border bg-surface-card py-1 pe-2.5 ps-1 text-[13px] font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
            >
              <SiteTile title={s.title} url={s.url} icons={icons} className="h-7 w-7 rounded-lg text-[12px]" />
              {s.title}
              <Plus size={14} aria-hidden="true" className="text-text-tertiary" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ToolShelf({ kind, locale, ui }: { kind: "favourites" | "recent"; locale: string; ui: Ui }) {
  const { favs } = useFavourites();
  const prefs = usePrefs();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(readRecentTools()), []);
  const off = kind === "recent" && !prefs.recentTools;
  const list = off ? [] : kind === "favourites" ? favs : recent;
  // No favourites yet: suggest the most popular tool of each category instead of an empty row.
  const ix = useIndex(locale, list.length > 0 || kind === "favourites");
  const popular = kind === "favourites" && !list.length && ix ? ix.tools.filter((t) => t.rank === 1).slice(0, 8) : [];
  const rows: ToolRow[] = ix ? list.map((s) => ix.tools.find((t) => t.slug === s)).filter((t) => !!t) : [];
  const empty = off ? ui.startRecentOff : kind === "favourites" ? ui.startNoFavourites : ui.startNoRecent;
  return (
    <section id={kind === "favourites" ? "favourites" : undefined}>
      <Label icon={kind === "favourites" ? <Star size={13} aria-hidden="true" className="fill-current text-amber-500" /> : <Clock size={13} aria-hidden="true" />}>
        {kind === "favourites" ? ui.favourites : ui.cmdRecent}
      </Label>
      {popular.length ? (
        <>
          <p className={MUTED}>{ui.startPopular}</p>
          <ToolChips rows={popular} locale={locale} className="mt-2" />
        </>
      ) : !list.length ? (
        <p className={MUTED}>{empty}</p>
      ) : !ix ? (
        <div className="flex gap-2" aria-hidden="true">
          {list.slice(0, 4).map((s) => (
            <div key={s} className="skeleton h-10 w-36 rounded-xl" />
          ))}
        </div>
      ) : (
        <ToolChips rows={rows.slice(0, kind === "favourites" ? 24 : 6)} locale={locale} />
      )}
    </section>
  );
}

function QuickNote({ ui }: { ui: Ui }) {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    try {
      setText(localStorage.getItem(NOTE_KEY) || "");
    } catch {}
  }, []);
  const save = useCallback((v: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        if (v) localStorage.setItem(NOTE_KEY, v);
        else localStorage.removeItem(NOTE_KEY);
      } catch {}
    }, 300);
  }, []);
  return (
    <section>
      <Label icon={<StickyNote size={13} aria-hidden="true" />}>{ui.startNote}</Label>
      <Textarea
        value={text}
        rows={4}
        dir="auto"
        aria-label={ui.startNote}
        placeholder={ui.startNotePlaceholder}
        onChange={(e) => {
          setText(e.target.value);
          save(e.target.value);
        }}
        className="bg-surface-card/90 text-[14px] leading-6"
      />
    </section>
  );
}

type Task = { id: string; text: string; done: boolean };

function Todo({ ui }: { ui: Ui }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(TODO_KEY) || "[]");
      if (Array.isArray(v)) setTasks(v.filter((t) => t && typeof t.text === "string").slice(0, 200));
    } catch {}
  }, []);
  const save = (next: Task[]) => {
    setTasks(next);
    try {
      if (next.length) localStorage.setItem(TODO_KEY, JSON.stringify(next));
      else localStorage.removeItem(TODO_KEY);
    } catch {}
  };
  const left = tasks.filter((t) => !t.done).length;
  const done = tasks.length - left;
  return (
    <section>
      <Label
        icon={<ListChecks size={13} aria-hidden="true" />}
        action={
          done > 0 ? (
            <button type="button" onClick={() => save(tasks.filter((t) => !t.done))} className="text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90">
              {ui.startTodoClear}
            </button>
          ) : undefined
        }
      >
        {ui.startTodo}
        {tasks.length > 0 && <span className="font-normal normal-case tracking-normal">· {ui.startTodoLeft.replace("{n}", String(left))}</span>}
      </Label>
      <div className="rounded-2xl border border-border bg-surface-card/90 p-1.5 shadow-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t) return;
            save([...tasks, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: t.slice(0, 300), done: false }]);
            setText("");
          }}
          className="flex items-center gap-2 px-2"
        >
          <Plus size={16} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ui.startTodoAdd}
            aria-label={ui.startTodoAdd}
            dir="auto"
            enterKeyHint="done"
            className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-text-primary outline-none placeholder:text-text-tertiary"
          />
        </form>
        {tasks.length > 0 && (
          <ul className="border-t border-border pt-1">
            {tasks.map((t) => (
              <li key={t.id} className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-surface-section">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={t.done}
                  aria-label={t.text}
                  onClick={() => save(tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                  className={cn(
                    "grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    t.done ? "border-brand-primary bg-brand-primary text-white" : "border-border-hover hover:border-brand-primary",
                  )}
                >
                  {t.done && <Check size={13} aria-hidden="true" />}
                </button>
                <span className={cn("min-w-0 flex-1 break-words text-[14px]", t.done ? "text-text-tertiary line-through" : "text-text-primary")} dir="auto">
                  {t.text}
                </span>
                <IconButton label={ui.startTodoDelete} size="sm" onClick={() => save(tasks.filter((x) => x.id !== t.id))} className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100">
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ---------- Customize sheet ---------- */

function Field({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="mb-2">
        <h3 className="text-[13.5px] font-semibold text-text-primary">{title}</h3>
        {desc && <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

function Customize({ open, onClose, prefs, ui, locale }: { open: boolean; onClose: () => void; prefs: StartPrefs; ui: Ui; locale: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [hasImage, setHasImage] = useState(false);
  useEffect(() => {
    if (open) loadBgImage().then((b) => setHasImage(!!b));
  }, [open]);
  const move = (i: number, dir: -1 | 1) => {
    const w = [...prefs.widgets];
    const j = i + dir;
    if (j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    setStart({ widgets: w });
  };
  const widgetName = (id: WidgetId) => ui[`startW_${id}`] ?? id;
  return (
    <Modal open={open} onClose={onClose} title={ui.startCustomize} closeLabel={ui.startClose} side footer={
      <>
        <Button variant="ghost" size="sm" onClick={resetStartLook}>
          {ui.startReset}
        </Button>
        <Button variant="primary" size="sm" onClick={onClose}>
          {ui.startDone}
        </Button>
      </>
    }>
      <div className="divide-y divide-border">
        <Field title={ui.startWidgets}>
          <ul className="space-y-1">
            {prefs.widgets.map((w, i) => (
              <li key={w.id} className="flex items-center gap-2 rounded-xl px-1 py-1">
                <Switch
                  checked={w.on}
                  onChange={(on) => setStart({ widgets: prefs.widgets.map((x) => (x.id === w.id ? { ...x, on } : x)) })}
                  aria-label={widgetName(w.id)}
                  size="sm"
                />
                <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", w.on ? "text-text-primary" : "text-text-tertiary")}>{widgetName(w.id)}</span>
                <IconButton label={`${ui.startMoveUp}: ${widgetName(w.id)}`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ChevronUp aria-hidden="true" />
                </IconButton>
                <IconButton label={`${ui.startMoveDown}: ${widgetName(w.id)}`} size="sm" disabled={i === prefs.widgets.length - 1} onClick={() => move(i, 1)}>
                  <ChevronDown aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </Field>
        <Field title={ui.startName} desc={ui.startNameDesc}>
          <Input value={prefs.name} onChange={(e) => setStart({ name: e.target.value.slice(0, 40) })} aria-label={ui.startName} dir="auto" autoComplete="given-name" />
        </Field>
        <Field title={ui.startEngine} desc={ui.startEngineDesc}>
          <Select size="sm" value={prefs.engine} onChange={(v) => setStart({ engine: v as StartPrefs["engine"] })} options={ENGINES.map((e) => ({ value: e.id, label: e.name }))} aria-label={ui.startEngine} />
        </Field>
        <Field title={ui.startClock}>
          <Segmented
            value={prefs.clock}
            onChange={(v) => setStart({ clock: v })}
            label={ui.startClock}
            options={[
              { value: "auto", label: ui.startClockAuto },
              { value: "12", label: ui.startClock12 },
              { value: "24", label: ui.startClock24 },
            ]}
          />
        </Field>
        <Field title={ui.startIcons} desc={ui.startIconsDesc}>
          <Switch checked={prefs.icons} onChange={(v) => setStart({ icons: v })} aria-label={ui.startIcons} />
        </Field>
        <Field title={ui.startBg}>
          <Segmented
            value={prefs.bg}
            onChange={(v) => {
              setStart({ bg: v });
              if (v === "image" && !hasImage) file.current?.click();
            }}
            label={ui.startBg}
            options={[
              { value: "plain", label: ui.startBgPlain },
              { value: "gradient", label: ui.startBgGradient },
              { value: "image", label: ui.startBgImage },
            ]}
          />
          {prefs.bg === "image" && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => file.current?.click()}>
                  <ImageIcon size={14} aria-hidden="true" />
                  {ui.startBgPick}
                </Button>
                {hasImage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    onClick={async () => {
                      await deleteBgImage();
                      setHasImage(false);
                      setStart({ bg: "plain" });
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {ui.startBgRemove}
                  </Button>
                )}
              </div>
              <p className="text-[12.5px] leading-5 text-text-secondary">{ui.startBgNote}</p>
              <Slider label={ui.startDim} value={prefs.dim} min={0} max={80} step={5} onChange={(v) => setStart({ dim: v })} thumbLabel={ui.startDim} formatValue={(v) => `${v}%`} />
            </div>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              await saveBgImage(await shrink(f));
              setHasImage(true);
              setStart({ bg: "image" });
              window.dispatchEvent(new Event("nifkit:start-bg"));
            }}
          />
        </Field>
        <Field title={ui.startDensity}>
          <Segmented
            value={prefs.density}
            onChange={(v) => setStart({ density: v })}
            label={ui.startDensity}
            options={[
              { value: "comfortable", label: ui.startComfortable },
              { value: "compact", label: ui.startCompact },
            ]}
          />
        </Field>
        <Field title={ui.startHelpTitle} desc={ui.startHelpShort}>
          <Link href={`/${locale}/settings/#s-start`} className="text-[13px] font-medium text-brand-primary hover:underline" onClick={onClose}>
            {ui.startHelpLink}
          </Link>
        </Field>
      </div>
    </Modal>
  );
}
