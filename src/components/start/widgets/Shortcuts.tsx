"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, PinOff, Plus, Upload } from "@/components/icons";
import Modal from "@/components/Modal";
import SiteTile from "@/components/start/SiteTile";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { addBookmark, cleanUrl, togglePin, useBookmarks } from "@/lib/bookmarks";
import { cn } from "@/lib/utils";
import { Label, type Ui } from "./common";

export default function Shortcuts({ ui, locale, icons, compact }: { ui: Ui; locale: string; icons: boolean; compact: boolean }) {
  const data = useBookmarks();
  const [adding, setAdding] = useState(false);
  const byId = useMemo(() => new Map(data.items.map((b) => [b.id, b])), [data.items]);
  const pins = data.pins.map((p) => byId.get(p)).filter((b) => !!b);
  return (
    <section>
      <Label
        icon={<Bookmark size={13} aria-hidden="true" />}
        action={
          <Link prefetch={false} href={`/${locale}/bookmarks/`} className="text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)] group-data-[img]/start:hover:text-white">
            {ui.startManage}
          </Link>
        }
      >
        {ui.startShortcuts}
      </Label>
      {/* With no shortcuts yet, the suggestion card (which has its own "Add shortcut" chip) replaces the grid. */}
      <ul className={cn("grid", !pins.length && "hidden", compact ? "grid-cols-4 gap-1.5 @xl:grid-cols-8" : "grid-cols-3 gap-2 @xl:grid-cols-5 @2xl:grid-cols-7")}>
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
      {!pins.length && <Suggestions ui={ui} locale={locale} icons={icons} onCustom={() => setAdding(true)} />}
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

function Suggestions({ ui, locale, icons, onCustom }: { ui: Ui; locale: string; icons: boolean; onCustom: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border-hover bg-surface-card/70 p-3 group-data-[img]/start:border-white/30 group-data-[img]/start:bg-black/30">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-text-secondary group-data-[img]/start:text-white/90">{ui.startSuggested}</p>
        <Link prefetch={false} href={`/${locale}/bookmarks/`} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-primary hover:underline group-data-[img]/start:text-white">
          <Upload size={13} aria-hidden="true" />
          {ui.startImportBm}
        </Link>
      </div>
      <ul className="start-swipe flex gap-2 max-sm:-mx-3 max-sm:overflow-x-auto max-sm:px-3 max-sm:pb-1 sm:flex-wrap">
        {SUGGESTED.map((s) => (
          <li key={s.url} className="shrink-0">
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
        <li className="shrink-0">
          <button
            type="button"
            onClick={onCustom}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-dashed border-border-hover px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:border-brand-primary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11 group-data-[img]/start:border-white/40 group-data-[img]/start:text-white/90"
          >
            <Plus size={14} aria-hidden="true" />
            {ui.startAddShortcut}
          </button>
        </li>
      </ul>
    </div>
  );
}
