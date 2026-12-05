"use client";
// Side panels and popovers: Format panel, column filter, find & replace, sheet tabs.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bold, Italic, Merge, Plus, SortAsc, SortDesc, Split, Strikethrough, Underline, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, fmt } from "../kit";
import { formatValue } from "./numfmt";
import type { HAlign, Scalar, Style, VAlign } from "./types";
import { AlignCenterG, AlignLeftG, AlignRightG, BordersG, DecLessG, DecMoreG, MenuList, Swatches, VBottomG, VMiddleG, VTopG, type MenuItem } from "./ui";

type T = Record<string, string>;

export const NF_PRESETS: { id: string; nf: string }[] = [
  { id: "general", nf: "General" },
  { id: "number", nf: "#,##0.00" },
  { id: "integer", nf: "#,##0" },
  { id: "currency", nf: "$#,##0.00" },
  { id: "accounting", nf: "$#,##0.00;($#,##0.00)" },
  { id: "percent", nf: "0.00%" },
  { id: "date", nf: "yyyy-mm-dd" },
  { id: "usDate", nf: "m/d/yyyy" },
  { id: "longDate", nf: "mmmm d, yyyy" },
  { id: "time", nf: "h:mm:ss" },
  { id: "dateTime", nf: "yyyy-mm-dd hh:mm" },
  { id: "scientific", nf: "0.00E+00" },
  { id: "text", nf: "@" },
];

export function nfOptions(t: T, current?: string) {
  const opts = NF_PRESETS.map((p) => ({ value: p.nf, label: t["nf_" + p.id] ?? p.id }));
  if (current && current !== "General" && !NF_PRESETS.some((p) => p.nf === current)) opts.push({ value: current, label: fmt(t.nfCustomNamed, { f: current }) });
  return opts;
}

export type BorderKind = "none" | "all" | "outer" | "top" | "bottom" | "left" | "right";

export function borderItems(t: T, apply: (k: BorderKind) => void): MenuItem[] {
  return (["all", "outer", "top", "bottom", "left", "right", "none"] as BorderKind[]).map((k) => ({ label: t["border_" + k], onClick: () => apply(k) }));
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-b border-border px-3 py-3 last:border-b-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({ on, label, onClick, children }: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <IconButton label={label} size="sm" variant="secondary" active={on} onClick={onClick} className={cn(on && "border-brand-primary text-brand-primary")}>
      {children}
    </IconButton>
  );
}

export function FormatPanel(props: {
  t: T;
  address: string;
  kind: string;
  formula: string | null;
  value: Scalar;
  style: Style;
  apply: (p: Partial<Style>) => void;
  borders: (k: BorderKind) => void;
  decimals: (d: number) => void;
  colWidth: number;
  rowHeight: number;
  setColWidth: (n: number) => void;
  setRowHeight: (n: number) => void;
  merged: boolean;
  canMerge: boolean;
  merge: () => void;
  unmerge: () => void;
  onClose: () => void;
}) {
  const { t, style: st, apply } = props;
  const [custom, setCustom] = useState(st.nf ?? "General");
  useEffect(() => setCustom(st.nf ?? "General"), [st.nf]);
  const [bmenu, setBmenu] = useState<{ x: number; y: number } | null>(null);
  const preview = typeof props.value === "number" ? formatValue(props.value, custom || "General").text : null;
  const ha: HAlign | undefined = st.ha;
  const va: VAlign = st.va ?? "bottom";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{t.formatPanel}</p>
          <p className="truncate font-mono text-sm font-semibold text-text-primary" dir="ltr">
            {props.address}
          </p>
        </div>
        <IconButton label={t.closePanel} size="sm" onClick={props.onClose}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section title={t.cell}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            <dt className="text-text-tertiary">{t.type}</dt>
            <dd className="text-text-primary">{props.kind}</dd>
            {props.formula && (
              <>
                <dt className="text-text-tertiary">{t.formula}</dt>
                <dd className="break-all font-mono text-[12px] text-text-primary" dir="ltr">
                  ={props.formula}
                </dd>
              </>
            )}
          </dl>
        </Section>
        <Section title={t.text}>
          <div className="flex flex-wrap gap-1.5">
            <Toggle on={st.b} label={t.bold} onClick={() => apply({ b: !st.b })}>
              <Bold aria-hidden="true" />
            </Toggle>
            <Toggle on={st.i} label={t.italic} onClick={() => apply({ i: !st.i })}>
              <Italic aria-hidden="true" />
            </Toggle>
            <Toggle on={st.u} label={t.underline} onClick={() => apply({ u: !st.u })}>
              <Underline aria-hidden="true" />
            </Toggle>
            <Toggle on={st.s} label={t.strikethrough} onClick={() => apply({ s: !st.s })}>
              <Strikethrough aria-hidden="true" />
            </Toggle>
          </div>
          <p className="pt-1 text-xs text-text-secondary">{t.textColor}</p>
          <Swatches label={t.textColor} value={st.color} onPick={(v) => apply({ color: v })} onClear={() => apply({ color: undefined })} clearLabel={t.automatic} customLabel={t.custom} />
          <p className="pt-1 text-xs text-text-secondary">{t.fillColor}</p>
          <Swatches label={t.fillColor} value={st.fill} onPick={(v) => apply({ fill: v })} onClear={() => apply({ fill: undefined })} clearLabel={t.noFill} customLabel={t.custom} />
        </Section>
        <Section title={t.alignment}>
          <div className="flex flex-wrap gap-1.5">
            <Toggle on={ha === "left"} label={t.alignLeft} onClick={() => apply({ ha: ha === "left" ? undefined : "left" })}>
              <AlignLeftG />
            </Toggle>
            <Toggle on={ha === "center"} label={t.alignCenter} onClick={() => apply({ ha: ha === "center" ? undefined : "center" })}>
              <AlignCenterG />
            </Toggle>
            <Toggle on={ha === "right"} label={t.alignRight} onClick={() => apply({ ha: ha === "right" ? undefined : "right" })}>
              <AlignRightG />
            </Toggle>
            <span className="mx-1 w-px self-stretch bg-border" />
            <Toggle on={va === "top"} label={t.alignTop} onClick={() => apply({ va: "top" })}>
              <VTopG />
            </Toggle>
            <Toggle on={va === "middle"} label={t.alignMiddle} onClick={() => apply({ va: "middle" })}>
              <VMiddleG />
            </Toggle>
            <Toggle on={va === "bottom"} label={t.alignBottom} onClick={() => apply({ va: undefined })}>
              <VBottomG />
            </Toggle>
          </div>
          <Check label={t.wrapText} v={!!st.wrap} set={(b) => apply({ wrap: b || undefined })} />
          <div className="flex flex-wrap gap-2">
            {props.merged ? (
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={props.unmerge}>
                <Split size={15} aria-hidden="true" />
                {t.unmerge}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" className="gap-1.5" disabled={!props.canMerge} onClick={props.merge}>
                <Merge size={15} aria-hidden="true" />
                {t.merge}
              </Button>
            )}
          </div>
        </Section>
        <Section title={t.numberFormat}>
          <Select size="sm" aria-label={t.numberFormat} value={st.nf ?? "General"} options={nfOptions(t, st.nf)} onChange={(v) => apply({ nf: v === "General" ? undefined : v })} />
          <div className="flex items-center gap-1.5">
            <IconButton label={t.decreaseDecimals} size="sm" variant="secondary" onClick={() => props.decimals(-1)}>
              <DecLessG />
            </IconButton>
            <IconButton label={t.increaseDecimals} size="sm" variant="secondary" onClick={() => props.decimals(1)}>
              <DecMoreG />
            </IconButton>
          </div>
          <form
            className="flex items-end gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              apply({ nf: custom && custom !== "General" ? custom : undefined });
            }}
          >
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor="sse-nf">
                {t.customFormat}
              </label>
              <input id="sse-nf" className="field h-8 px-2 py-1 font-mono text-[12px]" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} spellCheck={false} />
            </div>
            <Button size="sm" variant="secondary" type="submit">
              {t.apply}
            </Button>
          </form>
          {preview !== null && (
            <p className="text-xs text-text-secondary">
              {t.preview}:{" "}
              <span className="font-mono text-text-primary" dir="ltr">
                {preview}
              </span>
            </p>
          )}
        </Section>
        <Section title={t.borders}>
          <Button
            size="sm"
            variant="secondary"
            className="gap-1.5"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setBmenu({ x: r.left, y: r.bottom + 4 });
            }}
          >
            <BordersG size={15} />
            {t.borders}
          </Button>
          {bmenu && <MenuList label={t.borders} items={borderItems(t, props.borders)} x={bmenu.x} y={bmenu.y} onClose={() => setBmenu(null)} />}
        </Section>
        <Section title={t.size}>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label={t.columnWidth} value={props.colWidth} min={16} max={1000} step={4} suffix="px" onChange={(n) => n !== null && props.setColWidth(n)} />
            <NumberField label={t.rowHeight} value={props.rowHeight} min={10} max={600} step={2} suffix="px" onChange={(n) => n !== null && props.setRowHeight(n)} />
          </div>
        </Section>
      </div>
    </div>
  );
}

/** Column filter popover: value checklist with search, sort shortcuts. */
export function FilterPopover(props: {
  t: T;
  x: number;
  y: number;
  values: { text: string; n: number }[];
  selected: string[] | undefined;
  onApply: (allowed: string[] | null) => void;
  onSort: (asc: boolean) => void;
  onClose: () => void;
}) {
  const { t } = props;
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(() => new Set(props.selected ?? props.values.map((v) => v.text)));
  const [pos, setPos] = useState({ x: props.x, y: props.y });
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setPos({ x: Math.max(8, Math.min(props.x - r.width, window.innerWidth - r.width - 8)), y: Math.max(8, Math.min(props.y, window.innerHeight - r.height - 8)) });
  }, [props.x, props.y]);
  useEffect(() => {
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && props.onClose();
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [props]);
  const shown = useMemo(() => {
    const l = q.toLowerCase();
    return props.values.filter((v) => !l || v.text.toLowerCase().includes(l)).slice(0, 1000);
  }, [props.values, q]);
  const all = shown.every((v) => sel.has(v.text));
  return (
    <div
      ref={box}
      role="dialog"
      aria-label={t.filter}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          props.onClose();
        }
      }}
      className="animate-dropdown-in fixed z-[70] flex max-h-[70vh] w-72 flex-col rounded-xl border border-border bg-surface-card shadow-elevated"
      style={{ left: pos.x, top: pos.y }}
    >
      <div className="flex gap-1.5 border-b border-border p-2">
        <Button size="sm" variant="ghost" className="flex-1 gap-1.5" onClick={() => props.onSort(true)}>
          <SortAsc size={15} aria-hidden="true" />
          {t.sortAsc}
        </Button>
        <Button size="sm" variant="ghost" className="flex-1 gap-1.5" onClick={() => props.onSort(false)}>
          <SortDesc size={15} aria-hidden="true" />
          {t.sortDesc}
        </Button>
      </div>
      <div className="space-y-2 p-2">
        <SearchInput size="sm" value={q} onChange={setQ} debounceMs={0} placeholder={t.searchValues} ariaLabel={t.searchValues} autoFocus />
        <label className="flex cursor-pointer items-center gap-2 px-1 text-[13px] font-medium text-text-primary">
          <Checkbox
            wrapper="span"
            checked={all}
            indeterminate={!all && shown.some((v) => sel.has(v.text))}
            onChange={(b) =>
              setSel((s) => {
                const n = new Set(s);
                for (const v of shown) b ? n.add(v.text) : n.delete(v.text);
                return n;
              })
            }
          />
          {t.selectAll}
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {shown.map((v) => (
          <label key={v.text} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-[13px] text-text-primary hover:bg-surface-section">
            <Checkbox
              wrapper="span"
              checked={sel.has(v.text)}
              onChange={(b) =>
                setSel((s) => {
                  const n = new Set(s);
                  b ? n.add(v.text) : n.delete(v.text);
                  return n;
                })
              }
            />
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {v.text === "" ? <em className="text-text-tertiary">{t.blanks}</em> : v.text}
            </span>
            <span className="text-[11px] text-text-tertiary">{v.n}</span>
          </label>
        ))}
        {props.values.length > 1000 && <p className="px-1 pt-1 text-xs text-text-tertiary">{t.filterLimit}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-2">
        <Button size="sm" variant="ghost" onClick={() => props.onApply(null)}>
          {t.clearFilter}
        </Button>
        <Button size="sm" variant="primary" onClick={() => props.onApply(sel.size === props.values.length ? null : [...sel])}>
          {t.apply}
        </Button>
      </div>
    </div>
  );
}

export type FindOpts = { find: string; replace: string; matchCase: boolean; whole: boolean; formulas: boolean; allSheets: boolean };

export function FindReplace(props: { t: T; opts: FindOpts; setOpts: (o: FindOpts) => void; onNext: (back: boolean) => void; onReplace: () => void; onReplaceAll: () => void; message: string; showReplace: boolean }) {
  const { t, opts, setOpts } = props;
  const set = (p: Partial<FindOpts>) => setOpts({ ...opts, ...p });
  return (
    <div className="space-y-3">
      <Input
        label={t.findWhat}
        value={opts.find}
        onChange={(e) => set({ find: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            props.onNext(e.shiftKey);
          }
        }}
        dir="auto"
      />
      {props.showReplace && <Input label={t.replaceWith} value={opts.replace} onChange={(e) => set({ replace: e.target.value })} dir="auto" />}
      <div className="flex flex-wrap gap-x-4">
        <Check label={t.matchCase} v={opts.matchCase} set={(b) => set({ matchCase: b })} />
        <Check label={t.wholeCell} v={opts.whole} set={(b) => set({ whole: b })} />
        <Check label={t.inFormulas} v={opts.formulas} set={(b) => set({ formulas: b })} />
        <Check label={t.allSheets} v={opts.allSheets} set={(b) => set({ allSheets: b })} />
      </div>
      <p className="min-h-5 text-[13px] text-text-secondary" aria-live="polite">
        {props.message}
      </p>
    </div>
  );
}

/** Sheet tabs: switch, add, rename (double-click), drag to reorder, right-click menu. */
export function SheetTabs(props: {
  t: T;
  sheets: { id: number; name: string }[];
  active: number;
  onSelect: (id: number) => void;
  onAdd: () => void;
  onRename: (id: number, name: string) => boolean;
  onMove: (id: number, to: number) => void;
  menu: (id: number, x: number, y: number) => void;
}) {
  const { t } = props;
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState(false);
  const dragId = useRef<number | null>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" }), [props.active]);
  return (
    <div className="flex min-w-0 items-center gap-1 border-t border-border bg-surface-section px-1.5 py-1" role="tablist" aria-label={t.sheets}>
      <IconButton label={t.addSheet} size="sm" onClick={props.onAdd}>
        <Plus aria-hidden="true" />
      </IconButton>
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:thin]">
        {props.sheets.map((s, i) =>
          editing === s.id ? (
            <input
              key={s.id}
              autoFocus
              aria-label={t.renameSheet}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setBad(false);
              }}
              onBlur={() => {
                if (!props.onRename(s.id, draft)) setBad(true);
                setEditing(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (props.onRename(s.id, draft)) setEditing(null);
                  else setBad(true);
                }
                if (e.key === "Escape") setEditing(null);
              }}
              className={cn("field h-7 w-32 shrink-0 px-2 py-0 text-[13px]", bad && "border-semantic-error")}
              dir="auto"
            />
          ) : (
            <button
              key={s.id}
              ref={s.id === props.active ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={s.id === props.active}
              draggable
              onDragStart={(e) => {
                dragId.current = s.id;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/x-sheet", String(s.id));
              }}
              onDragOver={(e) => {
                if (dragId.current !== null) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              onDrop={(e) => {
                if (dragId.current === null) return;
                e.preventDefault();
                e.stopPropagation();
                props.onMove(dragId.current, i);
                dragId.current = null;
              }}
              onClick={() => props.onSelect(s.id)}
              onDoubleClick={() => {
                setDraft(s.name);
                setEditing(s.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                props.menu(s.id, e.clientX, e.clientY);
              }}
              onKeyDown={(e) => {
                if (e.key === "F2") {
                  setDraft(s.name);
                  setEditing(s.id);
                }
              }}
              className={cn(
                "h-7 max-w-44 shrink-0 truncate rounded-lg px-3 text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
                s.id === props.active ? "bg-surface-card font-semibold text-brand-primary shadow-xs" : "text-text-secondary hover:bg-surface-card hover:text-text-primary",
              )}
              dir="auto"
            >
              {s.name}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
