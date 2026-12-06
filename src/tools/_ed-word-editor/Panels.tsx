"use client";
// Side panels: the outline of headings (left) and the properties of the current paragraph, image, table,
// link and page (right).
import { useEffect, useState } from "react";
import { ExternalLink, Trash, Unlink } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { isLandscape, Marks, PAGE_SIZES, pageSizeName, type PageSettings } from "./dom";
import type { Engine } from "./engine";
import type { Align, ListType, PStyle } from "./model";
import { ColorGrid, Pop } from "./ui";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ColAdd, IndentLess, IndentMore, MergeCells, RowAdd } from "./icons";

type T = Record<string, string>;
export type UiState = {
  marks: Marks;
  style: PStyle;
  list: ListType | "";
  align: Align;
  lh: number;
  inTable: boolean;
  link: string | null;
  hasSel: boolean;
  canUndo: boolean;
  canRedo: boolean;
};
export const EMPTY_UI: UiState = { marks: {}, style: "p", list: "", align: "left", lh: 1.15, inTable: false, link: null, hasSel: false, canUndo: false, canRedo: false };
export type OutlineItem = { level: number; text: string; el: HTMLElement };
export type TableOp = Parameters<Engine["tableOp"]>[0];

export const styleOptions = (t: T): { value: PStyle; label: string }[] => [
  { value: "p", label: t.stNormal },
  { value: "title", label: t.stTitle },
  { value: "h1", label: t.stH1 },
  { value: "h2", label: t.stH2 },
  { value: "h3", label: t.stH3 },
  { value: "h4", label: t.stH4 },
  { value: "quote", label: t.stQuote },
  { value: "code", label: t.stCode },
];
export const LINE_HEIGHTS = [1, 1.15, 1.5, 2, 2.5, 3];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-border px-3 py-3 last:border-b-0">
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
const keep = (e: React.MouseEvent) => e.preventDefault();
function Mini({ label, onClick, children, active, danger }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean; danger?: boolean }) {
  return (
    <IconButton
      label={label}
      variant="secondary"
      size="sm"
      active={active}
      onMouseDown={keep}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 w-auto min-w-8 items-center justify-center gap-1 rounded-lg px-2 text-xs shadow-none touch:h-10 touch:w-auto",
        active && "border-brand-primary bg-brand-primary-light text-brand-primary hover:text-brand-primary",
        danger && "hover:text-semantic-error",
      )}
    >
      {children}
    </IconButton>
  );
}

export function Outline({ t, items, current, onPick }: { t: T; items: OutlineItem[]; current: number; onPick: (i: number) => void }) {
  return (
    <nav aria-label={t.outline} className="p-2">
      <h2 className="px-2 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{t.outline}</h2>
      {items.length === 0 ? (
        <p className="px-2 text-sm text-text-tertiary">{t.outlineEmpty}</p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((it, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => onPick(i)}
                className={cn("block w-full truncate rounded-lg py-1.5 pe-2 text-start text-sm hover:bg-surface-section", i === current ? "bg-surface-section font-medium text-text-primary" : "text-text-secondary", it.level === 0 && "font-semibold")}
                style={{ paddingInlineStart: 8 + Math.max(0, it.level - 1) * 14 }}
              >
                {it.text || t.untitledHeading}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

type PropsP = {
  t: T;
  eng: Engine | null;
  ui: UiState;
  page: PageSettings;
  setPage: (p: PageSettings) => void;
  img: HTMLImageElement | null;
  contentWidth: number;
  changed: () => void;
  run: (f: (e: Engine) => void) => void;
  onEditLink: () => void;
  stats: { pages: number; words: number; chars: number; paras: number };
};

const MARGIN_PRESETS: Record<string, [number, number, number, number]> = {
  normal: [25.4, 25.4, 25.4, 25.4],
  narrow: [12.7, 12.7, 12.7, 12.7],
  moderate: [25.4, 19.05, 25.4, 19.05],
  wide: [25.4, 50.8, 25.4, 50.8],
};

export function Properties({ t, eng, ui, page, setPage, img, contentWidth, changed, run, onEditLink, stats }: PropsP) {
  const [bgOpen, setBgOpen] = useState(false);
  const [imgW, setImgW] = useState<number | null>(null);
  const [alt, setAlt] = useState("");
  useEffect(() => {
    if (!img) return;
    setImgW(Math.round(img.width || img.naturalWidth));
    setAlt(img.alt || "");
  }, [img]);
  const sizeName = pageSizeName(page);
  const land = isLandscape(page);
  const setSize = (n: string) => {
    const s = PAGE_SIZES[n];
    if (!s) return;
    const [w, h] = land ? [s[1], s[0]] : s;
    setPage({ ...page, w, h });
  };
  const setOrient = (l: boolean) => {
    if (l === land) return;
    setPage({ ...page, w: page.h, h: page.w, mt: page.ml, mr: page.mt, mb: page.mr, ml: page.mb });
  };
  const preset = Object.entries(MARGIN_PRESETS).find(([, v]) => [page.mt, page.mr, page.mb, page.ml].every((x, i) => Math.abs(x - v[i]) < 0.05))?.[0] ?? "custom";
  const maxM = Math.floor(Math.min(page.w, page.h) / 2 - 10);
  const aligns: [Align, string, React.ReactNode][] = [
    ["left", t.alignLeft, <AlignLeft key="l" />],
    ["center", t.alignCenter, <AlignCenter key="c" />],
    ["right", t.alignRight, <AlignRight key="r" />],
    ["justify", t.alignJustify, <AlignJustify key="j" />],
  ];
  const tops: [TableOp, string][] = [
    ["rowAbove", t.rowAbove],
    ["rowBelow", t.rowBelow],
    ["colLeft", t.colLeft],
    ["colRight", t.colRight],
    ["delRow", t.delRow],
    ["delCol", t.delCol],
    ["merge", t.mergeCells],
    ["split", t.splitCell],
    ["header", t.headerRow],
  ];

  return (
    <div className="text-sm">
      {img && img.isConnected && (
        <Section title={t.image}>
          <NumberField
            label={t.imgWidth}
            value={imgW}
            min={16}
            max={Math.round(contentWidth)}
            step={10}
            suffix="px"
            onChange={(v) => {
              if (v == null) return;
              eng?.checkpoint();
              img.setAttribute("width", String(Math.round(v)));
              img.removeAttribute("height");
              setImgW(Math.round(v));
              changed();
            }}
          />
          <Input
            label={t.imgAlt}
            value={alt}
            onFocus={() => eng?.checkpoint()}
            onChange={(e) => {
              setAlt(e.target.value);
              img.alt = e.target.value;
              changed();
            }}
          />
          <div className="flex flex-wrap gap-1.5">
            <Mini
              label={t.imgOriginal}
              onClick={() => {
                eng?.checkpoint();
                const w = Math.min(img.naturalWidth || contentWidth, contentWidth);
                img.setAttribute("width", String(Math.round(w)));
                setImgW(Math.round(w));
                changed();
              }}
            >
              {t.imgOriginal}
            </Mini>
            <Mini
              label={t.imgFit}
              onClick={() => {
                eng?.checkpoint();
                img.setAttribute("width", String(Math.round(contentWidth)));
                setImgW(Math.round(contentWidth));
                changed();
              }}
            >
              {t.imgFit}
            </Mini>
            <Mini
              label={t.imgRemove}
              danger
              onClick={() => {
                eng?.checkpoint();
                img.remove();
                changed();
              }}
            >
              <Trash />
            </Mini>
          </div>
        </Section>
      )}

      {ui.link && (
        <Section title={t.link}>
          <p className="truncate text-text-secondary" dir="ltr" title={ui.link}>
            {ui.link}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Mini label={t.editLink} onClick={onEditLink}>
              {t.editLink}
            </Mini>
            <Mini label={t.openLink} onClick={() => /^(https?:|mailto:|tel:)/i.test(ui.link!) && window.open(ui.link!, "_blank", "noopener,noreferrer")}>
              <ExternalLink />
            </Mini>
            <Mini
              label={t.removeLink}
              onClick={() =>
                run((e) => {
                  e.selectLinkAt();
                  e.setMarks({ href: "" });
                })
              }
            >
              <Unlink />
            </Mini>
          </div>
        </Section>
      )}

      {ui.inTable && (
        <Section title={t.table}>
          <div className="grid grid-cols-2 gap-1.5">
            {tops.map(([op, label]) => (
              <Mini key={op} label={label} onClick={() => run((e) => e.tableOp(op))}>
                {op.startsWith("row") ? <RowAdd /> : op.startsWith("col") ? <ColAdd /> : op === "merge" ? <MergeCells /> : null}
                <span className="truncate">{label}</span>
              </Mini>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary">{t.cellBg}</span>
            <Pop label={t.cellBg} open={bgOpen} setOpen={setBgOpen} align="end" button={<span className="h-4 w-4 rounded-sm border border-border bg-surface-card" />}>
              <ColorGrid
                noneLabel={t.noColor}
                customLabel={t.customColor}
                onPick={(c) => {
                  setBgOpen(false);
                  run((e) => e.cellBackground(c));
                }}
              />
            </Pop>
          </div>
          <Mini label={t.delTable} danger onClick={() => run((e) => e.tableOp("delTable"))}>
            <Trash />
            {t.delTable}
          </Mini>
        </Section>
      )}

      <Section title={t.paragraph}>
        <Select size="sm" aria-label={t.style} label={t.style} options={styleOptions(t)} value={ui.style} onChange={(v) => run((e) => e.setStyle(v as PStyle))} />
        <div className="flex flex-wrap gap-1" role="group" aria-label={t.alignment}>
          {aligns.map(([a, label, icon]) => (
            <Mini key={a} label={label} active={ui.align === a} onClick={() => run((e) => e.setAlign(a))}>
              {icon}
            </Mini>
          ))}
          <span className="mx-0.5" />
          <Mini label={t.outdent} onClick={() => run((e) => e.indent(-1))}>
            <IndentLess />
          </Mini>
          <Mini label={t.indent} onClick={() => run((e) => e.indent(1))}>
            <IndentMore />
          </Mini>
        </div>
        <Select
          size="sm"
          label={t.lineSpacing}
          aria-label={t.lineSpacing}
          options={LINE_HEIGHTS.map((v) => ({ value: String(v), label: String(v) }))}
          value={String(LINE_HEIGHTS.find((v) => Math.abs(v - ui.lh) < 0.01) ?? 1.15)}
          onChange={(v) => run((e) => e.setLineHeight(Number(v)))}
        />
      </Section>

      <Section title={t.pageSetup}>
        <Select
          size="sm"
          label={t.pageSize}
          aria-label={t.pageSize}
          options={[...Object.keys(PAGE_SIZES).map((k) => ({ value: k, label: k })), ...(sizeName === "custom" ? [{ value: "custom", label: t.custom }] : [])]}
          value={sizeName}
          onChange={setSize}
        />
        <div className="flex gap-1.5" role="group" aria-label={t.orientation}>
          <Mini label={t.portrait} active={!land} onClick={() => setOrient(false)}>
            {t.portrait}
          </Mini>
          <Mini label={t.landscape} active={land} onClick={() => setOrient(true)}>
            {t.landscape}
          </Mini>
        </div>
        <Select
          size="sm"
          label={t.margins}
          aria-label={t.margins}
          options={[
            { value: "normal", label: t.mNormal },
            { value: "narrow", label: t.mNarrow },
            { value: "moderate", label: t.mModerate },
            { value: "wide", label: t.mWide },
            ...(preset === "custom" ? [{ value: "custom", label: t.custom }] : []),
          ]}
          value={preset}
          onChange={(v) => {
            const m = MARGIN_PRESETS[v];
            if (m) setPage({ ...page, mt: m[0], mr: m[1], mb: m[2], ml: m[3] });
          }}
        />
        <div className="grid grid-cols-1 gap-2">
          {(
            [
              ["mt", t.mTop],
              ["mb", t.mBottom],
              ["ml", t.mLeft],
              ["mr", t.mRight],
            ] as const
          ).map(([k, label]) => (
            <NumberField key={k} label={label} value={Math.round(page[k] * 10) / 10} min={0} max={maxM} step={1} suffix="mm" onChange={(v) => v != null && setPage({ ...page, [k]: v })} />
          ))}
        </div>
      </Section>

      <Section title={t.document}>
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-text-secondary">
          <dt>{t.pagesLabel}</dt>
          <dd className="text-end tabular-nums text-text-primary">{stats.pages}</dd>
          <dt>{t.wordsLabel}</dt>
          <dd className="text-end tabular-nums text-text-primary">{stats.words.toLocaleString()}</dd>
          <dt>{t.charsLabel}</dt>
          <dd className="text-end tabular-nums text-text-primary">{stats.chars.toLocaleString()}</dd>
          <dt>{t.parasLabel}</dt>
          <dd className="text-end tabular-nums text-text-primary">{stats.paras.toLocaleString()}</dd>
        </dl>
        <p className="text-xs text-text-tertiary">{fmt(t.readingTime, { n: Math.max(1, Math.round(stats.words / 230)) })}</p>
      </Section>
    </div>
  );
}
