"use client";
// Kanban board: several boards, columns with optional WIP limits, cards with labels, due dates and notes.
// Drag cards with the mouse (or the grip on touch); keyboard: Space picks a card up, arrows move it, Space drops.
// Saved in this browser (localStorage); export Markdown, CSV or JSON, import JSON (also Trello board exports).
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Calendar, FileText, GripVertical, Plus, Settings, Tag, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChipGroup, copyText, download, fmt, type ToolProps } from "./kit";
import { BoardBar, DataBar, KeyHints } from "./_tk-productivity/BoardBar";
import { Dialog, SWATCHES, swatch } from "./_tk-productivity/Dialog";
import { boardToCsv, boardToMarkdown, fromTrello, locate, moveCard, parseBoard, sampleBoard, type Board, type Card, type Column } from "./_tk-productivity/kanban";
import { parseCollection, slugify, todayIso, uid, useLocalDoc, type Collection } from "./_tk-productivity/store";

const KEY = "nifkit:tk-kanban";
type Doc = Collection<Board>;
type Over = { col: string; idx: number; before: string | null };
type Drag = { id: string; x: number; y: number; dx: number; dy: number; w: number; over: Over | null };

export default function KanbanBoard({ t, c }: ToolProps) {
  const { doc, setDoc, status, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => {
      const b = sampleBoard(t.sampleName, [t.colTodo, t.colDoing, t.colDone], todayIso());
      return { v: 1, current: b.id, items: [b] };
    },
    (v) => parseCollection(v, parseBoard),
  );
  const board = doc.items.find((b) => b.id === doc.current) ?? doc.items[0];
  const [today, setToday] = useState("");
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    setToday(todayIso());
    setLocale(intlLocale(document.documentElement.lang) || "en");
  }, []);
  const [q, setQ] = useState("");
  const [labelFilter, setLabelFilter] = useState<string[]>([]);
  const [editCard, setEditCard] = useState<string | null>(null);
  const [editCol, setEditCol] = useState<string | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [grab, setGrab] = useState<{ id: string; snapshot: Doc } | null>(null);
  const [announce, setAnnounce] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);

  const setBoard = (f: (b: Board) => Board, history = true) => setDoc((d) => ({ ...d, items: d.items.map((b) => (b.id === board.id ? f(b) : b)) }), history);
  const setCol = (id: string, p: Partial<Column>, history = true) => setBoard((b) => ({ ...b, columns: b.columns.map((x) => (x.id === id ? { ...x, ...p } : x)) }), history);
  const setCard = (id: string, p: Partial<Card>, history = true) =>
    setBoard((b) => ({ ...b, columns: b.columns.map((col) => ({ ...col, cards: col.cards.map((x) => (x.id === id ? { ...x, ...p } : x)) })) }), history);
  const removeCard = (id: string) => setBoard((b) => ({ ...b, columns: b.columns.map((col) => ({ ...col, cards: col.cards.filter((x) => x.id !== id) })) }));

  const ql = q.trim().toLowerCase();
  const matches = (card: Card) =>
    (!ql || card.title.toLowerCase().includes(ql) || (card.desc ?? "").toLowerCase().includes(ql)) && (!labelFilter.length || (card.labels ?? []).some((l) => labelFilter.includes(l)));

  const focusCard = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)?.focus());
  const colName = (i: number) => board.columns[i]?.name || t.untitled;

  // ---- Pointer drag ----
  const pending = useRef<{ id: string; sx: number; sy: number; dx: number; dy: number; w: number; started: boolean } | null>(null);
  const overAt = (x: number, y: number, id: string): Over | null => {
    const colEl = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-col]");
    if (!colEl) return null;
    const colId = colEl.dataset.col!;
    const col = board.columns.find((cc) => cc.id === colId);
    if (!col) return null;
    const rest = col.cards.filter((cc) => cc.id !== id);
    const els = [...colEl.querySelectorAll<HTMLElement>("[data-card]")].filter((el) => el.dataset.card !== id);
    const next = els.find((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    if (next) return { col: colId, idx: rest.findIndex((cc) => cc.id === next.dataset.card), before: next.dataset.card! };
    const last = els[els.length - 1];
    return { col: colId, idx: last ? rest.findIndex((cc) => cc.id === last.dataset.card) + 1 : rest.length, before: null };
  };
  const onPointerDown = (e: React.PointerEvent, card: Card, handle: boolean) => {
    if (e.button !== 0 || (e.pointerType !== "mouse" && !handle)) return;
    if (!handle && (e.target as HTMLElement).closest("button:not([data-card]),input,textarea")) return;
    const el = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-card]");
    if (!el) return;
    const r = el.getBoundingClientRect();
    pending.current = { id: card.id, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, started: false };
    if (handle) e.preventDefault();
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = pending.current;
      if (!p) return;
      if (!p.started) {
        if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
        p.started = true;
        checkpoint();
      }
      e.preventDefault();
      const sc = scroller.current;
      if (sc) {
        const r = sc.getBoundingClientRect();
        if (e.clientX < r.left + 48) sc.scrollLeft -= 14;
        else if (e.clientX > r.right - 48) sc.scrollLeft += 14;
      }
      dragRef.current = { id: p.id, x: e.clientX, y: e.clientY, dx: p.dx, dy: p.dy, w: p.w, over: overAt(e.clientX, e.clientY, p.id) };
      setDrag(dragRef.current);
    };
    const up = () => {
      const p = pending.current;
      pending.current = null;
      if (!p?.started) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const d = dragRef.current;
      setDrag(null);
      if (d?.over) {
        const over = d.over;
        setBoard((b) => moveCard(b, d.id, over.col, over.idx), false);
        const ci = board.columns.findIndex((cc) => cc.id === over.col);
        setAnnounce(fmt(t.movedTo, { column: colName(ci) }));
      }
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  });

  // ---- Keyboard ----
  const onCardKey = (e: React.KeyboardEvent, card: Card) => {
    if (e.target !== e.currentTarget) return;
    const pos = locate(board, card.id);
    if (!pos) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const k = e.key;
    const horiz = k === "ArrowLeft" || k === "ArrowRight" ? ((k === "ArrowRight") !== rtl ? 1 : -1) : 0;
    const vert = k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0;
    const moving = grab?.id === card.id || e.altKey;
    if (moving && (horiz || vert)) {
      e.preventDefault();
      if (horiz) {
        const ci = pos.col + horiz;
        if (ci < 0 || ci >= board.columns.length) return;
        setBoard((b) => moveCard(b, card.id, b.columns[ci].id, Math.min(pos.idx, b.columns[ci].cards.length)), !grab);
        setAnnounce(fmt(t.movedTo, { column: colName(ci) }));
      } else {
        const ni = pos.idx + vert;
        if (ni < 0 || ni >= board.columns[pos.col].cards.length) return;
        setBoard((b) => moveCard(b, card.id, b.columns[pos.col].id, ni), !grab);
        setAnnounce(fmt(t.movedPos, { n: ni + 1, total: board.columns[pos.col].cards.length }));
      }
      focusCard(card.id);
      return;
    }
    if (k === " ") {
      e.preventDefault();
      if (grab?.id === card.id) {
        setGrab(null);
        setAnnounce(fmt(t.dropped, { column: colName(pos.col) }));
      } else {
        checkpoint();
        setGrab({ id: card.id, snapshot: doc });
        setAnnounce(fmt(t.pickedUp, { card: card.title }));
      }
    } else if (k === "Escape" && grab) {
      e.preventDefault();
      setDoc(grab.snapshot, false);
      setGrab(null);
      setAnnounce(t.moveCancelled);
      focusCard(card.id);
    } else if (k === "Enter") {
      e.preventDefault();
      setEditCard(card.id);
    } else if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      const col = board.columns[pos.col];
      const next = col.cards[pos.idx + 1] ?? col.cards[pos.idx - 1];
      removeCard(card.id);
      setAnnounce(fmt(t.cardDeleted, { card: card.title }));
      if (next) focusCard(next.id);
    } else if (vert) {
      e.preventDefault();
      const n = board.columns[pos.col].cards[pos.idx + vert];
      if (n) focusCard(n.id);
    } else if (horiz) {
      e.preventDefault();
      const col = board.columns[pos.col + horiz];
      const n = col?.cards[Math.min(pos.idx, col.cards.length - 1)];
      if (n) focusCard(n.id);
    }
  };

  const dateLabel = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, { month: "short", day: "numeric" });
  };

  const card = editCard ? board.columns.flatMap((x) => x.cards).find((x) => x.id === editCard) : undefined;
  const cardCol = editCard ? board.columns.find((x) => x.cards.some((y) => y.id === editCard)) : undefined;
  const col = editCol ? board.columns.find((x) => x.id === editCol) : undefined;
  const colIdx = col ? board.columns.indexOf(col) : -1;
  const draggedCard = drag ? board.columns.flatMap((x) => x.cards).find((x) => x.id === drag.id) : undefined;
  const colorNames = useMemo(() => Object.fromEntries(SWATCHES.map((s) => [`c_${s.id}`, t[`c_${s.id}`]])), [t]);

  const addCard = (colId: string) => {
    const title = draft.trim();
    if (!title) return;
    setBoard((b) => ({ ...b, columns: b.columns.map((x) => (x.id === colId ? { ...x, cards: [...x.cards, { id: uid(), title: title.slice(0, 300) }] } : x)) }));
    setDraft("");
  };

  const importText = (txt: string, file: File): string | null => {
    const raw = JSON.parse(txt);
    const trello = fromTrello(raw);
    const col = trello ? null : parseCollection(raw, parseBoard);
    const one = trello ?? (col ? null : parseBoard(raw));
    const added = (trello || one ? [trello ?? one!] : col?.items ?? []).map((b) => ({ ...b, id: uid(), name: b.name || file.name.replace(/\.\w+$/, "") }));
    if (!added.length) return t.importBad;
    setDoc((d) => ({ ...d, current: added[0].id, items: [...d.items, ...added] }));
    return null;
  };
  const md = () => boardToMarkdown(board, board.name || t.untitled);

  return (
    <div className="space-y-4">
      <BoardBar
        t={{ ...t, collection: t.boardLabel, newCollection: t.newBoard }}
        items={doc.items}
        current={board.id}
        onSelect={(id) => setDoc((d) => ({ ...d, current: id }), false)}
        onNew={() => {
          const b: Board = { id: uid(), name: fmt(t.boardN, { n: doc.items.length + 1 }), labels: [], columns: [t.colTodo, t.colDoing, t.colDone].map((name) => ({ id: uid(), name, cards: [] })) };
          setDoc((d) => ({ ...d, current: b.id, items: [...d.items, b] }));
        }}
        onRename={(name) => setBoard((b) => ({ ...b, name }))}
        onDelete={() =>
          setDoc((d) => {
            const items = d.items.filter((b) => b.id !== board.id);
            if (!items.length) {
              const b: Board = { id: uid(), name: fmt(t.boardN, { n: 1 }), labels: [], columns: [t.colTodo, t.colDoing, t.colDone].map((name) => ({ id: uid(), name, cards: [] })) };
              return { ...d, current: b.id, items: [b] };
            }
            return { ...d, items, current: items[0].id };
          })
        }
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} size="sm" ariaLabel={t.search} placeholder={t.search} className="w-full sm:w-52" />
        {board.labels.length > 0 && (
          <ChipGroup<string>
            label={t.labels}
            size="sm"
            multi
            value={labelFilter}
            onChange={setLabelFilter}
            options={board.labels.map((l) => ({ value: l.id, label: <><span className="h-2 w-2 rounded-full" style={{ background: swatch(l.color).solid }} />{l.name || t.untitled}</> }))}
          />
        )}
        <Button size="sm" variant="ghost" className="ms-auto gap-1.5" onClick={() => setLabelsOpen(true)}>
          <Tag size={15} aria-hidden="true" />
          {t.manageLabels}
        </Button>
      </div>

      <div ref={scroller} className="-mx-1 overflow-x-auto px-1 pb-2" role="region" aria-label={board.name || t.untitled} tabIndex={-1}>
        <div className="flex items-start gap-3">
          {board.columns.map((column) => {
            const over = drag?.over?.col === column.id ? drag.over : null;
            const n = column.cards.length;
            const full = !!column.limit && n > column.limit;
            return (
              <section
                key={column.id}
                data-col={column.id}
                aria-label={column.name || t.untitled}
                className={cn("flex w-[min(18rem,78vw)] shrink-0 flex-col rounded-2xl border bg-surface-section p-2", over ? "border-brand-primary/50" : "border-border", full && "border-semantic-warning/60")}
              >
                <header className="flex items-center gap-1 px-1 pb-2">
                  <input
                    value={column.name}
                    onFocus={checkpoint}
                    onChange={(e) => setCol(column.id, { name: e.target.value.slice(0, 80) }, false)}
                    aria-label={t.columnName}
                    dir="auto"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 text-[14px] font-semibold text-text-primary outline-none hover:border-border focus:border-brand-primary focus:bg-surface-card"
                  />
                  <span dir="ltr" className={cn("rounded-md px-1.5 text-[12px] tabular-nums", full ? "bg-semantic-warning/15 text-semantic-warning" : "text-text-tertiary")} title={column.limit ? t.wipLimit : undefined}>
                    {column.limit ? `${n}/${column.limit}` : n}
                  </span>
                  <IconButton label={fmt(t.columnSettings, { name: column.name || t.untitled })} size="sm" onClick={() => setEditCol(column.id)}>
                    <Settings />
                  </IconButton>
                </header>
                <ul className="flex min-h-12 flex-col gap-2" aria-label={column.name || t.untitled}>
                  {column.cards.map((cd) => {
                    const hidden = !matches(cd);
                    const dragging = drag?.id === cd.id;
                    return (
                      <li key={cd.id} className={cn(hidden && "hidden")}>
                        {over?.before === cd.id && <DropLine />}
                        <div
                          data-card={cd.id}
                          tabIndex={0}
                          role="button"
                          aria-roledescription={t.cardRole}
                          aria-pressed={grab?.id === cd.id ? true : undefined}
                          onPointerDown={(e) => onPointerDown(e, cd, false)}
                          onClick={() => {
                            if (!suppressClick.current) setEditCard(cd.id);
                          }}
                          onKeyDown={(e) => onCardKey(e, cd)}
                          className={cn(
                            "group relative cursor-grab select-none rounded-xl border border-border bg-surface-card px-3 py-2.5 text-start shadow-xs outline-none transition-shadow hover:border-border-hover focus-visible:shadow-focus active:cursor-grabbing",
                            dragging && "opacity-30",
                            grab?.id === cd.id && "ring-2 ring-brand-primary",
                          )}
                        >
                          <CardBody card={cd} board={board} t={t} today={today} dateLabel={dateLabel} />
                          <span
                            onPointerDown={(e) => onPointerDown(e, cd, true)}
                            aria-hidden="true"
                            className="absolute end-1 top-1.5 hidden touch-none rounded p-1 text-text-tertiary touch:block"
                          >
                            <GripVertical size={16} />
                          </span>
                        </div>
                      </li>
                    );
                  })}
                  {over && over.before === null && <DropLine />}
                </ul>
                {adding === column.id ? (
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addCard(column.id);
                    }}
                  >
                    <textarea
                      autoFocus
                      rows={2}
                      value={draft}
                      dir="auto"
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          addCard(column.id);
                        } else if (e.key === "Escape") {
                          setAdding(null);
                          setDraft("");
                        }
                      }}
                      placeholder={t.cardPlaceholder}
                      aria-label={t.cardTitle}
                      className="field block w-full resize-none text-[14px]"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" type="submit" variant="primary" disabled={!draft.trim()}>
                        {t.addCard}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setAdding(null);
                          setDraft("");
                        }}
                      >
                        {t.cancel}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(column.id);
                      setDraft("");
                    }}
                    className="mt-2 flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13.5px] text-text-secondary outline-none hover:bg-surface-card hover:text-text-primary focus-visible:shadow-focus"
                  >
                    <Plus size={15} aria-hidden="true" />
                    {t.addCard}
                  </button>
                )}
              </section>
            );
          })}
          <button
            type="button"
            onClick={() => setBoard((b) => ({ ...b, columns: [...b.columns, { id: uid(), name: fmt(t.columnN, { n: b.columns.length + 1 }), cards: [] }] }))}
            className="flex h-12 w-[min(14rem,60vw)] shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border text-[13.5px] text-text-secondary outline-none hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus"
          >
            <Plus size={15} aria-hidden="true" />
            {t.addColumn}
          </button>
        </div>
      </div>

      {drag && draggedCard && (
        <div className="pointer-events-none fixed top-0 z-50 rotate-2 rounded-xl border border-brand-primary/40 bg-surface-card px-3 py-2.5 shadow-elevated" style={{ width: drag.w, transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)`, left: 0 }} aria-hidden="true">
          <CardBody card={draggedCard} board={board} t={t} today={today} dateLabel={dateLabel} />
        </div>
      )}

      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
      <KeyHints
        items={[
          ["Tab", t.kFocus],
          ["Enter", t.kEdit],
          ["Space", t.kGrab],
          ["← → ↑ ↓", t.kMove],
          ["Esc", t.kCancel],
          ["Del", t.kDelete],
          ["Ctrl Z", t.undo],
        ]}
      />
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={importText}
        exports={[
          { label: t.exportMd, run: () => download(md(), `${slugify(board.name, "kanban")}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: "CSV", run: () => download(boardToCsv(board, [t.csvColumn, t.cardTitle, t.labels, t.due, t.description]), `${slugify(board.name, "kanban")}.csv`, "text/csv;charset=utf-8") },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-kanban", ...doc }, null, 2), "kanban-boards.json", "application/json") },
        ]}
      />

      <Dialog
        open={!!card}
        onClose={() => setEditCard(null)}
        title={t.editCard}
        closeLabel={t.close}
        footer={
          card && (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-semantic-error"
                onClick={() => {
                  removeCard(card.id);
                  setEditCard(null);
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                {t.deleteCard}
              </Button>
              <Button size="sm" variant="primary" className="ms-auto" onClick={() => setEditCard(null)}>
                {t.done}
              </Button>
            </>
          )
        }
      >
        {card && (
          <>
            <Input label={t.cardTitle} value={card.title} onFocus={checkpoint} onChange={(e) => setCard(card.id, { title: e.target.value.slice(0, 300) }, false)} dir="auto" />
            <Textarea label={t.description} rows={4} value={card.desc ?? ""} onFocus={checkpoint} onChange={(e) => setCard(card.id, { desc: e.target.value.slice(0, 5000) || undefined }, false)} dir="auto" />
            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker label={t.due} value={card.due ?? ""} onChange={(v) => setCard(card.id, { due: v || undefined })} clearable />
              <Select
                label={t.csvColumn}
                value={cardCol?.id ?? ""}
                onChange={(v) => setBoard((b) => moveCard(b, card.id, v, b.columns.find((x) => x.id === v)?.cards.length ?? 0))}
                options={board.columns.map((x) => ({ value: x.id, label: x.name || t.untitled }))}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-text-primary">{t.labels}</span>
              {board.labels.length ? (
                <ChipGroup<string>
                  label={t.labels}
                  size="sm"
                  multi
                  value={card.labels ?? []}
                  onChange={(v) => setCard(card.id, { labels: v.length ? v : undefined })}
                  options={board.labels.map((l) => ({ value: l.id, label: <><span className="h-2 w-2 rounded-full" style={{ background: swatch(l.color).solid }} />{l.name || t.untitled}</> }))}
                />
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setLabelsOpen(true)}>
                  {t.manageLabels}
                </Button>
              )}
            </div>
          </>
        )}
      </Dialog>

      <Dialog open={!!col} onClose={() => setEditCol(null)} title={t.columnSettingsTitle} closeLabel={t.close}>
        {col && (
          <>
            <Input label={t.columnName} value={col.name} onFocus={checkpoint} onChange={(e) => setCol(col.id, { name: e.target.value.slice(0, 80) }, false)} dir="auto" />
            <NumberField label={t.wipLimit} value={col.limit ?? null} min={0} max={999} onChange={(v) => setCol(col.id, { limit: v && v > 0 ? Math.round(v) : undefined })} />
            <p className="-mt-2 text-[12.5px] text-text-tertiary">{t.wipHint}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5"
                disabled={colIdx <= 0}
                onClick={() =>
                  setBoard((b) => {
                    const cs = [...b.columns];
                    [cs[colIdx - 1], cs[colIdx]] = [cs[colIdx], cs[colIdx - 1]];
                    return { ...b, columns: cs };
                  })
                }
              >
                <ArrowLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
                {t.moveColumnBack}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5"
                disabled={colIdx >= board.columns.length - 1}
                onClick={() =>
                  setBoard((b) => {
                    const cs = [...b.columns];
                    [cs[colIdx + 1], cs[colIdx]] = [cs[colIdx], cs[colIdx + 1]];
                    return { ...b, columns: cs };
                  })
                }
              >
                {t.moveColumnForward}
                <ArrowRight size={15} className="rtl:rotate-180" aria-hidden="true" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ms-auto gap-1.5 text-semantic-error"
                onClick={() => {
                  setBoard((b) => ({ ...b, columns: b.columns.filter((x) => x.id !== col.id) }));
                  setEditCol(null);
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                {col.cards.length ? fmt(t.deleteColumnN, { n: col.cards.length }) : t.deleteColumn}
              </Button>
            </div>
          </>
        )}
      </Dialog>

      <Dialog open={labelsOpen} onClose={() => setLabelsOpen(false)} title={t.manageLabels} closeLabel={t.close}>
        {board.labels.map((l) => (
          <div key={l.id} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: swatch(l.color).solid }} aria-hidden="true" />
            <Input
              value={l.name}
              aria-label={t.labelName}
              onFocus={checkpoint}
              onChange={(e) => setBoard((b) => ({ ...b, labels: b.labels.map((x) => (x.id === l.id ? { ...x, name: e.target.value.slice(0, 40) } : x)) }), false)}
              dir="auto"
            />
            <Select
              size="sm"
              aria-label={t.labelColor}
              value={l.color}
              onChange={(v) => setBoard((b) => ({ ...b, labels: b.labels.map((x) => (x.id === l.id ? { ...x, color: v } : x)) }))}
              options={SWATCHES.map((s) => ({ value: s.id, label: colorNames[`c_${s.id}`] ?? s.id }))}
              containerClassName="w-32 shrink-0"
            />
            <IconButton
              label={c.remove}
              variant="danger"
              onClick={() => setBoard((b) => ({ ...b, labels: b.labels.filter((x) => x.id !== l.id), columns: b.columns.map((cc) => ({ ...cc, cards: cc.cards.map((x) => (x.labels?.includes(l.id) ? { ...x, labels: x.labels.filter((y) => y !== l.id) } : x)) })) }))}
            >
              <Trash2 />
            </IconButton>
          </div>
        ))}
        <Button
          size="sm"
          variant="secondary"
          className="gap-1.5"
          onClick={() => setBoard((b) => ({ ...b, labels: [...b.labels, { id: uid(), name: "", color: SWATCHES[b.labels.length % SWATCHES.length].id }] }))}
        >
          <Plus size={15} aria-hidden="true" />
          {t.addLabel}
        </Button>
      </Dialog>
    </div>
  );
}

function DropLine() {
  return <div className="my-0.5 h-1 rounded-full bg-brand-primary" aria-hidden="true" />;
}

function CardBody({ card, board, t, today, dateLabel }: { card: Card; board: Board; t: Record<string, string>; today: string; dateLabel: (s: string) => string }) {
  const labels = (card.labels ?? []).map((id) => board.labels.find((l) => l.id === id)).filter((l): l is Board["labels"][number] => !!l);
  const overdue = card.due && today && card.due < today;
  return (
    <>
      {labels.length > 0 && (
        <span className="mb-1.5 flex flex-wrap gap-1">
          {labels.map((l) => (
            <span key={l.id} className="rounded px-1.5 text-[11.5px] font-medium leading-5" style={{ background: swatch(l.color).bg, color: swatch(l.color).ink }}>
              {l.name || "   "}
            </span>
          ))}
        </span>
      )}
      <span dir="auto" className="block break-words pe-5 text-[14px] leading-5 text-text-primary">
        {card.title}
      </span>
      {(card.due || card.desc) && (
        <span className="mt-1.5 flex items-center gap-2 text-[12px] text-text-tertiary">
          {card.due && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-semantic-error")}>
              <Calendar size={12} aria-hidden="true" />
              {overdue ? fmt(t.overdueOn, { date: dateLabel(card.due) }) : dateLabel(card.due)}
            </span>
          )}
          {card.desc && <FileText size={12} aria-label={t.description} />}
        </span>
      )}
    </>
  );
}
