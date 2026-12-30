"use client";
import { useMemo, useState } from "react";
import { AreaChart, BarChart3, Circle, Donut, LineChart, Monitor, PieChart, Plus, Radar, Redo2, Smartphone, Sparkline, Trash2, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import {
  CanvasToolbar,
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
import { DEFAULT_SPEC, pointCols, renderChart, type Annotation, type ChartSpec, type ChartType } from "./_kit-diagram/chart";
import { CHART_SAMPLES, sampleFor, sampleTable } from "./_kit-diagram/chart-samples";
import { DataGrid } from "./_kit-diagram/DataGrid";
import { DiagramExport } from "./_kit-diagram/DiagramExport";
import { DEFAULT_FORMAT, type NumStyle, type Separators } from "./_kit-diagram/format";
import { useDiagramTheme } from "./_kit-diagram/hooks";
import { useHashShare } from "./_kit-diagram/share";
import { normalize, tableToCsv, type Table } from "./_kit-diagram/table";
import { PALETTE_IDS, PALETTES, type FontId, type PaletteId, type Surface } from "./_kit-diagram/theme";

type Doc = { spec: ChartSpec; table: Table };

const TYPE_ICON: Record<ChartType, typeof BarChart3> = { bar: BarChart3, line: LineChart, area: AreaChart, pie: PieChart, donut: Donut, scatter: Sparkline, bubble: Circle, histogram: BarChart3, radar: Radar };
const SIZES: [string, number, number][] = [
  ["16:9", 960, 540],
  ["4:3", 800, 600],
  ["1:1", 800, 800],
  ["3:1", 1200, 400],
  ["4:5", 864, 1080],
];

function initialDoc(): Doc {
  const s = CHART_SAMPLES[0];
  return { spec: { ...DEFAULT_SPEC, ...s.spec, type: s.type, width: 960, height: 540 }, table: sampleTable(s.id) };
}

/** Accept a shared doc only when it has the right shape; fill missing spec keys with defaults. */
function validate(raw: unknown): Doc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { spec?: Partial<ChartSpec>; table?: Table };
  if (!r.table || !Array.isArray(r.table.cols) || !Array.isArray(r.table.rows)) return null;
  const spec = { ...DEFAULT_SPEC, ...(r.spec ?? {}) } as ChartSpec;
  spec.fmt = { ...DEFAULT_FORMAT, ...(spec.fmt ?? {}) };
  if (!Array.isArray(spec.annotations)) spec.annotations = [];
  if (!Array.isArray(spec.hidden)) spec.hidden = [];
  if (!spec.colors || typeof spec.colors !== "object") spec.colors = {};
  return { spec, table: normalize({ cols: r.table.cols.map(String), rows: r.table.rows.map((row) => (Array.isArray(row) ? row.map(String) : [])) }) };
}

const paletteStrip = (cols: string[]) => `linear-gradient(90deg, ${cols.slice(0, 5).map((c, i) => `${c} ${i * 20}% ${(i + 1) * 20}%`).join(", ")})`;

export default function ChartMaker({ t, c }: ToolProps) {
  const u = useUndo<Doc>(initialDoc);
  const { spec, table } = u.state;
  const [phone, setPhone] = useState(false);
  const share = useHashShare(u.state, (d) => u.reset(d), validate);
  const theme = useDiagramTheme(spec.surface, spec.palette, spec.font);

  const set = (patch: Partial<ChartSpec>, merge?: string) => u.set((d) => ({ ...d, spec: { ...d.spec, ...patch } }), merge ? { merge } : undefined);
  const setTable = (tb: Table, merge?: string) => u.set((d) => ({ ...d, table: tb }), merge ? { merge } : undefined);

  const exported = useMemo(() => renderChart(spec, table, theme), [spec, table, theme]);
  const preview = useMemo(() => (phone ? renderChart({ ...spec, width: 380, height: Math.max(300, Math.round((380 * spec.height) / spec.width)) }, table, theme) : exported), [phone, spec, table, theme, exported]);
  const pc = useMemo(() => pointCols(spec, table), [spec, table]);
  const numCols = pc.nums.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
  const colOpts = numCols.map((i) => ({ value: String(i), label: table.cols[i] || `#${i + 1}` }));
  const colColors = table.cols.map((_, i) => exported.series.find((s) => s.col === i)?.color ?? null);

  const loadSample = (id: string) => {
    const s = CHART_SAMPLES.find((x) => x.id === id)!;
    u.set({ spec: { ...DEFAULT_SPEC, ...s.spec, type: s.type, width: spec.width, height: spec.height, palette: spec.palette, surface: spec.surface, font: spec.font }, table: sampleTable(s.id) });
  };
  const loadSampleFor = (type: ChartType) => loadSample(sampleFor(type).id);

  const typeOpts = (["bar", "line", "area", "pie", "donut", "scatter", "bubble", "histogram", "radar"] as ChartType[]).map((k) => {
    const Icon = TYPE_ICON[k];
    return { value: k, label: t[`type_${k}`], icon: <Icon size={16} aria-hidden="true" /> };
  });

  const problemText = exported.problem ? t[`problem_${exported.problem}`] : null;
  const pie = spec.type === "pie" || spec.type === "donut";
  const cartesian = spec.type === "bar" || spec.type === "line" || spec.type === "area";
  const point = spec.type === "scatter" || spec.type === "bubble";

  const setAnn = (i: number, a: Annotation) => set({ annotations: spec.annotations.map((x, j) => (j === i ? a : x)) }, `ann${i}`);

  const canvas = (
    <div className="flex h-full w-full items-center justify-center">
      {problemText ? (
        <div className="max-w-sm space-y-3 text-center" role="status">
          <p className="text-sm text-text-secondary">{problemText}</p>
          <Button variant="secondary" size="sm" onClick={() => loadSampleFor(spec.type)}>
            {t.loadExample}
          </Button>
        </div>
      ) : (
        <div
          className={phone ? "h-full max-w-[380px] overflow-hidden rounded-[22px] border-4 border-text-primary/15 shadow-card [&>svg]:h-full [&>svg]:w-full" : "h-full w-full [&>svg]:h-full [&>svg]:w-full"}
          style={phone ? { aspectRatio: `380 / ${Math.max(300, Math.round((380 * spec.height) / spec.width))}` } : undefined}
          dir="ltr"
          aria-live="polite"
          dangerouslySetInnerHTML={{ __html: preview.svg }}
        />
      )}
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.toolbar}>
      <ToolbarButton label={t.undo} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo2 aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.redo} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo2 aria-hidden="true" />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.previewDesktop} active={!phone} onClick={() => setPhone(false)}>
        <Monitor aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.previewPhone} active={phone} onClick={() => setPhone(true)}>
        <Smartphone aria-hidden="true" />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const inspector = (
    <>
      <InspectorSection label={t.chartType}>
        <ChipGrid label={t.chartType} value={spec.type} onChange={(v) => set({ type: v })} columns={3} options={typeOpts} />
        {spec.type === "bar" && (
          <>
            <Segmented label={t.barMode} value={spec.barMode} onChange={(v) => set({ barMode: v })} options={[{ value: "grouped", label: t.grouped }, { value: "stacked", label: t.stacked }, { value: "percent", label: "100%" }]} />
            <Switch label={t.horizontal} checked={spec.horizontal} onChange={(v) => set({ horizontal: v })} />
          </>
        )}
        {(spec.type === "line" || spec.type === "area") && <Switch label={t.smooth} checked={spec.smooth} onChange={(v) => set({ smooth: v })} />}
        {spec.type === "line" && <Switch label={t.points} checked={spec.points} onChange={(v) => set({ points: v })} />}
        {spec.type === "area" && <Switch label={t.stackAreas} checked={spec.stackArea} onChange={(v) => set({ stackArea: v })} />}
        {point && colOpts.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Select size="sm" label={t.xColumn} value={String(pc.x)} onChange={(v) => set({ xCol: Number(v) })} options={colOpts} />
            {spec.type === "bubble" ? <Select size="sm" label={t.yColumn} value={String(pc.y)} onChange={(v) => set({ yCol: Number(v) })} options={colOpts} /> : null}
            {spec.type === "bubble" && <Select size="sm" label={t.sizeColumn} value={String(pc.size)} onChange={(v) => set({ sizeCol: Number(v) })} options={colOpts} />}
          </div>
        )}
        {spec.type === "histogram" && colOpts.length > 0 && (
          <>
            <Select size="sm" label={t.valueColumn} value={String(spec.yCol >= 0 && pc.nums[spec.yCol] ? spec.yCol : numCols[0])} onChange={(v) => set({ yCol: Number(v) })} options={colOpts} />
            <ValueSlider label={t.bins} value={spec.bins} onChange={(v) => set({ bins: v }, "bins")} onChangeEnd={u.commit} min={0} max={40} format={(v) => (v ? String(v) : t.auto)} />
          </>
        )}
        {pie && colOpts.length > 1 && (
          <Select
            size="sm"
            label={t.valueColumn}
            value={String(exported.series.find((s) => !spec.hidden.includes(s.name))?.col ?? numCols[0])}
            onChange={(v) => set({ hidden: exported.series.filter((s) => String(s.col) !== v).map((s) => s.name) })}
            options={colOpts.filter((o) => o.value !== "0")}
          />
        )}
      </InspectorSection>

      <InspectorSection label={t.labels}>
        <Input label={t.title} dir="auto" value={spec.title} onChange={(e) => set({ title: e.target.value }, "title")} />
        <Input label={t.subtitle} dir="auto" value={spec.subtitle} onChange={(e) => set({ subtitle: e.target.value }, "subtitle")} />
        {!pie && (
          <div className="grid grid-cols-2 gap-2">
            <Input label={t.xTitle} dir="auto" value={spec.xTitle} onChange={(e) => set({ xTitle: e.target.value }, "xt")} />
            <Input label={t.yTitle} dir="auto" value={spec.yTitle} onChange={(e) => set({ yTitle: e.target.value }, "yt")} />
          </div>
        )}
        <Input label={t.source} dir="auto" placeholder={t.sourcePh} value={spec.source} onChange={(e) => set({ source: e.target.value }, "src")} />
      </InspectorSection>

      {exported.series.length > 0 && !pie && (
        <InspectorSection label={t.series}>
          {exported.series.map((s) => {
            const off = spec.hidden.includes(s.name);
            return (
              <div key={s.col} className="flex items-end gap-2">
                <ColorField size="compact" label={s.name} value={s.color} onChange={(v) => set({ colors: { ...spec.colors, [s.name]: v } }, `col${s.col}`)} className="min-w-0 flex-1" />
                <Switch title={fmt(t.showSeries, { name: s.name })} aria-label={fmt(t.showSeries, { name: s.name })} checked={!off} onChange={(v) => set({ hidden: v ? spec.hidden.filter((h) => h !== s.name) : [...spec.hidden, s.name] })} className="mb-1.5" />
              </div>
            );
          })}
          {Object.keys(spec.colors).length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => set({ colors: {} })}>
              {t.resetColors}
            </Button>
          )}
        </InspectorSection>
      )}

      <InspectorSection label={t.style}>
        <SwatchRow
          label={t.palette}
          value={spec.palette}
          onChange={(v: PaletteId) => set({ palette: v, colors: {} })}
          options={PALETTE_IDS.map((id) => ({
            value: id,
            label: t[`pal_${id}`],
            color: id === "site" ? paletteStrip([theme.accent, ...PALETTES.classic.slice(1)]) : id === "mono" ? paletteStrip(["#222", "#555", "#888", "#aaa", "#ccc"]) : paletteStrip(PALETTES[id]),
          }))}
        />
        <Segmented label={t.background} showLabel value={spec.surface} onChange={(v: Surface) => set({ surface: v })} options={[{ value: "auto", label: t.auto }, { value: "light", label: t.light }, { value: "dark", label: t.dark }, { value: "transparent", label: t.transparent }]} />
        <div className="grid grid-cols-2 gap-2">
          <Select size="sm" label={t.legend} value={spec.legend} onChange={(v) => set({ legend: v as ChartSpec["legend"] })} options={[{ value: "top", label: t.top }, { value: "bottom", label: t.bottom }, { value: "right", label: t.side }, { value: "none", label: t.none }]} />
          <Select size="sm" label={t.font} value={spec.font} onChange={(v) => set({ font: v as FontId })} options={(["sans", "serif", "mono", "rounded"] as FontId[]).map((f) => ({ value: f, label: t[`font_${f}`] }))} />
        </div>
        <Switch label={t.valueLabels} checked={spec.values} onChange={(v) => set({ values: v })} />
        {!pie && <Switch label={t.gridlines} checked={spec.grid} onChange={(v) => set({ grid: v })} />}
        {(spec.type === "bar" || spec.type === "histogram") && <ValueSlider label={t.corners} value={spec.radius} onChange={(v) => set({ radius: v }, "radius")} onChangeEnd={u.commit} min={0} max={12} unit=" px" />}
      </InspectorSection>

      <InspectorSection label={t.numbers} defaultOpen={false}>
        <div className="grid grid-cols-2 gap-2">
          <Select
            size="sm"
            label={t.numFormat}
            value={spec.fmt.style}
            onChange={(v) => set({ fmt: { ...spec.fmt, style: v as NumStyle } })}
            options={(["auto", "plain", "compact", "percent"] as NumStyle[]).map((s) => ({ value: s, label: t[`nf_${s}`] }))}
          />
          <Select
            size="sm"
            label={t.decimals}
            value={spec.fmt.decimals == null ? "a" : String(spec.fmt.decimals)}
            onChange={(v) => set({ fmt: { ...spec.fmt, decimals: v === "a" ? null : Number(v) } })}
            options={[{ value: "a", label: t.auto }, ...[0, 1, 2, 3].map((d) => ({ value: String(d), label: String(d) }))]}
          />
          <Input label={t.prefix} dir="ltr" maxLength={6} placeholder="$" value={spec.fmt.prefix} onChange={(e) => set({ fmt: { ...spec.fmt, prefix: e.target.value } }, "pre")} />
          <Input label={t.suffix} dir="ltr" maxLength={8} placeholder=" kg" value={spec.fmt.suffix} onChange={(e) => set({ fmt: { ...spec.fmt, suffix: e.target.value } }, "suf")} />
        </div>
        <Select
          size="sm"
          label={t.separators}
          value={spec.fmt.sep}
          onChange={(v) => set({ fmt: { ...spec.fmt, sep: v as Separators } })}
          options={[
            { value: "en", label: "1,234.5" },
            { value: "de", label: "1.234,5" },
            { value: "fr", label: "1 234,5" },
            { value: "none", label: "1234.5" },
          ]}
        />
        {(cartesian || point || spec.type === "radar") && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t.axisMin} allowEmpty placeholder={t.auto} value={spec.yMin} onChange={(v) => set({ yMin: v }, "ymin")} />
              <NumberField label={t.axisMax} allowEmpty placeholder={t.auto} value={spec.yMax} onChange={(v) => set({ yMax: v }, "ymax")} />
            </div>
            {spec.type !== "bar" && spec.type !== "area" && <Switch label={t.startZero} checked={spec.zero} onChange={(v) => set({ zero: v })} />}
          </>
        )}
        {(cartesian || pie || spec.type === "radar") && (
          <Select
            size="sm"
            label={t.sort}
            value={spec.sort}
            onChange={(v) => set({ sort: v as ChartSpec["sort"] })}
            options={[
              { value: "none", label: t.sortNone },
              { value: "desc", label: t.sortDesc },
              { value: "asc", label: t.sortAsc },
            ]}
          />
        )}
      </InspectorSection>

      {spec.type !== "radar" && (
        <InspectorSection label={t.annotations} defaultOpen={false}>
          {spec.annotations.map((a, i) => (
            <div key={i} className="flex items-end gap-1.5">
              {a.kind === "line" ? (
                <>
                  <NumberField label={t.annValue} value={a.value} onChange={(v) => setAnn(i, { ...a, value: v ?? 0 })} className="w-24 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <Input label={t.annLine} dir="auto" value={a.label} onChange={(e) => setAnn(i, { ...a, label: e.target.value })} />
                  </div>
                </>
              ) : (
                <>
                  <Select size="sm" label={t.annAt} value={a.at} onChange={(v) => setAnn(i, { ...a, at: v })} options={table.rows.filter((r) => r[0]).map((r) => ({ value: r[0], label: r[0] }))} containerClassName="w-28 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <Input label={t.annNote} dir="auto" value={a.label} onChange={(e) => setAnn(i, { ...a, label: e.target.value })} />
                  </div>
                </>
              )}
              <IconButton label={c.remove} variant="secondary" size="lg" onClick={() => set({ annotations: spec.annotations.filter((_, j) => j !== i) })}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            {!pie && (
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => set({ annotations: [...spec.annotations, { kind: "line", value: 0, label: t.annLineDefault }] })}>
                <Plus size={15} aria-hidden="true" />
                {t.addLine}
              </Button>
            )}
            {(cartesian || pie) && table.rows.some((r) => r[0]) && (
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => set({ annotations: [...spec.annotations, { kind: "note", at: table.rows.find((r) => r[0])![0], label: t.annNoteDefault }] })}>
                <Plus size={15} aria-hidden="true" />
                {pie ? t.addHighlight : t.addNote}
              </Button>
            )}
          </div>
          <InspectorHint>{pie ? t.annHintPie : t.annHint}</InspectorHint>
        </InspectorSection>
      )}

      <InspectorSection label={c.export ?? t.export}>
        <ChipGrid
          label={t.size}
          value={SIZES.find((s) => s[1] === spec.width && s[2] === spec.height)?.[0] ?? null}
          onChange={(id) => {
            const s = SIZES.find((x) => x[0] === id)!;
            set({ width: s[1], height: s[2] });
          }}
          columns={5}
          size="compact"
          options={SIZES.map((s) => ({ value: s[0], label: s[0], dir: "ltr" as const }))}
        />
        <DiagramExport
          c={c}
          name={(spec.title || "chart").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "chart"}
          svg={() => exported.svg}
          size={[spec.width, spec.height]}
          onSizeChange={([w, h]) => set({ width: Math.max(200, w), height: Math.max(150, h) }, "size")}
          jpgBackground={theme.bg ?? "#ffffff"}
          code={[{ id: "csv", label: "CSV", code: tableToCsv(table), filename: "chart-data.csv" }]}
          share={{ label: t.copyLink, done: t.linkCopied, url: share.shareUrl }}
        />
        <InspectorHint>{t.shareHint}</InspectorHint>
      </InspectorSection>
    </>
  );

  const loc = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";
  return (
    <div className="space-y-4">
      <ChipGroup label={t.examples} showLabel="inline" size="sm" onPick={loadSample} options={CHART_SAMPLES.map((s) => ({ value: s.id, label: t[`ex_${s.id}`] }))} />
      <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={t.settings} hint={t.hint} />
      <Panel className="space-y-3">
        <PaneHeader label={t.data} />
        <DataGrid table={table} onChange={setTable} t={t} colColors={colColors} />
        <p className="text-xs text-text-tertiary">
          {t.dataHint}{" "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/csv-chart/`}>
            {t.linkCsvChart}
          </a>
        </p>
      </Panel>
    </div>
  );
}
