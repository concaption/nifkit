"use client";
// Editors and the export row shared by the daily and weekly planners.
import { useState } from "react";
import { FileText, Image as ImageIcon, Plus, Print, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, download, type Common } from "../kit";
import { pngToPdf, printHtml, svgToPng } from "./store";
import { printPage, type PlanSettings, type Todo } from "./planner";

type T = Record<string, string>;

export const lineInput =
  "h-9 w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2 text-[14px] text-text-primary outline-none placeholder:text-text-muted hover:border-border focus:border-brand-primary focus:bg-surface-card";

export function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-surface-card p-3 shadow-xs sm:p-4", className)}>
      <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-text-tertiary">{title}</h3>
      {children}
    </section>
  );
}

export function PrioritiesEditor({ t, value, onChange, onFocus }: { t: T; value: string[]; onChange: (v: string[]) => void; onFocus: () => void }) {
  return (
    <Section title={t.priorities}>
      <ol className="space-y-1">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-text-primary text-[12px] font-bold" dir="ltr">
              {i + 1}
            </span>
            <input
              value={value[i] ?? ""}
              onFocus={onFocus}
              onChange={(e) => onChange([0, 1, 2].map((j) => (j === i ? e.target.value.slice(0, 200) : value[j] ?? "")))}
              placeholder={t[`priorityPh${i + 1}`]}
              aria-label={`${t.priorities} ${i + 1}`}
              dir="auto"
              className={lineInput}
            />
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function TodosEditor({ t, c, value, onChange, onFocus }: { t: T; c: Common; value: Todo[]; onChange: (v: Todo[], history?: boolean) => void; onFocus: () => void }) {
  const [draft, setDraft] = useState("");
  return (
    <Section title={t.todos}>
      <ul className="space-y-0.5">
        {value.map((td, i) => (
          <li key={i} className="flex items-center gap-2">
            <Checkbox checked={td.done} onChange={(v) => onChange(value.map((x, j) => (j === i ? { ...x, done: v } : x)))} aria-label={td.text || t.todos} />
            <input
              value={td.text}
              onFocus={onFocus}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, text: e.target.value.slice(0, 200) } : x)), false)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !td.text) {
                  e.preventDefault();
                  onChange(value.filter((_, j) => j !== i));
                }
              }}
              aria-label={t.todos}
              dir="auto"
              className={cn(lineInput, td.done && "text-text-tertiary line-through")}
            />
            <IconButton label={c.remove} size="sm" variant="danger" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <X />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="mt-1 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim() || value.length >= 40) return;
          onChange([...value, { text: draft.trim().slice(0, 200), done: false }]);
          setDraft("");
        }}
      >
        <Plus size={16} className="ms-0.5 shrink-0 text-text-tertiary" aria-hidden="true" />
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.addTodo} aria-label={t.addTodo} dir="auto" className={lineInput} />
      </form>
    </Section>
  );
}

export function NotesEditor({ t, value, onChange, onFocus }: { t: T; value: string; onChange: (v: string) => void; onFocus: () => void }) {
  return (
    <Section title={t.notes}>
      <textarea
        value={value}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value.slice(0, 5000))}
        rows={5}
        dir="auto"
        aria-label={t.notes}
        placeholder={t.notesPh}
        className="block w-full resize-y rounded-lg border border-transparent bg-[repeating-linear-gradient(transparent,transparent_23px,var(--color-border)_23px,var(--color-border)_24px)] bg-transparent px-2 text-[14px] leading-6 text-text-primary outline-none hover:border-border focus:border-brand-primary"
      />
    </Section>
  );
}

const hours = Array.from({ length: 24 }, (_, h) => h);

export function PlanSettingsEditor({ t, value, onChange, weekly }: { t: T; value: PlanSettings; onChange: (v: PlanSettings) => void; weekly?: boolean }) {
  const label = (h: number) => (value.h12 ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}` : `${String(h).padStart(2, "0")}:00`);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Select label={t.dayStarts} size="sm" value={String(value.start)} onChange={(v) => onChange({ ...value, start: Math.min(Number(v), value.end) })} options={hours.map((h) => ({ value: String(h), label: label(h) }))} containerClassName="w-32" />
      <Select label={t.dayEnds} size="sm" value={String(value.end)} onChange={(v) => onChange({ ...value, end: Math.max(Number(v), value.start) })} options={hours.map((h) => ({ value: String(h), label: label(h) }))} containerClassName="w-32" />
      {weekly ? (
        <Select
          label={t.weekStarts}
          size="sm"
          value={String(value.weekStart)}
          onChange={(v) => onChange({ ...value, weekStart: v === "0" ? 0 : 1 })}
          options={[
            { value: "1", label: t.monday },
            { value: "0", label: t.sunday },
          ]}
          containerClassName="w-36"
        />
      ) : (
        <Check label={t.halfHours} v={value.half} set={(b) => onChange({ ...value, half: b })} />
      )}
      <Check label={t.clock12} v={value.h12} set={(b) => onChange({ ...value, h12: b })} />
    </div>
  );
}

/** Print / PDF / PNG buttons for one SVG page. */
export function PageExports({ t, page, name, landscape }: { t: T; page: () => { svg: string; w: number; h: number }; name: string; landscape: boolean }) {
  const [busy, setBusy] = useState<"" | "pdf" | "png">("");
  const run = async (kind: "pdf" | "png") => {
    setBusy(kind);
    try {
      const p = page();
      const png = await svgToPng(p.svg, p.w, p.h, kind === "pdf" ? 2.5 : 2);
      if (kind === "png") download(png, `${name}.png`, "image/png");
      else download(await pngToPdf(png, p.w, p.h), `${name}.pdf`, "application/pdf");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" className="gap-1.5" onClick={() => printHtml(printPage(page().svg, landscape, name))}>
        <Print size={16} aria-hidden="true" />
        {t.print}
      </Button>
      <Button variant="secondary" className="gap-1.5" isLoading={busy === "pdf"} onClick={() => run("pdf")}>
        <FileText size={16} aria-hidden="true" />
        PDF
      </Button>
      <Button variant="secondary" className="gap-1.5" isLoading={busy === "png"} onClick={() => run("png")}>
        <ImageIcon size={16} aria-hidden="true" />
        PNG
      </Button>
    </div>
  );
}

export function PagePreview({ svg, alt }: { svg: string; alt: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-section p-3 sm:p-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={alt} className="mx-auto block h-auto w-full max-w-3xl bg-white shadow-card" />
    </div>
  );
}
