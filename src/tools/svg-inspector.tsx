"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "@/components/icons";
import { CopyButton, FileDrop, PaneHeader, Stat, Stats, formatBytes, fmt, type ToolProps } from "./kit";
import { CHECKER, useObjectUrl } from "./_design/ui";
import { SAMPLE_SVG, inspectSvg, previewable } from "./_design/b-svg";

export default function SvgInspector({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE_SVG);
  const r = useMemo(() => inspectSvg(src), [src]);
  const prev = useMemo(() => (r ? previewable(src) : null), [src, r]);
  const blob = useMemo(() => (prev ? new Blob([prev], { type: "image/svg+xml" }) : null), [prev]);
  const url = useObjectUrl(blob);
  const danger = r?.issues.filter((i) => i.level === "danger") ?? [];
  const warn = r?.issues.filter((i) => i.level === "warn") ?? [];
  const ar = r ? +(r.w / r.h).toFixed(4) : 0;
  const report = r
    ? [
        `${t.size}: ${+r.w.toFixed(2)} x ${+r.h.toFixed(2)}`,
        `viewBox: ${r.viewBox ? r.viewBox.join(" ") : t.none}`,
        `${t.fileSize}: ${formatBytes(r.bytes)}`,
        `${t.elements}: ${r.total}`,
        ...r.elements.map(([k, v]) => `  ${k}: ${v}`),
        `${t.colors}: ${r.colors.join(", ") || t.none}`,
        `${t.fonts}: ${r.fonts.join(", ") || t.none}`,
        `${t.safety}: ${danger.length ? t.unsafe : warn.length ? t.review : t.safe}`,
        ...r.issues.map((i) => `  [${i.level}] ${t["issue_" + i.key] ?? i.key}${i.detail ? `: ${i.detail}` : ""}`),
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <FileDrop compact accept=".svg,image/svg+xml" c={c} hint={t.dropHint} onFiles={async (f) => setSrc(await f[0].text())} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.source} htmlFor="si-src">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="si-src" className="code-field min-h-72" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
          {src.trim() && !r && <p role="alert" className="mt-2 text-sm text-semantic-error">{t.invalid}</p>}
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          <div className="flex min-h-72 items-center justify-center overflow-hidden rounded-2xl border border-border p-4" style={CHECKER}>
            {url && <img src={url} alt={t.preview} className="max-h-72 max-w-full object-contain" />}
          </div>
        </div>
      </div>
      {r && (
        <>
          <Stats>
            <Stat label={t.size} value={`${+r.w.toFixed(2)} x ${+r.h.toFixed(2)}`} hint={r.widthAttr || r.heightAttr ? `${r.widthAttr ?? "auto"} / ${r.heightAttr ?? "auto"}` : t.fromViewBox} />
            <Stat label="viewBox" value={r.viewBox ? <span className="[word-break:normal]">{r.viewBox.join(" ")}</span> : t.none} hint={r.viewBox ? undefined : t.noViewBox} />
            <Stat label={t.aspect} value={ar} />
            <Stat label={t.fileSize} value={formatBytes(r.bytes)} />
            <Stat label={t.elements} value={r.total} />
            <Stat label={t.ids} value={r.ids} />
            <Stat label={t.colors} value={r.colors.length} />
            <Stat label={t.fonts} value={r.fonts.length} />
          </Stats>
          <div className={`panel space-y-3 ${danger.length ? "border-semantic-error" : ""}`}>
            <div className="flex items-center gap-2">
              {danger.length ? <ShieldAlert size={20} className="text-semantic-error" aria-hidden="true" /> : warn.length ? <AlertTriangle size={20} className="text-semantic-warning" aria-hidden="true" /> : <ShieldCheck size={20} className="text-semantic-success" aria-hidden="true" />}
              <h2 className="text-base font-semibold text-text-primary">{t.safety}</h2>
              <Badge variant={danger.length ? "error" : warn.length ? "warning" : "success"}>{danger.length ? t.unsafe : warn.length ? t.review : t.safe}</Badge>
            </div>
            <p className="text-sm text-text-secondary">{danger.length ? t.unsafeHelp : warn.length ? t.reviewHelp : t.safeHelp}</p>
            {r.issues.length > 0 && (
              <ul className="space-y-1.5">
                {r.issues.map((i, k) => (
                  <li key={k} className="flex flex-wrap items-start gap-2 text-sm">
                    <Badge variant={i.level === "danger" ? "error" : "warning"}>{i.level === "danger" ? t.high : t.medium}</Badge>
                    <span className="text-text-primary">{t["issue_" + i.key] ?? i.key}</span>
                    {i.detail && <code dir="ltr" className="min-w-0 break-all font-mono text-xs text-text-tertiary">{i.detail}</code>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <h2 className="mb-2 text-sm font-medium text-text-primary">{t.elements}</h2>
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-sm tabular-nums">
                  <tbody>
                    {r.elements.map(([k, v]) => (
                      <tr key={k} className="border-t border-border first:border-0">
                        <td className="py-1.5 pe-3 font-mono text-text-primary" dir="ltr">&lt;{k}&gt;</td>
                        <td className="py-1.5 text-end text-text-secondary">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="panel space-y-4">
              <div>
                <h2 className="mb-2 text-sm font-medium text-text-primary">{fmt(t.colorsUsed, { n: r.colors.length })}</h2>
                {r.colors.length ? (
                  <div className="flex flex-wrap gap-2">
                    {r.colors.map((col) => (
                      <span key={col} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 font-mono text-xs" dir="ltr">
                        <span className="h-4 w-4 rounded border border-border" style={{ background: col }} />
                        {col}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-text-tertiary">{t.none}</p>
                )}
              </div>
              <div>
                <h2 className="mb-2 text-sm font-medium text-text-primary">{t.fonts}</h2>
                <p className="text-sm text-text-secondary">{r.fonts.join(", ") || t.none}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span className="text-sm text-text-tertiary">{t.copyHint}</span>
            <CopyButton text={report} c={c} size="md" />
          </div>
        </>
      )}
    </div>
  );
}
