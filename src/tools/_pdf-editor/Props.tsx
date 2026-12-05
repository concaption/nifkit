"use client";
// Right-hand properties panel: edits the selected object(s), or the defaults of the active tool.
import { AlignCenterIcon, AlignEndIcon, AlignStartIcon } from "./align";
import { ArrowDownToLine, ArrowUpFromLine, Bold, Duplicate, Italic, Strikethrough, Trash2, TriangleAlert, Underline } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, fmt } from "../kit";
import { norm, type EdObj, type FontKey, type PageRef } from "./model";
import type { Tool } from "./Page";
import { ColorField, Section, ToggleRow } from "./ui";

export type Defaults = { stroke: string; fill: string | null; sw: number; font: FontKey; size: number; color: string; mark: Record<"highlight" | "underline" | "strike", string>; pen: string; penW: number };

type P = {
  t: Record<string, string>;
  sel: EdObj[];
  pages: PageRef[];
  tool: Tool;
  defaults: Defaults;
  setDefaults: (d: Partial<Defaults>) => void;
  patch: (p: Partial<EdObj>, record?: boolean) => void;
  begin: () => void;
  commit: () => void;
  remove: () => void;
  duplicate: () => void;
  order: (front: boolean) => void;
  edit: () => void;
};

const FONTS: FontKey[] = ["Helvetica", "Times", "Courier"];

export function Props({ t, sel, pages, tool, defaults, setDefaults, patch, begin, commit, remove, duplicate, order, edit }: P) {
  if (sel.length > 1)
    return (
      <Section
        title={fmt(t.nSelected, { n: sel.length })}
        actions={
          <>
            <IconButton size="sm" label={t.duplicate} onClick={duplicate}>
              <Duplicate aria-hidden="true" />
            </IconButton>
            <IconButton size="sm" variant="danger" label={t.delete} onClick={remove}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          </>
        }
      >
        <p className="text-sm text-text-secondary">{t.multiHint}</p>
      </Section>
    );
  const o = sel[0];
  if (!o) return <ToolDefaults t={t} tool={tool} d={defaults} set={setDefaults} />;

  // Slider drags and number spins are one undo step each.
  const live = (p: Partial<EdObj>) => patch(p, false);
  const kindName = o.role ? t[`kind_${o.role}`] : o.cover ? t.kind_edit : t[`kind_${o.kind}`];
  const b = norm(o);
  const header = (
    <>
      <IconButton size="sm" label={t.toFront} onClick={() => order(true)}>
        <ArrowUpFromLine aria-hidden="true" />
      </IconButton>
      <IconButton size="sm" label={t.toBack} onClick={() => order(false)}>
        <ArrowDownToLine aria-hidden="true" />
      </IconButton>
      <IconButton size="sm" label={t.duplicate} onClick={duplicate}>
        <Duplicate aria-hidden="true" />
      </IconButton>
      <IconButton size="sm" variant="danger" label={o.cover ? t.restoreOriginal : t.delete} onClick={remove}>
        <Trash2 aria-hidden="true" />
      </IconButton>
    </>
  );
  const opacity = (
    <Slider label={t.opacity} showValue min={5} max={100} step={5} value={Math.round((o.opacity ?? (o.kind === "mark" && o.role === "highlight" ? 0.45 : 1)) * 100)} onChange={(v) => (begin(), live({ opacity: v / 100 }))} onChangeEnd={commit} formatValue={(v) => `${v}%`} />
  );
  return (
    <>
      <Section title={kindName ?? o.kind} actions={header}>
        {o.kind === "text" && (
          <>
            <div>
              <div className="flex items-center justify-between">
                <label className="label" htmlFor="pdfed-text">
                  {t.text}
                </label>
                <button type="button" className="mb-1.5 text-xs font-medium text-brand-primary hover:underline" onClick={edit}>
                  {t.editOnPage}
                </button>
              </div>
              <Textarea id="pdfed-text" rows={3} dir="auto" value={o.text ?? ""} onFocus={begin} onBlur={commit} onChange={(e) => live({ text: e.target.value })} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <Select label={t.font} value={o.font ?? "Helvetica"} onChange={(v) => patch({ font: v as FontKey })} options={FONTS.map((f) => ({ value: f, label: t[`font_${f}`] }))} />
              <NumberField label={t.sizePt} value={o.size ?? 12} min={3} max={300} step={0.5} onChange={(v) => v && patch({ size: v })} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <ToggleRow
                label={t.style}
                items={[
                  { key: "b", label: t.bold, icon: <Bold />, on: !!o.bold, onClick: () => patch({ bold: !o.bold }) },
                  { key: "i", label: t.italic, icon: <Italic />, on: !!o.italic, onClick: () => patch({ italic: !o.italic }) },
                  { key: "u", label: t.underline, icon: <Underline />, on: !!o.underline, onClick: () => patch({ underline: !o.underline }) },
                  { key: "s", label: t.strike, icon: <Strikethrough />, on: !!o.strike, onClick: () => patch({ strike: !o.strike }) },
                ]}
              />
              <ToggleRow
                label={t.align}
                items={[
                  { key: "start", label: t.alignStart, icon: <AlignStartIcon />, on: (o.align ?? "start") === "start", onClick: () => patch({ align: "start" }) },
                  { key: "center", label: t.alignCenter, icon: <AlignCenterIcon />, on: o.align === "center", onClick: () => patch({ align: "center" }) },
                  { key: "end", label: t.alignEnd, icon: <AlignEndIcon />, on: o.align === "end", onClick: () => patch({ align: "end" }) },
                ]}
              />
            </div>
            <ColorField label={t.textColor} value={o.color ?? "#000000"} onChange={(v) => v && patch({ color: v })} />
            <Slider label={t.lineSpacing} showValue min={0.8} max={3} step={0.05} value={o.lh ?? 1.2} onChange={(v) => (begin(), live({ lh: v }))} onChangeEnd={commit} formatValue={(v) => v.toFixed(2)} />
            <Slider label={t.letterSpacing} showValue min={-2} max={10} step={0.1} value={o.ls ?? 0} onChange={(v) => (begin(), live({ ls: v }))} onChangeEnd={commit} formatValue={(v) => v.toFixed(1)} />
            <Check label={t.backgroundBox} v={!!o.bg} set={(v) => patch({ bg: v ? (o.cover ? "#ffffff" : "#ffffff") : null })} />
            {o.bg && <ColorField label={t.backgroundColor} value={o.bg} onChange={(v) => v && patch({ bg: v })} />}
            {opacity}
            {o.cover && (
              <div className="flex gap-2 rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-xs leading-relaxed text-text-secondary">
                <TriangleAlert size={16} className="mt-0.5 flex-shrink-0 text-semantic-warning" aria-hidden="true" />
                <p>
                  <strong className="text-text-primary">{t.visualTitle}</strong> {fmt(t.visualBody, { orig: o.orig ?? "" })}
                </p>
              </div>
            )}
          </>
        )}
        {(o.kind === "rect" || o.kind === "ellipse") && o.role !== "redact" && o.role !== "whiteout" && (
          <>
            <ColorField label={t.fill} value={o.fill} none noneLabel={t.none} onChange={(v) => patch({ fill: v })} />
            <Check label={t.noFill} v={!o.fill} set={(v) => patch({ fill: v ? null : "#fde68a" })} />
            <ColorField label={t.border} value={o.stroke} none noneLabel={t.none} onChange={(v) => patch({ stroke: v })} />
            <Slider label={t.borderWidth} showValue min={0} max={20} step={0.5} value={o.stroke ? (o.sw ?? 1) : 0} onChange={(v) => (begin(), live(v ? { sw: v, stroke: o.stroke ?? "#000000" } : { stroke: null }))} onChangeEnd={commit} formatValue={(v) => `${v} pt`} />
            <Check label={t.dashed} v={!!o.dash} set={(v) => patch({ dash: v })} />
            {opacity}
          </>
        )}
        {o.role === "whiteout" && (
          <>
            <ColorField label={t.fill} value={o.fill ?? "#ffffff"} onChange={(v) => v && patch({ fill: v })} />
            <p className="text-xs leading-relaxed text-text-tertiary">{t.whiteoutNote}</p>
          </>
        )}
        {o.role === "redact" && <p className="text-xs leading-relaxed text-text-tertiary">{t.redactNote}</p>}
        {(o.kind === "line" || o.kind === "arrow" || o.kind === "ink") && (
          <>
            <ColorField label={t.color} value={o.stroke ?? "#000000"} onChange={(v) => v && patch({ stroke: v })} />
            <Slider label={t.width} showValue min={0.5} max={30} step={0.5} value={o.sw ?? 2} onChange={(v) => (begin(), live({ sw: v }))} onChangeEnd={commit} formatValue={(v) => `${v} pt`} />
            {o.kind !== "ink" && <Check label={t.dashed} v={!!o.dash} set={(v) => patch({ dash: v })} />}
            {o.kind !== "ink" && <Segmented label={t.lineEnd} size="sm" showLabel value={o.kind} onChange={(v) => patch({ kind: v })} options={[{ value: "line", label: t.kind_line }, { value: "arrow", label: t.kind_arrow }]} />}
            {opacity}
          </>
        )}
        {o.kind === "mark" && (
          <>
            <ColorField label={t.color} value={o.color ?? "#facc15"} onChange={(v) => v && patch({ color: v })} />
            <Segmented label={t.markType} size="sm" showLabel value={o.role as "highlight"} onChange={(v) => patch({ role: v })} options={(["highlight", "underline", "strike"] as const).map((r) => ({ value: r as "highlight", label: t[`kind_${r}`] }))} />
            {opacity}
          </>
        )}
        {o.kind === "image" && opacity}
        {o.kind === "note" && (
          <>
            <Field2 label={t.comment}>
              <Textarea rows={5} dir="auto" autoFocus={!o.text} value={o.text ?? ""} onFocus={begin} onBlur={commit} onChange={(e) => live({ text: e.target.value })} placeholder={t.commentPh} />
            </Field2>
            <ColorField label={t.color} value={o.color ?? "#facc15"} onChange={(v) => v && patch({ color: v })} />
            <p className="text-xs text-text-tertiary">{t.noteNote}</p>
          </>
        )}
        {o.kind === "link" && (
          <>
            <Segmented label={t.linkTo} size="sm" showLabel value={o.dest ? "page" : "url"} onChange={(v) => patch(v === "page" ? { dest: pages[0]?.id, url: undefined } : { dest: undefined, url: o.url ?? "https://" })} options={[{ value: "url", label: t.linkUrl }, { value: "page", label: t.linkPage }]} />
            {o.dest ? (
              <Select label={t.linkPage} value={o.dest} onChange={(v) => patch({ dest: v })} options={pages.map((p, i) => ({ value: p.id, label: fmt(t.pageN, { n: i + 1 }) }))} />
            ) : (
              <Input label={t.linkUrl} dir="ltr" type="url" value={o.url ?? ""} placeholder="https://example.com" autoFocus={!o.url} onFocus={begin} onBlur={commit} onChange={(e) => live({ url: e.target.value })} />
            )}
            <p className="text-xs text-text-tertiary">{t.linkNote}</p>
          </>
        )}
      </Section>
      {o.kind !== "note" && (
        <Section title={t.geometry}>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["x", "X", b.x],
                ["y", "Y", b.y],
                ["w", t.w, b.w],
                ["h", t.h, b.h],
              ] as const
            ).map(([k, label, v]) => (
              <NumberField key={k} label={label} value={Math.round(v * 10) / 10} step={1} disabled={o.kind === "ink" || (o.kind === "text" && (k === "w" || k === "h"))} onChange={(n) => n !== null && patch({ ...b, [k]: n })} suffix="pt" />
            ))}
            {(o.kind === "text" || o.kind === "image" || o.kind === "rect" || o.kind === "ellipse") && <NumberField label={t.rotation} value={Math.round(o.rot ?? 0)} min={-360} max={360} step={1} onChange={(n) => patch({ rot: (((n ?? 0) % 360) + 360) % 360 })} suffix="°" />}
          </div>
        </Section>
      )}
    </>
  );
}

function Field2({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

function ToolDefaults({ t, tool, d, set }: { t: Record<string, string>; tool: Tool; d: Defaults; set: (d: Partial<Defaults>) => void }) {
  const hint = t[`hint_${tool}`];
  return (
    <Section title={t[`tool_${tool}`] ?? t.properties}>
      {hint && <p className="text-sm leading-relaxed text-text-secondary">{hint}</p>}
      {tool === "text" && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <Select label={t.font} value={d.font} onChange={(v) => set({ font: v as FontKey })} options={FONTS.map((f) => ({ value: f, label: t[`font_${f}`] }))} />
            <NumberField label={t.sizePt} value={d.size} min={3} max={300} step={0.5} onChange={(v) => v && set({ size: v })} />
          </div>
          <ColorField label={t.textColor} value={d.color} onChange={(v) => v && set({ color: v })} />
        </>
      )}
      {(tool === "rect" || tool === "ellipse" || tool === "line" || tool === "arrow") && (
        <>
          <ColorField label={tool === "line" || tool === "arrow" ? t.color : t.border} value={d.stroke} onChange={(v) => v && set({ stroke: v })} />
          <Slider label={t.width} showValue min={0.5} max={20} step={0.5} value={d.sw} onChange={(v) => set({ sw: v })} formatValue={(v) => `${v} pt`} />
          {(tool === "rect" || tool === "ellipse") && (
            <>
              <Check label={t.noFill} v={!d.fill} set={(v) => set({ fill: v ? null : "#fde68a" })} />
              {d.fill && <ColorField label={t.fill} value={d.fill} onChange={(v) => set({ fill: v })} />}
            </>
          )}
        </>
      )}
      {(tool === "pen" || tool === "highlighter") && (
        <>
          <ColorField label={t.color} value={tool === "pen" ? d.pen : d.mark.highlight} onChange={(v) => v && (tool === "pen" ? set({ pen: v }) : set({ mark: { ...d.mark, highlight: v } }))} />
          {tool === "pen" && <Slider label={t.width} showValue min={0.5} max={20} step={0.5} value={d.penW} onChange={(v) => set({ penW: v })} formatValue={(v) => `${v} pt`} />}
        </>
      )}
      {(tool === "highlight" || tool === "underline" || tool === "strike") && <ColorField label={t.color} value={d.mark[tool]} onChange={(v) => v && set({ mark: { ...d.mark, [tool]: v } })} />}
    </Section>
  );
}
