"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Redo2, Trash2, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import {
  ChipGrid,
  ChipGroup,
  ColorField,
  EditorLayout,
  InspectorHint,
  InspectorSection,
  Panel,
  PaneHeader,
  Segmented,
  SwatchRow,
  ToolbarButton,
  ToolbarDivider,
  ValueSlider,
  fmt,
  useUndo,
  type ToolProps,
} from "./kit";
import { DataGrid } from "./_kit-diagram/DataGrid";
import { DiagramExport } from "./_kit-diagram/DiagramExport";
import { GLYPH_IDS, GLYPHS } from "./_kit-diagram/glyphs";
import { useDiagramTheme } from "./_kit-diagram/hooks";
import { PanZoom } from "./_kit-diagram/PanZoom";
import { useHashShare } from "./_kit-diagram/share";
import { tableToCsv } from "./_kit-diagram/table";
import { PALETTE_IDS, PALETTES, seriesColor, type FontId, type PaletteId, type Surface } from "./_kit-diagram/theme";
import { allDated, eventsToTable, renderTimeline, tableToEvents, TIMELINE_COLS, type EventKind, type TEvent, type TimelineDoc } from "./_kit-diagram/timeline";
import { TIMELINE_SAMPLES } from "./_kit-diagram/timeline-samples";

type Doc = TimelineDoc & { surface: Surface; palette: PaletteId; font: FontId };

const newId = () => Math.random().toString(36).slice(2, 9);
const BASE: Omit<Doc, "events" | "title" | "subtitle" | "orient" | "spacing" | "alternate"> = { cardWidth: 190, showText: true, surface: "auto", palette: "site", font: "sans" };

function fromSample(id: string, keep?: Partial<Doc>): Doc {
  const s = TIMELINE_SAMPLES.find((x) => x.id === id) ?? TIMELINE_SAMPLES[0];
  return { ...BASE, ...keep, ...s.doc, events: s.doc.events.map((e) => ({ ...e, id: newId() })) };
}

function validate(raw: unknown): Doc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Doc>;
  if (!Array.isArray(r.events)) return null;
  const kinds: EventKind[] = ["event", "range", "era"];
  const events = r.events.slice(0, 500).map((e) => {
    const x = (e ?? {}) as Partial<TEvent>;
    return {
      id: String(x.id ?? newId()),
      kind: kinds.includes(x.kind as EventKind) ? (x.kind as EventKind) : "event",
      start: String(x.start ?? ""),
      end: String(x.end ?? ""),
      title: String(x.title ?? ""),
      text: String(x.text ?? ""),
      color: /^#[0-9a-f]{6}$/i.test(String(x.color)) ? String(x.color) : "",
      icon: GLYPH_IDS.includes(x.icon as never) ? String(x.icon) : "",
    };
  });
  return {
    ...BASE,
    title: String(r.title ?? ""),
    subtitle: String(r.subtitle ?? ""),
    orient: r.orient === "v" ? "v" : "h",
    spacing: r.spacing === "even" ? "even" : "scaled",
    alternate: r.alternate !== false,
    cardWidth: Number(r.cardWidth) >= 120 && Number(r.cardWidth) <= 320 ? Number(r.cardWidth) : BASE.cardWidth,
    showText: r.showText !== false,
    surface: (["auto", "light", "dark", "transparent"] as Surface[]).includes(r.surface as Surface) ? (r.surface as Surface) : "auto",
    palette: PALETTE_IDS.includes(r.palette as PaletteId) ? (r.palette as PaletteId) : "site",
    font: (["sans", "serif", "mono", "rounded"] as FontId[]).includes(r.font as FontId) ? (r.font as FontId) : "sans",
    events,
  };
}

const strip = (cols: string[]) => `linear-gradient(90deg, ${cols.slice(0, 5).map((c, i) => `${c} ${i * 20}% ${(i + 1) * 20}%`).join(", ")})`;

function GlyphIcon({ id }: { id: string }) {
  const d = (GLYPHS as Record<string, string>)[id];
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {d ? <path d={d} /> : <circle cx="12" cy="12" r="4" fill="currentColor" />}
    </svg>
  );
}

export default function TimelineMaker({ t, c }: ToolProps) {
  const u = useUndo<Doc>(() => fromSample("space"));
  const doc = u.state;
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"list" | "table">("list");
  const share = useHashShare(doc, (d) => u.reset(d), validate);
  const theme = useDiagramTheme(doc.surface, doc.palette, doc.font);
  const listRef = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<Doc>, merge?: string) => u.set((d) => ({ ...d, ...patch }), merge ? { merge } : undefined);
  const setEvent = (id: string, patch: Partial<TEvent>, merge?: string) => u.set((d) => ({ ...d, events: d.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) }), merge ? { merge: merge + id } : undefined);
  const labels = useMemo(() => ({ bc: t.bc, months: t.months.split(",") }), [t.bc, t.months]);
  const out = useMemo(() => renderTimeline(doc, theme, labels, sel), [doc, theme, labels, sel]);
  const clean = useMemo(() => renderTimeline(doc, theme, labels, null), [doc, theme, labels]);
  const dated = allDated(doc.events);

  useEffect(() => {
    if (!sel) return;
    listRef.current?.querySelector(`[data-row="${sel}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [sel]);

  const add = (kind: EventKind = "event") => {
    const last = doc.events[doc.events.length - 1];
    const id = newId();
    const e: TEvent = { id, kind, start: "", end: "", title: kind === "era" ? t.newEra : t.newEvent, text: "", color: "", icon: "" };
    if (last && dated) {
      const y = parseInt(last.end || last.start, 10);
      if (Number.isFinite(y)) {
        e.start = String(y + 1);
        if (kind !== "event") e.end = String(y + 3);
      }
    }
    u.set((d) => ({ ...d, events: [...d.events, e] }));
    setSel(id);
    setMode("list");
  };
  const move = (i: number, by: number) =>
    u.set((d) => {
      const ev = [...d.events];
      const j = i + by;
      if (j < 0 || j >= ev.length) return d;
      [ev[i], ev[j]] = [ev[j], ev[i]];
      return { ...d, events: ev };
    });

  const tableData = eventsToTable(doc.events, TIMELINE_COLS.map((k) => t[`col_${k}`]));

  const canvas = (
    <PanZoom
      width={out.width}
      height={out.height}
      labels={{ zoomIn: t.zoomIn, zoomOut: t.zoomOut, fit: t.fit, region: t.canvas }}
      onTap={(el) => setSel(el.closest("[data-ev]")?.getAttribute("data-ev") ?? null)}
      tools={
        <>
          <ToolbarDivider />
          <ToolbarButton label={t.undo} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
            <Undo2 aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton label={t.redo} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
            <Redo2 aria-hidden="true" />
          </ToolbarButton>
        </>
      }
    >
      <div dangerouslySetInnerHTML={{ __html: out.svg }} />
    </PanZoom>
  );

  const inspector = (
    <>
      <InspectorSection label={t.layout}>
        <Segmented label={t.direction} showLabel value={doc.orient} onChange={(v: "h" | "v") => set({ orient: v })} options={[{ value: "h", label: t.horizontal }, { value: "v", label: t.vertical }]} />
        <Segmented label={t.spacing} showLabel value={doc.spacing} onChange={(v: "scaled" | "even") => set({ spacing: v })} options={[{ value: "scaled", label: t.byDate }, { value: "even", label: t.evenly }]} />
        {doc.spacing === "scaled" && !dated && <InspectorHint>{t.notDated}</InspectorHint>}
        <Switch label={t.alternate} checked={doc.alternate} onChange={(v) => set({ alternate: v })} />
        <Switch label={t.showText} checked={doc.showText} onChange={(v) => set({ showText: v })} />
        <ValueSlider label={t.cardWidth} value={doc.cardWidth} onChange={(v) => set({ cardWidth: v }, "cw")} onChangeEnd={u.commit} min={120} max={320} step={10} unit=" px" />
      </InspectorSection>
      <InspectorSection label={t.text}>
        <Input label={t.title} dir="auto" value={doc.title} onChange={(e) => set({ title: e.target.value }, "title")} />
        <Input label={t.subtitle} dir="auto" value={doc.subtitle} onChange={(e) => set({ subtitle: e.target.value }, "sub")} />
      </InspectorSection>
      <InspectorSection label={t.style}>
        <SwatchRow
          label={t.palette}
          value={doc.palette}
          onChange={(v: PaletteId) => set({ palette: v })}
          options={PALETTE_IDS.map((id) => ({ value: id, label: t[`pal_${id}`], color: id === "site" ? strip([theme.accent, ...PALETTES.classic.slice(1)]) : id === "mono" ? strip(["#222", "#555", "#888", "#aaa", "#ccc"]) : strip(PALETTES[id]) }))}
        />
        <Segmented label={t.background} showLabel value={doc.surface} onChange={(v: Surface) => set({ surface: v })} options={[{ value: "auto", label: t.auto }, { value: "light", label: t.light }, { value: "dark", label: t.dark }, { value: "transparent", label: t.transparent }]} />
        <Select size="sm" label={t.font} value={doc.font} onChange={(v) => set({ font: v as FontId })} options={(["sans", "serif", "mono", "rounded"] as FontId[]).map((f) => ({ value: f, label: t[`font_${f}`] }))} />
      </InspectorSection>
      <InspectorSection label={c.export ?? t.export}>
        <DiagramExport
          c={c}
          name={(doc.title || "timeline").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "timeline"}
          svg={() => clean.svg}
          size={[clean.width, clean.height]}
          jpgBackground={theme.bg ?? "#ffffff"}
          code={[{ id: "csv", label: "CSV", code: tableToCsv(eventsToTable(doc.events, [...TIMELINE_COLS])), filename: "timeline.csv" }]}
          share={{ label: t.copyLink, done: t.linkCopied, url: share.shareUrl }}
          print={{ label: t.print, title: doc.title || "Timeline", landscape: doc.orient === "h" }}
        />
        <InspectorHint>{t.shareHint}</InspectorHint>
      </InspectorSection>
    </>
  );

  return (
    <div className="space-y-4">
      <ChipGroup label={t.examples} showLabel="inline" size="sm" onPick={(id) => (u.set(fromSample(id, { surface: doc.surface, palette: doc.palette, font: doc.font, cardWidth: doc.cardWidth })), setSel(null))} options={TIMELINE_SAMPLES.map((s) => ({ value: s.id, label: t[`ex_${s.id}`] }))} />
      <EditorLayout canvas={canvas} inspector={inspector} inspectorLabel={t.settings} hint={t.hint} canvasClassName="[&>div]:p-0 [&>div]:sm:p-0" />
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PaneHeader label={fmt(t.eventsCount, { n: doc.events.length })} />
          <Segmented label={t.editAs} value={mode} onChange={(v: "list" | "table") => setMode(v)} options={[{ value: "list", label: t.asList }, { value: "table", label: t.asTable }]} size="sm" />
        </div>
        {mode === "table" ? (
          <>
            <DataGrid table={tableData} onChange={(tb, merge) => u.set((d) => ({ ...d, events: tableToEvents(tb, d.events, newId) }), merge ? { merge } : undefined)} t={t} minCols={3} allowTranspose={false} />
            <p className="text-xs text-text-tertiary">{t.tableHint}</p>
          </>
        ) : (
          <div ref={listRef} className="space-y-1.5">
            {doc.events.map((e, i) => {
              const open = sel === e.id;
              const color = e.color || seriesColor(theme.palette, i, theme.dark);
              return (
                <div key={e.id} data-row={e.id} className={`rounded-xl border ${open ? "border-border-hover bg-surface-section" : "border-border"}`}>
                  <button type="button" aria-expanded={open} onClick={() => setSel(open ? null : e.id)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-start focus-visible:shadow-focus focus-visible:outline-none">
                    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
                    <span dir="auto" className="w-24 shrink-0 truncate font-mono text-xs text-text-secondary">
                      {e.kind !== "event" && e.end ? `${e.start} - ${e.end}` : e.start || t.noDate}
                    </span>
                    <span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                      {e.title || t.untitled}
                    </span>
                    {e.kind !== "event" && <span className="shrink-0 text-xs text-text-tertiary">{t[`kind_${e.kind}`]}</span>}
                  </button>
                  {open && (
                    <div className="space-y-3 border-t border-border p-3">
                      <Segmented label={t.kind} value={e.kind} onChange={(v: EventKind) => setEvent(e.id, { kind: v })} options={(["event", "range", "era"] as EventKind[]).map((k) => ({ value: k, label: t[`kind_${k}`] }))} size="sm" />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input label={e.kind === "event" ? t.date : t.start} dir="auto" placeholder={t.datePh} value={e.start} onChange={(x) => setEvent(e.id, { start: x.target.value }, "s")} />
                        {e.kind !== "event" && <Input label={t.end} dir="auto" placeholder={t.datePh} value={e.end} onChange={(x) => setEvent(e.id, { end: x.target.value }, "e")} />}
                      </div>
                      <Input label={t.title} dir="auto" value={e.title} onChange={(x) => setEvent(e.id, { title: x.target.value }, "t")} />
                      {e.kind !== "era" && <Textarea label={t.description} dir="auto" rows={2} value={e.text} onChange={(x) => setEvent(e.id, { text: x.target.value }, "x")} />}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <ColorField size="compact" label={t.color} value={color} onChange={(v) => setEvent(e.id, { color: v }, "c")} />
                          {e.color && (
                            <Button variant="ghost" size="sm" onClick={() => setEvent(e.id, { color: "" })}>
                              {t.autoColor}
                            </Button>
                          )}
                        </div>
                        {e.kind !== "era" && (
                          <ChipGrid
                            label={t.icon}
                            showLabel
                            size="compact"
                            columns={6}
                            value={e.icon || "none"}
                            onChange={(v) => setEvent(e.id, { icon: v === "none" ? "" : v })}
                            options={["none", ...GLYPH_IDS].map((g) => ({ value: g, label: <GlyphIcon id={g} />, title: t[`icon_${g}`] }))}
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <IconButton label={c.moveUp} variant="secondary" disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp size={15} aria-hidden="true" />
                        </IconButton>
                        <IconButton label={c.moveDown} variant="secondary" disabled={i === doc.events.length - 1} onClick={() => move(i, 1)}>
                          <ArrowDown size={15} aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          label={t.duplicate}
                          variant="secondary"
                          onClick={() => {
                            const id = newId();
                            u.set((d) => ({ ...d, events: [...d.events.slice(0, i + 1), { ...e, id }, ...d.events.slice(i + 1)] }));
                            setSel(id);
                          }}
                        >
                          <Copy size={15} aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          label={c.remove}
                          variant="danger"
                          onClick={() => {
                            u.set((d) => ({ ...d, events: d.events.filter((x) => x.id !== e.id) }));
                            setSel(null);
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button variant="primary" size="sm" className="gap-1.5" onClick={() => add("event")}>
                <Plus size={15} aria-hidden="true" />
                {t.addEvent}
              </Button>
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => add("range")}>
                <Plus size={15} aria-hidden="true" />
                {t.addRange}
              </Button>
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => add("era")}>
                <Plus size={15} aria-hidden="true" />
                {t.addEra}
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
