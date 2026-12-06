"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Check as CheckIcon, CheckCircle, Square, Sparkles, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, fmt, Output, Panel, Segmented, type ToolProps } from "./kit";
import { classifyError, readStream } from "./_ai-writing/ai";
import { diffText } from "./_ai-writing/diff";
import { FallbackStatus, useAiWithFallback } from "./_ai-writing/gen";
import { MiniStats } from "./_ai-writing/MiniStats";
import { applyIssues, checkText, type Issue, type IssueKind, type RuleGroup } from "./_ai-writing/rules";
import { ROUGH_DRAFT } from "./_ai-writing/samples";
import { TextInput } from "./_ai-writing/TextInput";

type Engine = "auto" | "ai" | "offline";
const SYSTEM =
  "You are a proofreader. Correct spelling, grammar, punctuation and capitalization in the text the user gives you. Change as little as possible: keep the wording, tone, line breaks and meaning. Reply with only the corrected text, nothing else.";
const KIND_VARIANT: Record<IssueKind, "error" | "warning" | "info" | "brand" | "default"> = { spelling: "error", grammar: "brand", punctuation: "info", capitalization: "info", style: "warning" };
const keyOf = (i: Issue) => `${i.rule}|${i.original}|${i.replacement ?? ""}`;

function mapKind(type: unknown): IssueKind {
  const s = String(Array.isArray(type) ? type[0] : type ?? "").toLowerCase();
  if (s.includes("spell")) return "spelling";
  if (s.includes("punct")) return "punctuation";
  if (s.includes("capital")) return "capitalization";
  return "grammar";
}

export default function GrammarChecker({ t, c }: ToolProps) {
  const [text, setText] = useState(ROUGH_DRAFT);
  const [engine, setEngine] = useState<Engine>("auto");
  const [groups, setGroups] = useState<Set<RuleGroup>>(new Set(["spelling", "grammar", "spacing", "capitalization", "style"]));
  const [aiIssues, setAiIssues] = useState<Issue[] | null>(null);
  const [aiFor, setAiFor] = useState<string | null>(null);
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const list = useRef<HTMLOListElement>(null);

  // Keep the draft in this browser so a reload or closed tab does not lose it.
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const d = localStorage.getItem("nifkit:grammar-checker");
      if (d != null) setText(d);
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem("nifkit:grammar-checker", text);
      } catch {}
    }, 400);
    return () => clearTimeout(id);
  }, [text]);

  const opts = useMemo(() => ({ expectedInputLanguages: ["en"] }), []);
  const ai = useAiWithFallback("Proofreader", opts, SYSTEM);
  const eff: "ai" | "offline" = engine === "offline" || !ai.active ? "offline" : "ai";

  const deferred = useDeferredValue(text);
  const offline = useMemo(() => (eff === "offline" ? checkText(deferred, groups) : []), [eff, deferred, groups]);
  const issues: Issue[] | null = eff === "offline" ? offline : aiFor === text ? aiIssues : null;
  const visible = useMemo(() => (issues ?? []).filter((i) => !ignored.has(keyOf(i))), [issues, ignored]);

  async function runAi() {
    setErr(null);
    if (!text.trim()) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    const src = text;
    try {
      let found: Issue[];
      if (ai.active === "primary") {
        const p = await ai.p.get();
        const r = await p.proofread(src, { signal: ac.signal });
        const corr = Array.isArray(r?.corrections) ? r.corrections : [];
        if (corr.length && typeof corr[0].startIndex === "number") {
          found = corr.map((x: { startIndex: number; endIndex: number; correction?: string; correctedText?: string; type?: unknown; types?: unknown; explanation?: string }) => ({
            start: x.startIndex,
            end: x.endIndex,
            original: src.slice(x.startIndex, x.endIndex),
            replacement: x.correction ?? x.correctedText ?? "",
            kind: mapKind(x.types ?? x.type),
            rule: "ai",
            note: x.explanation || undefined,
          }));
        } else {
          const fixed: string = r?.correctedInput ?? r?.corrected ?? src;
          found = diffText(src, fixed).map((d) => ({ start: d.start, end: d.end, original: src.slice(d.start, d.end), replacement: d.replacement, kind: "grammar" as IssueKind, rule: "ai" }));
        }
      } else {
        const s = await ai.lm.get();
        const session = typeof s.clone === "function" ? await s.clone() : s;
        let fixed = "";
        await readStream(session.promptStreaming(src, { signal: ac.signal }), (x) => (fixed = x));
        if (session !== s) session.destroy?.();
        fixed = fixed.replace(/^\s*(?:corrected text:\s*)/i, "");
        // Models sometimes trim the trailing newline; do not report that as a change.
        if (src.endsWith("\n") && !fixed.endsWith("\n")) fixed += "\n";
        found = diffText(src, fixed).map((d) => ({ start: d.start, end: d.end, original: src.slice(d.start, d.end), replacement: d.replacement, kind: "grammar" as IssueKind, rule: "ai" }));
      }
      found.sort((a, b) => a.start - b.start);
      setAiIssues(found);
      setAiFor(src);
      setActive(null);
    } catch (e) {
      const k = classifyError(e);
      if (k.kind !== "aborted") setErr(k.kind === "activation" ? t.aiNeedsClick : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  function accept(i: Issue) {
    if (i.replacement === null) return;
    const next = text.slice(0, i.start) + i.replacement + text.slice(i.end);
    if (eff === "ai" && aiIssues) {
      const delta = i.replacement.length - (i.end - i.start);
      const shifted = aiIssues
        .filter((x) => x !== i && (x.end <= i.start || x.start >= i.end))
        .map((x) => (x.start >= i.end ? { ...x, start: x.start + delta, end: x.end + delta } : x));
      setAiIssues(shifted);
      setAiFor(next);
    }
    setActive(null);
    setText(next);
  }

  /** All fixes applied. Offline rules re-run a few times, since one fix can reveal another (a capital after "their" becomes "there"). */
  const corrected = useMemo(() => {
    if (!issues) return "";
    let s = applyIssues(text, visible);
    if (eff === "offline")
      for (let k = 0; k < 3; k++) {
        const more = checkText(s, groups).filter((i) => i.replacement !== null && !ignored.has(keyOf(i)));
        if (!more.length) break;
        s = applyIssues(s, more);
      }
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, text, eff, groups, ignored]);

  function acceptAll() {
    if (eff === "ai") {
      setAiIssues([]);
      setAiFor(corrected);
    }
    setText(corrected);
  }

  const counts = useMemo(() => {
    const k: Record<IssueKind, number> = { spelling: 0, grammar: 0, punctuation: 0, capitalization: 0, style: 0 };
    for (const i of visible) k[i.kind]++;
    return k;
  }, [visible]);

  // Inline view: non-overlapping issues (long-sentence hints only appear in the list).
  const inline = useMemo(() => {
    const segs: ({ text: string } | { issue: Issue; n: number })[] = [];
    let pos = 0;
    visible.forEach((i, n) => {
      if (i.rule === "longSentence" || i.start < pos) return;
      if (i.start > pos) segs.push({ text: text.slice(pos, i.start) });
      segs.push({ issue: i, n });
      pos = i.end;
    });
    if (pos < text.length) segs.push({ text: text.slice(pos) });
    return segs;
  }, [visible, text]);

  const msg = (i: Issue) => (i.rule === "ai" ? i.note || t.rule_ai : i.rule === "longSentence" ? fmt(t.rule_longSentence, { n: i.note ?? "" }) : t[`rule_${i.rule}`] ?? i.rule);
  const groupOpts: [RuleGroup, string][] = [
    ["spelling", t.groupSpelling],
    ["grammar", t.groupGrammar],
    ["spacing", t.groupSpacing],
    ["capitalization", t.groupCaps],
    ["style", t.groupStyle],
  ];

  function focusIssue(n: number) {
    setActive(n);
    requestAnimationFrame(() => list.current?.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ROUGH_DRAFT} exampleLabel={t.example} spellCheck={eff === "offline"} />

      <Controls>
        <Segmented
          label={t.engine}
          showLabel
          value={eff}
          onChange={(v) => setEngine(v)}
          options={[
            { value: "ai", label: t.engineAi },
            { value: "offline", label: t.engineOffline },
          ]}
        />
        {eff === "offline" && (
          <div className="flex flex-wrap gap-x-4">
            {groupOpts.map(([g, label]) => (
              <Check
                key={g}
                label={label}
                v={groups.has(g)}
                set={(b) =>
                  setGroups((prev) => {
                    const n = new Set(prev);
                    if (b) n.add(g);
                    else n.delete(g);
                    return n;
                  })
                }
              />
            ))}
          </div>
        )}
      </Controls>

      {/* The long "how to enable Chrome AI" panel only when AI is usable or was picked; otherwise one line. */}
      {eff === "offline" && engine === "auto" && !ai.active && !ai.checking && <p className="text-[13px] text-text-secondary">{t.aiOffHint}</p>}
      {(engine === "ai" || eff === "ai") && <FallbackStatus t={t} primary="Proofreader" ai={ai} fallback onDownload={() => (ai.active === "lm" ? ai.lm : ai.p).get().catch(() => {})} />}
      {eff === "offline" && <p className="text-[13px] text-text-secondary">{t.offlineNote}</p>}

      {eff === "ai" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim() || busy} onClick={runAi}>
            <Sparkles size={15} aria-hidden="true" />
            {t.check}
          </Button>
          {busy && (
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
              <Square size={15} aria-hidden="true" />
              {t.stop}
            </Button>
          )}
          {aiIssues && aiFor !== text && !busy && <span className="text-[13px] text-text-tertiary">{t.changed}</span>}
        </div>
      )}
      <ErrorText msg={err} />

      {issues && text.trim() && (
        <>
          <MiniStats
            className="sm:grid-cols-6"
            items={[
              [t.issues, visible.length.toLocaleString()],
              [t.kind_spelling, counts.spelling.toLocaleString()],
              [t.kind_grammar, counts.grammar.toLocaleString()],
              [t.kind_punctuation, counts.punctuation.toLocaleString()],
              [t.kind_capitalization, counts.capitalization.toLocaleString()],
              [t.kind_style, counts.style.toLocaleString()],
            ]}
          />
          {visible.length === 0 ? (
            <Panel className="flex items-center gap-2 text-sm text-text-primary">
              <CheckCircle size={18} aria-hidden="true" className="text-semantic-success" />
              {t.noIssues}
            </Panel>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
              <Panel className="min-w-0">
                <p className="mb-2 text-sm font-medium text-text-primary">{t.review}</p>
                <div dir="auto" className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-[15px] leading-7 text-text-primary">
                  {inline.map((s, k) =>
                    "text" in s ? (
                      <span key={k}>{s.text}</span>
                    ) : (
                      <button
                        key={k}
                        type="button"
                        onClick={() => focusIssue(s.n)}
                        title={msg(s.issue)}
                        className={cn("rounded-sm px-0.5 transition-colors hover:bg-brand-primary-light focus-visible:shadow-focus focus-visible:outline-none", active === s.n && "bg-brand-primary-light")}
                      >
                        {s.issue.replacement === null ? (
                          <span className="underline decoration-semantic-warning decoration-wavy decoration-2 underline-offset-4">{s.issue.original}</span>
                        ) : (
                          <>
                            {s.issue.original && <del className="text-semantic-error decoration-2">{s.issue.original.replace(/ /g, "\u00a0")}</del>}
                            <ins className="font-medium text-semantic-success no-underline">{s.issue.replacement.replace(/ /g, "\u00a0") || (s.issue.original ? "" : "\u2038")}</ins>
                          </>
                        )}
                      </button>
                    ),
                  )}
                </div>
              </Panel>
              <Panel className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-text-primary">{fmt(t.suggestions, { n: visible.length })}</p>
                  <div className="flex gap-1.5">
                    {ignored.size > 0 && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => setIgnored(new Set())}>
                        {t.restore}
                      </Button>
                    )}
                    <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!visible.some((i) => i.replacement !== null)} onClick={acceptAll}>
                      <CheckIcon size={15} aria-hidden="true" />
                      {t.acceptAll}
                    </Button>
                  </div>
                </div>
                <ol ref={list} className="max-h-[60vh] space-y-2 overflow-auto pe-1">
                  {visible.map((i, n) => (
                    <li key={`${i.start}-${i.rule}-${n}`} data-n={n} className={cn("rounded-xl border p-3 text-sm transition-colors", active === n ? "border-brand-primary bg-brand-primary-light/40" : "border-border")}>
                      <div className="flex items-start justify-between gap-2">
                        <Badge variant={KIND_VARIANT[i.kind]}>{t[`kind_${i.kind}`]}</Badge>
                        <div className="flex shrink-0 gap-1">
                          {i.replacement !== null && (
                            <Button type="button" size="sm" variant="primary" onClick={() => accept(i)}>
                              {t.accept}
                            </Button>
                          )}
                          <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => setIgnored((p) => new Set(p).add(keyOf(i)))}>
                            <X size={15} aria-hidden="true" />
                            {t.ignore}
                          </Button>
                        </div>
                      </div>
                      <p className="mt-1.5 text-text-secondary">{msg(i)}</p>
                      <p className="mt-1 break-words" dir="auto">
                        <span className={cn("text-text-tertiary", i.replacement !== null && "line-through")}>{i.rule === "longSentence" ? i.original.slice(0, 80) + (i.original.length > 80 ? "..." : "") : i.original || "\u2038"}</span>
                        {i.replacement !== null && (
                          <>
                            <span className="mx-1.5 text-text-tertiary" aria-hidden="true">
                              →
                            </span>
                            <span className="font-medium text-semantic-success">{i.replacement === "" ? t.remove : i.replacement === " " ? t.space : i.replacement}</span>
                          </>
                        )}
                      </p>
                    </li>
                  ))}
                </ol>
              </Panel>
            </div>
          )}
          <Output value={corrected} c={c} label={t.corrected} filename="corrected.txt" rows={8} mono={false} />
        </>
      )}
    </div>
  );
}
