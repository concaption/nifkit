"use client";
// Version history for the open note (saved automatically every few minutes while you write, and before a restore)
// and recently deleted notes. Preview a version, then restore it; the current text is saved as a version first.
import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { Segmented } from "../kit";
import { ago, countWords, loadTrash, titleOf, versionsOf, type Note, type Version } from "./store";
import { fmt } from "../kit";
import { History as HistoryIcon, RotateCcw } from "@/components/icons";
import { cn } from "@/lib/utils";

type T = Record<string, string>;

export function HistoryDialog({ open, onClose, note, t, lang, onRestore, onUndelete, onEmptyTrash, closeLabel }: {
  open: boolean;
  onClose: () => void;
  note: Note;
  t: T;
  lang: string;
  closeLabel: string;
  onRestore: (v: Version) => void;
  onUndelete: (id: string) => void;
  onEmptyTrash: () => void;
}) {
  const [tab, setTab] = useState<"versions" | "deleted">("versions");
  const [sel, setSel] = useState<number | null>(null);
  // Re-read storage each time the dialog opens.
  const versions = useMemo(() => (open ? versionsOf(note.id) : []), [open, note.id]);
  const trash = useMemo(() => (open ? loadTrash() : []), [open, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = sel != null ? versions[sel] : null;

  return (
    <Modal
      open={open}
      onClose={() => {
        setSel(null);
        onClose();
      }}
      title={t.history}
      closeLabel={closeLabel}
      wide
      footer={
        tab === "versions" && picked ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setSel(null)}>
              {t.back}
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => (onRestore(picked), setSel(null))}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.restoreVersion}
            </Button>
          </>
        ) : tab === "deleted" && trash.length ? (
          <Button variant="ghost" size="sm" onClick={onEmptyTrash}>
            {t.emptyTrash}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {!picked && (
          <Segmented
            label={t.history}
            value={tab}
            onChange={(v) => setTab(v)}
            options={[
              { value: "versions", label: t.thisNote },
              { value: "deleted", label: `${t.deletedNotes}${trash.length ? ` (${trash.length})` : ""}` },
            ]}
          />
        )}
        {tab === "versions" &&
          (picked ? (
            <div>
              <p className="mb-2 text-[12.5px] text-text-secondary">
                {new Date(picked.t).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })} · {fmt(t.wordsN, { n: countWords(picked.text).toLocaleString(lang) })}
              </p>
              <div className="np-doc max-h-[50dvh] overflow-y-auto rounded-xl border border-border bg-surface-section/50 p-4 text-[14px] leading-6 text-text-primary" dangerouslySetInnerHTML={{ __html: picked.html }} />
            </div>
          ) : versions.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {versions.map((v, i) => (
                <li key={v.t}>
                  <button type="button" onClick={() => setSel(i)} className="flex w-full items-start gap-3 px-3.5 py-3 text-start transition-colors hover:bg-surface-section">
                    <HistoryIcon size={16} className="mt-0.5 shrink-0 text-text-tertiary" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-[13.5px] font-medium text-text-primary">{ago(v.t, lang)}</span>
                        <span className="shrink-0 text-[12px] text-text-tertiary">{fmt(t.wordsN, { n: countWords(v.text).toLocaleString(lang) })}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-text-secondary" dir="auto">
                        {v.text.trim().slice(0, 160)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-text-secondary">{t.noVersions}</p>
          ))}
        {tab === "deleted" &&
          (trash.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {trash.map((x) => (
                <li key={x.note.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-text-primary" dir="auto">
                      {titleOf(x.note.text, t.untitled)}
                    </span>
                    <span className="block text-[12px] text-text-tertiary">{fmt(t.deletedAgo, { when: ago(x.at, lang) })}</span>
                  </span>
                  <Button variant="secondary" size="sm" className={cn("shrink-0 gap-1.5")} onClick={() => onUndelete(x.note.id)}>
                    <RotateCcw size={14} aria-hidden="true" />
                    {t.restore}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-text-secondary">{t.noDeleted}</p>
          ))}
        <p className="text-[12px] text-text-tertiary">{t.historyNote}</p>
      </div>
    </Modal>
  );
}
