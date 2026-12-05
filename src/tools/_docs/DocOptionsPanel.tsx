"use client";
// Page and font settings shared by text-to-docx and markdown-to-docx.
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Field, MoreOptions, Segmented, type Common } from "../kit";
import { FONTS, type DocOptions, type PageSize } from "./md-docx";

export const DOC_OPTION_KEYS = ["font", "fontSize", "headingFont", "accent", "page", "orientation", "portrait", "landscape", "margins", "marginNarrow", "marginNormal", "marginWide", "lineSpacing", "paraSpacing", "docTitle", "justify", "codeFont"] as const;

export function DocOptionsPanel({ o, set, t, c, markdown }: { o: DocOptions; set: (p: Partial<DocOptions>) => void; t: Record<string, string>; c: Common; markdown: boolean }) {
  const fontOpts = FONTS.map((f) => ({ value: f, label: f }));
  return (
    <div className="panel space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-44">
          <Select label={t.font} value={o.font} onChange={(v) => set({ font: v, ...(markdown ? {} : { headingFont: v }) })} options={fontOpts} />
        </div>
        <div className="w-28">
          <NumberField label={t.fontSize} value={o.size} onChange={(v) => set({ size: v ?? 11 })} min={6} max={36} step={0.5} suffix="pt" />
        </div>
        <div className="w-36">
          <Select
            label={t.page}
            value={o.page}
            onChange={(v) => set({ page: v as PageSize })}
            options={[
              { value: "a4", label: "A4" },
              { value: "letter", label: "US Letter" },
              { value: "legal", label: "US Legal" },
              { value: "a5", label: "A5" },
            ]}
          />
        </div>
        <Segmented
          label={t.orientation}
          showLabel
          value={o.landscape ? "l" : "p"}
          onChange={(v) => set({ landscape: v === "l" })}
          options={[
            { value: "p", label: t.portrait },
            { value: "l", label: t.landscape },
          ]}
        />
        <div className="w-40">
          <Select
            label={t.margins}
            value={String(o.margin)}
            onChange={(v) => set({ margin: +v })}
            options={[
              { value: "0.5", label: t.marginNarrow },
              { value: "1", label: t.marginNormal },
              { value: "1.25", label: t.marginWide },
            ]}
          />
        </div>
      </div>
      <MoreOptions c={c}>
        {markdown && (
          <div className="w-44">
            <Select label={t.headingFont} value={o.headingFont} onChange={(v) => set({ headingFont: v })} options={fontOpts} />
          </div>
        )}
        {markdown && (
          <div className="w-44">
            <Select label={t.codeFont} value={o.codeFont} onChange={(v) => set({ codeFont: v })} options={["Consolas", "Courier New", "Menlo", "Cascadia Code", "Source Code Pro"].map((f) => ({ value: f, label: f }))} />
          </div>
        )}
        {markdown && (
          <Field label={t.accent} htmlFor="doc-accent">
            <input id="doc-accent" type="color" className="color-input" value={`#${o.accent}`} onChange={(e) => set({ accent: e.target.value.slice(1).toUpperCase() })} />
          </Field>
        )}
        <div className="w-32">
          <Select label={t.lineSpacing} value={String(o.lineSpacing)} onChange={(v) => set({ lineSpacing: +v })} options={["1", "1.15", "1.5", "2"].map((v) => ({ value: v, label: v }))} />
        </div>
        <div className="w-36">
          <NumberField label={t.paraSpacing} value={o.paragraphSpacing} onChange={(v) => set({ paragraphSpacing: v ?? 0 })} min={0} max={48} step={1} suffix="pt" />
        </div>
        <div className="w-56">
          <Input label={t.docTitle} value={o.title} onChange={(e) => set({ title: e.target.value })} dir="auto" />
        </div>
        <Check label={t.justify} v={!!o.justify} set={(v) => set({ justify: v })} />
      </MoreOptions>
    </div>
  );
}
