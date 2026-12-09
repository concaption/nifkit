"use client";
// Merge PDF: files as cards in the order they will be joined. Drag a card (or use its arrows) to reorder,
// rotate a whole file, pick only some of its pages in a dialog, unlock protected files, then merge.
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpDown, FilePlus, Layers, Lock, Merge, RotateCw, Unlock, X } from "@/components/icons";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { PickerPopover } from "@/components/ui/PickerPopover";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { ErrorText, FileResult, fmt, formatBytes, type ToolProps } from "./kit";
import { Cover } from "./_pdf/Cover";
import { formatRanges, loadPdfLib, openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { PasswordError } from "./_pdf/decrypt";
import { PagePicker } from "./_pdf/PagePicker";
import { move, usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfDrop, isPdf, readPdf } from "./_pdf/PdfFile";

type Item = { id: number; file: File; raw: Uint8Array; bytes?: Uint8Array; pages: number; range: string; rot: number; locked: boolean; bad?: boolean };
let ids = 0;

export default function MergePdf({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState("merged");
  const [blankOdd, setBlankOdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [unlock, setUnlock] = useState<number | null>(null);
  const [pw, setPw] = useState("");
  const [wrong, setWrong] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const sortBtn = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = (fn: (xs: Item[]) => Item[]) => {
    setResult(null);
    setItems(fn);
  };
  const patch = (id: number, p: Partial<Item>) => set((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const load = async (it: Item, pass = "") => {
    try {
      const { bytes } = await readPdf(it.raw, pass);
      const doc = await openPdfLib(bytes);
      patch(it.id, { bytes, pages: doc.getPageCount(), locked: false });
      return true;
    } catch (e) {
      if (e instanceof PasswordError) patch(it.id, { locked: true });
      else patch(it.id, { bad: true });
      return false;
    }
  };
  const add = async (files: File[]) => {
    const fresh: Item[] = [];
    for (const file of files.filter(isPdf)) fresh.push({ id: ++ids, file, raw: new Uint8Array(await file.arrayBuffer()), pages: 0, range: "", rot: 0, locked: false });
    set((xs) => [...xs, ...fresh]);
    fresh.forEach((it) => load(it));
  };

  const ready = items.filter((x) => x.bytes && !x.bad);
  const count = (x: Item) => tryRanges(x.range, x.pages)?.length ?? 0;
  const total = ready.reduce((a, x) => a + count(x) + (blankOdd && count(x) % 2 ? 1 : 0), 0);
  const waiting = items.filter((x) => x.locked).length;

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument, degrees } = await loadPdfLib();
      const out = await PDFDocument.create();
      for (const it of ready) {
        const src = await openPdfLib(it.bytes!);
        const pages = await out.copyPages(src, tryRanges(it.range, it.pages)!);
        for (const p of pages) {
          if (it.rot) p.setRotation(degrees((p.getRotation().angle + it.rot) % 360));
          out.addPage(p);
        }
        if (blankOdd && pages.length % 2) {
          const { width, height } = pages[pages.length - 1].getSize();
          out.addPage([width, height]);
        }
      }
      setResult(pdfBlob(await out.save({ useObjectStreams: true })));
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  const sortBy = (k: "az" | "za" | "rev") => {
    setSortOpen(false);
    const cmp = (a: Item, b: Item) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true, sensitivity: "base" });
    set((xs) => (k === "rev" ? [...xs].reverse() : [...xs].sort((a, b) => (k === "az" ? cmp(a, b) : cmp(b, a)))));
  };
  const picking = items.find((x) => x.id === pick) ?? null;
  const unlocking = items.find((x) => x.id === unlock) ?? null;

  if (!items.length) return <PdfDrop c={c} multiple hint={t.dropHint} onFiles={add} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-auto text-sm text-text-secondary tabular-nums" aria-live="polite">
          {fmt(t.summary, { files: items.length, n: total })}
          <span className="hidden text-text-tertiary sm:inline"> · {t.dragHint}</span>
        </span>
        <Button ref={sortBtn} variant="secondary" size="sm" className="gap-1.5" aria-haspopup="menu" aria-expanded={sortOpen} disabled={items.length < 2} onClick={() => setSortOpen((o) => !o)}>
          <ArrowUpDown size={14} aria-hidden="true" />
          {t.sort}
        </Button>
        <PickerPopover anchor={sortBtn} open={sortOpen} onClose={() => setSortOpen(false)} align="end" label={t.sort}>
          <div className="w-48 p-1" role="menu">
            {(
              [
                ["az", t.sortAz],
                ["za", t.sortZa],
                ["rev", t.sortReverse],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="menuitem" onClick={() => sortBy(k)} className="block w-full rounded-md px-2.5 py-1.5 text-start text-sm text-text-primary hover:bg-surface-hover">
                {label}
              </button>
            ))}
          </div>
        </PickerPopover>
        <Button variant="ghost" size="sm" onClick={() => set(() => [])}>
          {c.clear}
        </Button>
      </div>

      <div
        onDragOver={(e) => {
          if (drag === null && e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (drag !== null || !e.dataTransfer.files.length) return;
          e.preventDefault();
          add([...e.dataTransfer.files]);
        }}
      >
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((it, i) => {
            const n = count(it);
            const partial = it.pages > 0 && n !== it.pages;
            return (
              <li
                key={it.id}
                draggable
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i));
                }}
                onDragOver={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  setOver(i);
                }}
                onDragLeave={() => setOver((o) => (o === i ? null : o))}
                onDrop={(e) => {
                  if (drag === null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (drag !== i) set((xs) => move(xs, drag, i));
                  setDrag(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                className={cn(
                  "group relative flex min-w-0 cursor-grab flex-col overflow-hidden rounded-xl border bg-surface-card shadow-xs transition-[border-color,box-shadow,opacity] duration-150 active:cursor-grabbing",
                  over === i && drag !== i ? "border-brand-primary shadow-[0_0_0_2px_rgb(var(--fx-brand-primary)/0.25)]" : "border-border hover:border-border-hover",
                  drag === i && "opacity-40",
                  it.bad && "border-semantic-error/60",
                )}
              >
                <div className="relative grid aspect-[3/4] place-items-center overflow-hidden bg-surface-section p-3">
                  <span className="block h-full w-full transition-transform duration-200" style={{ transform: `rotate(${it.rot}deg) scale(${it.rot % 180 ? 0.75 : 1})` }}>
                    <Cover bytes={it.bytes} width={240} className="h-full w-full rounded-sm border-0 bg-transparent shadow-xs" />
                  </span>
                  <span className="absolute start-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-text-primary px-1.5 text-xs font-semibold tabular-nums text-surface-card">{i + 1}</span>
                  {it.pages > 0 && (
                    <span className={cn("absolute end-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums shadow-xs", partial ? "bg-brand-primary text-brand-on-primary" : "border border-border bg-surface-card/95 text-text-secondary")}>
                      {partial ? fmt(t.pagesOf, { n, total: it.pages }) : fmt(t.pageCount, { n: it.pages })}
                    </span>
                  )}
                  {it.locked && (
                    <div className="absolute inset-0 grid place-items-center bg-surface-card/85 p-3 text-center backdrop-blur-[2px]">
                      <div className="space-y-2">
                        <Lock size={22} aria-hidden="true" className="mx-auto text-text-secondary" />
                        <p className="text-xs text-text-secondary">{t.locked}</p>
                        <Button
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            setPw("");
                            setWrong(false);
                            setUnlock(it.id);
                          }}
                        >
                          <Unlock size={14} aria-hidden="true" />
                          {t.unlock}
                        </Button>
                      </div>
                    </div>
                  )}
                  {it.bad && <div className="absolute inset-x-2 bottom-2 rounded-md bg-surface-card/95 p-2 text-xs text-semantic-error shadow-xs">{t.badPdf}</div>}
                </div>
                <div className="border-t border-border px-2.5 pb-1 pt-2">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto" title={it.file.name}>
                    {it.file.name}
                  </div>
                  <div className="text-xs tabular-nums text-text-tertiary">{formatBytes(it.file.size)}</div>
                </div>
                <div className="flex items-center justify-between gap-0.5 px-1 pb-1">
                  <span className="flex">
                    <IconButton label={t.moveEarlier} size="sm" disabled={i === 0} onClick={() => set((xs) => move(xs, i, i - 1))}>
                      <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
                    </IconButton>
                    <IconButton label={t.moveLater} size="sm" disabled={i === items.length - 1} onClick={() => set((xs) => move(xs, i, i + 1))}>
                      <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
                    </IconButton>
                  </span>
                  <span className="flex">
                    <IconButton label={t.rotate} size="sm" disabled={!it.bytes} onClick={() => patch(it.id, { rot: (it.rot + 90) % 360 })}>
                      <RotateCw aria-hidden="true" />
                    </IconButton>
                    <IconButton label={t.choosePages} size="sm" disabled={!it.bytes || it.pages < 2} onClick={() => setPick(it.id)}>
                      <Layers aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" onClick={() => set((xs) => xs.filter((x) => x.id !== it.id))}>
                      <X aria-hidden="true" />
                    </IconButton>
                  </span>
                </div>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="grid h-full min-h-48 w-full place-items-center rounded-xl border-2 border-dashed border-border bg-surface-section/50 p-4 text-sm text-text-secondary transition hover:border-brand-primary hover:text-brand-primary"
            >
              <span className="space-y-2 text-center">
                <FilePlus size={26} aria-hidden="true" className="mx-auto" />
                <span className="block font-medium">{t.addPdfs}</span>
              </span>
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              hidden
              onChange={(e) => {
                add([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </li>
        </ul>
      </div>

      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1 sm:max-w-xs">
            <Input label={t.fileName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
          </div>
          <Button size="lg" className="w-full gap-1.5 sm:ms-auto sm:w-auto" isLoading={busy} disabled={ready.length < 2 || waiting > 0} onClick={run}>
            <Merge size={16} aria-hidden="true" />
            {ready.length < 2 ? t.merge : fmt(t.mergeN, { n: ready.length })}
          </Button>
        </div>
        <Switch checked={blankOdd} onChange={(v) => { setResult(null); setBlankOdd(v); }} label={t.blankOdd} />
        <p className="-mt-2 ps-12 text-xs text-text-tertiary">{t.blankOddHint}</p>
        {(ready.length < 2 || waiting > 0) && (
          <p className="text-sm text-text-secondary" aria-live="polite">
            {waiting > 0 ? fmt(t.waitingLocked, { n: waiting }) : t.addOneMore}
          </p>
        )}
      </div>

      <FileResult c={c} blob={result} filename={`${name.trim() || "merged"}.pdf`} />
      <ErrorText msg={err} />

      {picking && <PickPages item={picking} t={t} c={c} onClose={() => setPick(null)} onSave={(range) => patch(picking.id, { range })} />}

      <Modal
        open={!!unlocking}
        onClose={() => setUnlock(null)}
        title={unlocking ? fmt(t.unlockTitle, { name: unlocking.file.name }) : ""}
        closeLabel={t.close}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUnlock(null)}>
              {t.cancel}
            </Button>
            <Button type="submit" form="merge-unlock" className="gap-1.5" disabled={!pw}>
              <Unlock size={14} aria-hidden="true" />
              {t.unlock}
            </Button>
          </>
        }
      >
        <form
          id="merge-unlock"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!unlocking) return;
            if (await load(unlocking, pw)) setUnlock(null);
            else setWrong(true);
          }}
        >
          <Input type="password" label={t.needPassword} value={pw} autoComplete="off" error={wrong ? t.wrongPassword : undefined} onChange={(e) => { setPw(e.target.value); setWrong(false); }} />
        </form>
      </Modal>
    </div>
  );
}

function PickPages({ item, t, c, onClose, onSave }: { item: Item; t: Record<string, string>; c: ToolProps["c"]; onClose: () => void; onSave: (range: string) => void }) {
  const { doc } = usePdfjs(item.bytes ?? null);
  const thumbs = useThumbs(doc, 140);
  const [sel, setSel] = useState(() => new Set(tryRanges(item.range, item.pages) ?? []));
  const all = sel.size === item.pages;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={fmt(t.choosePagesOf, { name: item.file.name })}
      closeLabel={t.close}
      footer={
        <>
          <span className="me-auto text-sm text-text-secondary tabular-nums">{fmt(t.selectedCount, { n: sel.size, total: item.pages })}</span>
          <Button variant="ghost" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            disabled={!sel.size}
            onClick={() => {
              onSave(all ? "" : formatRanges([...sel]));
              onClose();
            }}
          >
            {t.done}
          </Button>
        </>
      }
    >
      <PagePicker total={item.pages} thumbs={thumbs} selected={sel} onChange={setSel} t={t} label={t.pagesToInclude} rotation={() => item.rot} />
    </Modal>
  );
}
