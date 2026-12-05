"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, FileDrop, FileResult, MoreOptions, PaneHeader, type ToolProps } from "./kit";
import { CHECKER, useObjectUrl } from "./_design/ui";
import { SAMPLE_SVG, byteLen, optimizeSvg, previewable, type OptimizeOpts } from "./_design/b-svg";

const DEFAULTS: OptimizeOpts = { comments: true, metadata: true, editorData: true, emptyGroups: true, emptyAttrs: true, precision: 2, whitespace: true, styles: true, dimensions: false, ids: false };

function Preview({ svg, label }: { svg: string | null; label: string }) {
  const blob = useMemo(() => (svg ? new Blob([svg], { type: "image/svg+xml" }) : null), [svg]);
  const url = useObjectUrl(blob);
  return (
    <div className="flex h-48 items-center justify-center overflow-hidden rounded-xl border border-border p-3" style={CHECKER}>
      {url && <img src={url} alt={label} className="max-h-full max-w-full object-contain" />}
    </div>
  );
}

export default function SvgOptimizer({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE_SVG);
  const [name, setName] = useState("image");
  const [o, setO] = useState<OptimizeOpts>(DEFAULTS);
  const set =
    <K extends keyof OptimizeOpts>(k: K) =>
    (v: OptimizeOpts[K]) =>
      setO((p) => ({ ...p, [k]: v }));
  let out = "";
  let err: string | null = null;
  try {
    out = src.trim() ? optimizeSvg(src, o) : "";
  } catch {
    err = t.invalid;
  }
  const before = byteLen(src);
  const outBlob = useMemo(() => (out ? new Blob([out], { type: "image/svg+xml" }) : null), [out]);

  return (
    <div className="space-y-4">
      <FileDrop
        compact
        accept=".svg,image/svg+xml"
        c={c}
        hint={t.dropHint}
        onFiles={async (f) => {
          setSrc(await f[0].text());
          setName(f[0].name.replace(/\.svg$/i, ""));
        }}
      />
      <FileResult c={c} blob={outBlob} filename={`${name}.min.svg`} before={before} />
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.precision}
            value={String(o.precision)}
            onChange={(v) => set("precision")(+v)}
            containerClassName="w-60"
            options={[{ value: "-1", label: t.keep }, ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))]}
          />
          <Button type="button" variant="ghost" onClick={() => setO(DEFAULTS)}>
            {t.reset}
          </Button>
        </div>
        <MoreOptions c={c}>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <Check label={t.comments} v={o.comments} set={set("comments")} />
            <Check label={t.metadata} v={o.metadata} set={set("metadata")} />
            <Check label={t.editorData} v={o.editorData} set={set("editorData")} />
            <Check label={t.emptyGroups} v={o.emptyGroups} set={set("emptyGroups")} />
            <Check label={t.emptyAttrs} v={o.emptyAttrs} set={set("emptyAttrs")} />
            <Check label={t.whitespace} v={o.whitespace} set={set("whitespace")} />
            <Check label={t.styles} v={o.styles} set={set("styles")} />
            <Check label={t.ids} v={o.ids} set={set("ids")} />
            <Check label={t.dimensions} v={o.dimensions} set={set("dimensions")} />
          </div>
        </MoreOptions>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <PaneHeader label={c.input} htmlFor="svgo-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="svgo-in" className="code-field" rows={8} dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
          <ErrorText msg={err} />
          <Preview svg={previewable(src)} label={t.original} />
        </div>
        <div className="min-w-0 space-y-2">
          <PaneHeader label={c.output}>
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field bg-surface-section" rows={8} dir="ltr" spellCheck={false} value={out} aria-label={c.output} />
          <Preview svg={out ? previewable(out) : null} label={t.optimized} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
