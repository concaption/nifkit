"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { detect, LANG_NAME, likelyCause, parseAny, type Lang } from "./_debug/stack";
import { DOTNET_TRACE, GO_TRACE, JAVA_TRACE, NODE_TRACE, PY_TRACE } from "./_debug/samples";

const SAMPLES: Record<string, string> = { java: JAVA_TRACE, python: PY_TRACE, node: NODE_TRACE, dotnet: DOTNET_TRACE, go: GO_TRACE };

export default function StackTraceAnalyzer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [lang, setLang] = useState<"auto" | Lang>("auto");
  const [ownOnly, setOwnOnly] = useState(false);
  const text = useDeferredValue(log.text);
  const tr = useMemo(() => (text.trim() ? parseAny(text, lang === "auto" ? detect(text) : lang) : null), [text, lang]);
  const cause = tr ? likelyCause(tr) : {};
  const frames = tr?.blocks.flatMap((b, bi) => b.frames.map((f, fi) => ({ f, bi, fi, b }))) ?? [];
  const own = frames.filter((x) => !x.f.lib).length;
  const causeText = cause.frame ? `${cause.frame.func}${cause.frame.file ? ` (${cause.frame.file}${cause.frame.line !== undefined ? `:${cause.frame.line}` : ""})` : ""}` : "";

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.trace,.out,.err,text/plain" placeholder={t.placeholder} hint={t.dropHint} />
      {!log.text && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
          {t.samples}
          {Object.keys(SAMPLES).map((k) => (
            <button key={k} type="button" className="rounded-lg border border-border px-2 py-1 text-[13px] hover:border-border-hover hover:text-text-primary" onClick={() => setLog({ text: SAMPLES[k] })}>
              {LANG_NAME[k as Lang]}
            </button>
          ))}
        </div>
      )}
      <Controls>
        <Select
          label={t.language}
          value={lang}
          onChange={(v) => setLang(v as typeof lang)}
          containerClassName="w-56"
          options={[{ value: "auto", label: tr && lang === "auto" ? fmt(t.autoDetected, { lang: LANG_NAME[tr.lang] }) : t.auto }, ...(["java", "python", "node", "dotnet", "go"] as Lang[]).map((l) => ({ value: l, label: LANG_NAME[l] }))]}
        />
        <Check label={t.ownOnly} v={ownOnly} set={setOwnOnly} />
      </Controls>
      {tr && tr.lang === "unknown" && <p className="text-sm text-semantic-warning">{t.unknown}</p>}
      {tr && tr.blocks.length > 0 && (
        <>
          <Stats>
            <Stat label={t.lang} value={LANG_NAME[tr.lang]} />
            <Stat label={t.exceptions} value={tr.blocks.length} />
            <Stat label={t.frames} value={frames.length} />
            <Stat label={t.ownFrames} value={own} />
          </Stats>
          {cause.block && (
            <Panel className="space-y-2 border-semantic-error/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">{t.likely}</h2>
                {causeText && <CopyButton text={causeText} c={c} />}
              </div>
              <p dir="ltr" className="font-mono text-sm font-semibold text-semantic-error">
                {cause.block.type}
              </p>
              {cause.block.message && <p dir="ltr" className="whitespace-pre-wrap break-words text-sm text-text-primary">{cause.block.message.trim()}</p>}
              {cause.frame && (
                <p className="text-sm text-text-secondary">
                  {t.at}{" "}
                  <span dir="ltr" className="font-mono text-text-primary">
                    {causeText}
                  </span>
                </p>
              )}
              <p className="text-xs text-text-tertiary">{t.likelyHint}</p>
            </Panel>
          )}
          <Panel className="overflow-x-auto p-0">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">#</th>
                  <th className="px-3 py-2 text-start font-medium">{t.exception}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.func}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.file}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.line}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.kind}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {frames
                  .filter((x) => !ownOnly || !x.f.lib)
                  .map((x, i) => (
                    <tr key={i} className={cn(x.f === cause.frame ? "bg-semantic-error-muted" : !x.f.lib && "bg-brand-primary-light/30")}>
                      <td className="px-3 py-1.5 tabular-nums text-text-tertiary">{x.fi + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr">
                        {x.b.type.split(".").pop()}
                      </td>
                      <td className={cn("px-3 py-1.5 font-mono text-[12px]", x.f.lib ? "text-text-tertiary" : "text-text-primary")} dir="ltr">
                        {x.f.func}
                      </td>
                      <td className="max-w-[18rem] truncate px-3 py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr" title={x.f.file}>
                        {x.f.file}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">{x.f.line ?? ""}</td>
                      <td className="px-3 py-1.5">{x.f === cause.frame ? <Badge variant="error">{t.cause}</Badge> : x.f.lib ? <Badge>{t.lib}</Badge> : <Badge variant="brand">{t.own}</Badge>}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}
