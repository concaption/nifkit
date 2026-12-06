"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Controls, ErrorText, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { cmpSpec, selectorsIn, specificity, type Spec, type SpecPart } from "./_web-dev-3/css";
import { TextInput } from "./_text/TextInput";

const SAMPLE = `#nav .item a:hover
ul li.active > a
.btn.btn-primary
a::before
:is(#main, .content) p
:where(#main) p
button:not(.disabled, [aria-disabled="true"])
li:nth-child(2n of .visible)
*
body header nav ul li a span`;

const KIND: Record<SpecPart["kind"], "error" | "warning" | "info" | "default"> = { id: "error", class: "warning", attr: "warning", "pseudo-class": "warning", type: "info", "pseudo-element": "info", none: "default" };

export default function CssSpecificityCalculator({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [sort, setSort] = useState<"input" | "high" | "low">("input");
  const text = useDeferredValue(s);
  const rows = useMemo(() => {
    const list = selectorsIn(text).map((sel, i) => {
      try {
        const r = specificity(sel);
        return { i, sel, spec: r.spec, parts: r.parts, err: null as string | null };
      } catch (e) {
        return { i, sel, spec: [0, 0, 0] as Spec, parts: [] as SpecPart[], err: (e as Error).message };
      }
    });
    if (sort === "high") list.sort((a, b) => cmpSpec(b.spec, a.spec) || a.i - b.i);
    if (sort === "low") list.sort((a, b) => cmpSpec(a.spec, b.spec) || a.i - b.i);
    return list;
  }, [text, sort]);
  const valid = rows.filter((r) => !r.err);
  const top = valid.length ? valid.reduce((m, r) => (cmpSpec(r.spec, m.spec) > 0 ? r : m)) : null;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.sort}
          showLabel
          value={sort}
          onChange={setSort}
          options={[
            { value: "input", label: t.asTyped },
            { value: "high", label: t.highest },
            { value: "low", label: t.lowest },
          ]}
        />
        <p className="max-w-lg text-sm text-text-secondary">{t.howItWorks}</p>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <TextInput value={s} set={setS} c={c} label={t.selectors} openLabel={t.openFile} example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} mono className="min-h-72" />
        <Panel className="min-w-0">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{fmt(t.resultCount, { n: rows.length })}</h2>
          <ul className="max-h-[36rem] space-y-2 overflow-auto">
            {rows.map((r) => (
              <li key={r.i} className={"rounded-xl border p-3 " + (top && r === top ? "border-brand-primary" : "border-border")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <code dir="ltr" className="min-w-0 break-all font-mono text-[13px] text-text-primary">
                    {r.sel}
                  </code>
                  {r.err ? (
                    <Badge variant="error">{t.invalid}</Badge>
                  ) : (
                    <span dir="ltr" className="flex items-center gap-1 font-mono text-sm tabular-nums" aria-label={fmt(t.specAria, { a: r.spec[0], b: r.spec[1], c: r.spec[2] })}>
                      <span className="rounded-md bg-semantic-error-muted px-1.5 text-semantic-error-muted-foreground">{r.spec[0]}</span>
                      <span className="rounded-md bg-semantic-warning-muted px-1.5 text-semantic-warning-muted-foreground">{r.spec[1]}</span>
                      <span className="rounded-md bg-semantic-info-muted px-1.5 text-semantic-info-muted-foreground">{r.spec[2]}</span>
                    </span>
                  )}
                </div>
                {r.err ? (
                  <ErrorText msg={r.err} className="mt-1 text-xs" />
                ) : (
                  <div dir="ltr" className="mt-2 flex flex-wrap gap-1">
                    {r.parts.map((p, j) => (
                      <Badge key={j} variant={KIND[p.kind]} title={p.note ?? t[p.kind]}>
                        <span className="font-mono">{p.text.length > 40 ? p.text.slice(0, 40) + "..." : p.text}</span>
                        <span className="opacity-70">{p.add.join(",")}</span>
                      </Badge>
                    ))}
                  </div>
                )}
                {top && r === top && valid.length > 1 && <p className="mt-1 text-xs text-brand-primary">{t.wins}</p>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <Badge variant="error">A</Badge> {t.legendA}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Badge variant="warning">B</Badge> {t.legendB}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Badge variant="info">C</Badge> {t.legendC}
        </span>
      </div>
    </div>
  );
}
