"use client";
// Option controls reused across the dev-format tools.
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, fmt, type Common } from "../kit";

export type Indent = "2" | "4" | "8" | "tab";

/** Indentation picker: 2, 4 or 8 spaces, or tabs. */
export function IndentSelect({ t, value, onChange, sizes = ["2", "4", "8", "tab"] }: { t: Record<string, string>; value: Indent; onChange: (v: Indent) => void; sizes?: Indent[] }) {
  return (
    <Select
      label={t.indent}
      containerClassName="w-36"
      value={value}
      onChange={(v) => onChange(v as Indent)}
      options={sizes.map((s) => ({ value: s, label: s === "tab" ? t.tab : fmt(t.spaces, { n: s }) }))}
    />
  );
}

export const indentWidth = (i: Indent) => (i === "tab" ? 4 : Number(i));

export function WidthField({ t, value, onChange, min = 40, max = 240 }: { t: Record<string, string>; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return <NumberField label={t.printWidth} value={value} onChange={(n) => onChange(n ?? 80)} min={min} max={max} step={1} className="w-36" />;
}

export type JsOpts = {
  printWidth: number;
  indent: Indent;
  semi: boolean;
  singleQuote: boolean;
  trailingComma: "all" | "es5" | "none";
  bracketSpacing: boolean;
  arrowParens: "always" | "avoid";
  jsxSingleQuote: boolean;
  bracketSameLine: boolean;
  quoteProps: "as-needed" | "consistent" | "preserve";
};

export function useJsOpts() {
  return useState<JsOpts>({
    printWidth: 80,
    indent: "2",
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    bracketSpacing: true,
    arrowParens: "always",
    jsxSingleQuote: false,
    bracketSameLine: false,
    quoteProps: "as-needed",
  });
}

/** Prettier options object from the shared JS/TS option state. */
export function prettierJsOptions(o: JsOpts) {
  return {
    printWidth: o.printWidth,
    tabWidth: indentWidth(o.indent),
    useTabs: o.indent === "tab",
    semi: o.semi,
    singleQuote: o.singleQuote,
    trailingComma: o.trailingComma,
    bracketSpacing: o.bracketSpacing,
    arrowParens: o.arrowParens,
    jsxSingleQuote: o.jsxSingleQuote,
    bracketSameLine: o.bracketSameLine,
    quoteProps: o.quoteProps,
  };
}

/** The Prettier option row for JavaScript, TypeScript and JSX. */
export function JsControls({ t, c, o, set, jsx = false }: { t: Record<string, string>; c: Common; o: JsOpts; set: (o: JsOpts) => void; jsx?: boolean }) {
  const up = <K extends keyof JsOpts>(k: K, v: JsOpts[K]) => set({ ...o, [k]: v });
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <WidthField t={t} value={o.printWidth} onChange={(n) => up("printWidth", n)} />
        <IndentSelect t={t} value={o.indent} onChange={(v) => up("indent", v)} />
        <Select
          label={t.trailingComma}
          containerClassName="w-40"
          value={o.trailingComma}
          onChange={(v) => up("trailingComma", v as JsOpts["trailingComma"])}
          options={[
            { value: "all", label: t.tcAll },
            { value: "es5", label: t.tcEs5 },
            { value: "none", label: t.tcNone },
          ]}
        />
        <Check label={t.semi} v={o.semi} set={(b) => up("semi", b)} />
        <Check label={t.singleQuote} v={o.singleQuote} set={(b) => up("singleQuote", b)} />
      </div>
      <MoreOptions c={c}>
        <Select
          label={t.arrowParens}
          containerClassName="w-44"
          value={o.arrowParens}
          onChange={(v) => up("arrowParens", v as JsOpts["arrowParens"])}
          options={[
            { value: "always", label: t.apAlways },
            { value: "avoid", label: t.apAvoid },
          ]}
        />
        <Select
          label={t.quoteProps}
          containerClassName="w-44"
          value={o.quoteProps}
          onChange={(v) => up("quoteProps", v as JsOpts["quoteProps"])}
          options={[
            { value: "as-needed", label: t.qpAsNeeded },
            { value: "consistent", label: t.qpConsistent },
            { value: "preserve", label: t.qpPreserve },
          ]}
        />
        <Check label={t.bracketSpacing} v={o.bracketSpacing} set={(b) => up("bracketSpacing", b)} />
        {jsx && <Check label={t.jsxSingleQuote} v={o.jsxSingleQuote} set={(b) => up("jsxSingleQuote", b)} />}
        {jsx && <Check label={t.bracketSameLine} v={o.bracketSameLine} set={(b) => up("bracketSameLine", b)} />}
      </MoreOptions>
    </div>
  );
}
