"use client";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, MoreOptions, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { Chips, Pill } from "./_security/ui";
import { CATS, type Cat, detect, mask, type Style } from "./_security/redact";

export default function TextRedactor({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [on, setOn] = useState<Record<Cat, boolean>>({ email: true, phone: true, card: true, iban: true, ssn: true, ip: true, url: false, date: false, name: false, custom: true });
  const [style, setStyle] = useState<Style>("block");
  const [fixed, setFixed] = useState("[REDACTED]");
  const [terms, setTerms] = useState("");
  const [pattern, setPattern] = useState("");
  const [view, setView] = useState<"result" | "highlight">("result");
  const deferred = useDeferredValue(text);

  let regex: RegExp | null = null;
  let regexErr = "";
  if (pattern.trim()) {
    try {
      regex = new RegExp(pattern, "gu");
    } catch (e) {
      regexErr = e instanceof Error ? e.message : String(e);
    }
  }
  const termList = useMemo(
    () =>
      terms
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean),
    [terms],
  );
  const hits = useMemo(() => (deferred ? detect(deferred, { on, terms: termList, regex }) : []), [deferred, on, termList, regex?.source]); // eslint-disable-line react-hooks/exhaustive-deps

  const tags = Object.fromEntries(CATS.map((k) => [k, t["tag_" + k]])) as Record<Cat, string>;
  let out = "";
  let pos = 0;
  for (const h of hits) {
    out += deferred.slice(pos, h.start) + mask(deferred.slice(h.start, h.end), h.cat, style, tags, fixed);
    pos = h.end;
  }
  out += deferred.slice(pos);
  const counts = Object.fromEntries(CATS.map((k) => [k, hits.filter((h) => h.cat === k).length])) as Record<Cat, number>;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={c.input} htmlFor="redact-in">
            {!text && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setText(t.sampleText)}>
                <Sparkles size={15} aria-hidden="true" />
                {t.example}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="redact-in" className="field min-h-56 resize-y" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} dir="auto" spellCheck={false} />
        </div>
        <div className="min-w-0">
          <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
            <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "result", label: t.redacted }, { value: "highlight", label: t.highlight }]} />
            <div className="flex items-center gap-1.5">
              {deferred.trim() && <span className="me-1 text-xs text-text-secondary" aria-live="polite">{fmt(t.foundN, { n: hits.length })}</span>}
              <DownloadButton data={out} filename="redacted.txt" c={c} />
              <CopyButton text={out} c={c} />
            </div>
          </div>
          {view === "result" ? (
            <textarea className="field min-h-56 resize-y bg-surface-section" value={out} readOnly dir="auto" aria-label={t.redacted} />
          ) : (
            <div className="field min-h-56 overflow-auto whitespace-pre-wrap break-words bg-surface-section" dir="auto" aria-label={t.highlight}>
              {(() => {
                const parts: ReactNode[] = [];
                let p = 0;
                hits.forEach((h, i) => {
                  parts.push(deferred.slice(p, h.start));
                  parts.push(
                    <mark key={i} className="rounded-sm bg-brand-primary-light px-0.5 text-text-primary" title={t["cat_" + h.cat]}>
                      {deferred.slice(h.start, h.end)}
                    </mark>,
                  );
                  p = h.end;
                });
                parts.push(deferred.slice(p));
                return parts;
              })()}
            </div>
          )}
        </div>
      </div>
      <Controls>
        <div className="w-full">
          <span className="label" aria-hidden="true">
            {t.find}
          </span>
          <div className="flex flex-wrap gap-1.5" aria-live="polite">
            {CATS.filter((k) => k !== "custom").map((k) => (
              <Pill key={k} on={on[k]} onClick={() => setOn({ ...on, [k]: !on[k] })}>
                {t["cat_" + k]}
                {on[k] && counts[k] > 0 && <span className="ms-1.5 rounded-sm bg-brand-primary px-1 text-[11px] text-brand-on-primary tabular-nums">{counts[k]}</span>}
              </Pill>
            ))}
          </div>
        </div>
        <Chips
          label={t.style}
          value={style}
          onChange={setStyle}
          className="w-full"
          options={[
            { value: "block", label: t.styleBlock },
            { value: "stars", label: t.styleStars },
            { value: "label", label: t.styleLabel },
            { value: "partial", label: t.stylePartial },
            { value: "fixed", label: t.styleFixed },
          ]}
        />
        {style === "fixed" && (
          <div className="w-48">
            <Input label={t.replacement} value={fixed} onChange={(e) => setFixed(e.target.value)} dir="auto" />
          </div>
        )}
        <MoreOptions c={c} className="w-full">
          <Check label={t.cat_custom} v={on.custom} set={(b) => setOn({ ...on, custom: b })} />
          <div className="min-w-60 flex-1">
            <Input label={t.terms} value={terms} onChange={(e) => setTerms(e.target.value)} placeholder={t.termsPlaceholder} dir="auto" disabled={!on.custom} />
          </div>
          <div className="min-w-60 flex-1">
            <Input label={t.regex} value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder={t.regexPlaceholder} dir="ltr" spellCheck={false} disabled={!on.custom} />
            <ErrorText msg={regexErr} />
          </div>
        </MoreOptions>
      </Controls>
      {on.name && <p className="text-xs text-text-tertiary">{t.nameNote}</p>}

      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
