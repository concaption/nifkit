"use client";
// Sheet for a folder or the dock: launch its tools, rename the folder, add tools (search over the index) and
// remove them. Changes save straight into the active mode.
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Plus, Trash2, X } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { Button } from "@/components/ui/Button";
import { CloseButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { rememberTool } from "@/components/CommandPalette";
import { search } from "@/lib/search";
import { MAX_DOCK_TOOLS, MAX_FOLDER_TOOLS, type WidgetSlot } from "@/lib/start";
import { cn } from "@/lib/utils";
import Sheet from "./Sheet";
import { useOS, type IndexTool } from "./context";

export default function EditTools({ slot, kind, onClose }: { slot: WidgetSlot; kind: "folder" | "dock"; onClose: () => void }) {
  const { ix, tool, ui, locale, updateSlot, removeSlot } = useOS();
  const [tools, setTools] = useState<string[]>(slot.tools ?? []);
  const [name, setName] = useState(slot.name ?? "");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(kind === "folder" && !(slot.tools ?? []).length);
  const max = kind === "dock" ? MAX_DOCK_TOOLS : MAX_FOLDER_TOOLS;
  const save = (next: string[], nm = name) => {
    setTools(next);
    updateSlot(slot.id, kind === "folder" ? { tools: next, name: nm.trim().slice(0, 40) } : { tools: next });
  };
  const toggle = (slug: string) => save(tools.includes(slug) ? tools.filter((s) => s !== slug) : tools.length >= max ? tools : [...tools, slug]);
  const results = useMemo(() => (!ix ? [] : q.trim() ? search(ix.engine, q, 30) : ix.tools.filter((t) => t.rank === 1)), [ix, q]);
  const list = tools.map(tool).filter((t): t is IndexTool => !!t);
  const title = kind === "dock" ? ui.startDockEdit : name || ui.startFolder;
  return (
    <Sheet open onClose={onClose} label={title} kind="center" className="sm:!h-auto sm:max-h-[min(760px,90dvh)] sm:!max-w-xl">
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        {kind === "folder" ? (
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => save(tools)}
            onKeyDown={(e) => e.key === "Enter" && save(tools)}
            placeholder={ui.startFolder}
            aria-label={ui.startFolderName}
            maxLength={40}
            dir="auto"
            className="h-10 border-transparent bg-transparent px-1 text-[17px] font-semibold shadow-none hover:border-border focus:border-brand-primary"
          />
        ) : (
          <h2 className="flex-1 text-[17px] font-semibold text-text-primary">{title}</h2>
        )}
        <CloseButton onClick={onClose} label={ui.startClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {list.length ? (
          <ul className="flex flex-wrap gap-x-1 gap-y-3">
            {list.map((t) => (
              <li key={t.slug} className="relative">
                <Link href={`/${locale}/${t.slug}/`} prefetch={false} onClick={() => rememberTool(t.slug)} className="flex w-[5.5rem] flex-col items-center gap-1.5 rounded-2xl p-1.5 text-center focus-visible:shadow-focus focus-visible:outline-none">
                  <ToolIcon slug={t.slug} category={t.category} size="lg" className="!rounded-[18px] shadow-card" />
                  <span className="line-clamp-2 text-[12px] font-medium leading-[15px] text-text-primary">{t.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => toggle(t.slug)}
                  aria-label={`${ui.startRemove}: ${t.name}`}
                  title={ui.startRemove}
                  className="absolute end-1 top-0 grid h-6 w-6 place-items-center rounded-full border border-border bg-surface-card text-text-secondary shadow-xs hover:text-semantic-error focus-visible:shadow-focus focus-visible:outline-none touch:-end-1 touch:-top-2 touch:h-9 touch:w-9"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-2 text-[13.5px] text-text-secondary">{kind === "dock" ? ui.startDockEmpty : ui.startFolderEmpty}</p>
        )}
        <div className="mt-5 border-t border-border pt-4">
          {!adding ? (
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => setAdding(true)} disabled={tools.length >= max}>
              <Plus size={14} aria-hidden="true" />
              {ui.startAddTools}
            </Button>
          ) : (
            <>
              <SearchInput value={q} onChange={setQ} debounceMs={80} placeholder={ui.startAppsSearch} ariaLabel={ui.startAppsSearch} size="sm" autoFocus />
              <p className="mt-2 text-[12px] text-text-tertiary" aria-live="polite">
                {ui.startPicked.replace("{n}", String(tools.length)).replace("{max}", String(max))}
              </p>
              <ul className="mt-2 space-y-0.5">
                {results.map((t) => {
                  const on = tools.includes(t.slug);
                  return (
                    <li key={t.slug}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={!on && tools.length >= max}
                        onClick={() => toggle(t.slug)}
                        className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-start transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-50 touch:py-2.5", on && "bg-brand-primary-light/60")}
                      >
                        <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-8 !w-8 !rounded-lg" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium text-text-primary">{t.name}</span>
                          <span className="block truncate text-[12px] text-text-tertiary">{t.desc}</span>
                        </span>
                        <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-lg border", on ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border text-text-tertiary")} aria-hidden="true">
                          {on ? <Check size={14} /> : <Plus size={14} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
      {kind === "folder" && (
        <div className="flex justify-between gap-2 border-t border-border px-5 py-3">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-semantic-error"
            onClick={() => {
              removeSlot(slot.id);
              onClose();
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            {ui.startFolderDelete}
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            {ui.startEditDone}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
