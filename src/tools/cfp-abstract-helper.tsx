"use client";
import { useMemo, useState } from "react";
import { CheckCircle, Circle } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";
import { Chips, LabeledSeg, Meter, ScoreRing, SplitLayout, SummaryLine } from "./_devdocs/ui";

type Level = "beginner" | "intermediate" | "advanced";
const FORMATS = { lightning: 10, talk: 30, long: 45, workshop: 120 } as const;
type Format = keyof typeof FORMATS;

const BUZZ = ["synergy", "leverage", "revolutionary", "game-changer", "game changer", "cutting-edge", "cutting edge", "paradigm", "disrupt", "world-class", "next-generation", "best-in-class", "seamless", "unlock the power"];

const countWords = (s: string) => (s.trim().match(/\S+/g) ?? []).length;
const chars = (s: string) => [...s.trim()].length;
const lines = (s: string) => s.split("\n").map((x) => x.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim()).filter(Boolean);

function syllables(word: string) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const s = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  return Math.max(1, (s.match(/[aeiouy]{1,2}/g) ?? []).length);
}

/** Flesch reading ease for English text (higher is easier). */
function flesch(text: string) {
  const words = text.match(/[A-Za-z']+/g) ?? [];
  if (words.length < 20) return null;
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) ?? []).length);
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round(206.835 - 1.015 * (words.length / sentences) - 84.6 * (syl / words.length));
}

const EXAMPLE = {
  title: "Shipping on Fridays: how small teams deploy safely every day",
  pitch: "Deploying on a Friday should feel boring. This talk shows the habits, checks and tooling that let a five-person team ship any day of the week without late-night incidents.",
  abstract:
    "Most teams freeze deploys before the weekend because they do not trust their release process. That fear is a symptom, not a rule. In this talk you will see how a small product team went from weekly, stressful releases to several calm deploys a day.\n\nWe will walk through the pieces that made the difference: feature flags that separate deploy from release, fast rollbacks that anyone can trigger, and alerts that point to the change that caused them. You will leave with a checklist you can apply to your own pipeline on Monday.",
  outline: "Why Friday freezes happen (5 min)\nDeploy is not release: feature flags (8 min)\nRollbacks in one click (7 min)\nAlerts that name the culprit (6 min)\nQuestions (4 min)",
  takeaways: "Separate deploying code from releasing features\nMake rollback the default answer to an incident\nMeasure lead time and change failure rate",
  audience: "Developers and team leads who own a deployment pipeline and want fewer release-day surprises.",
};

export default function CfpAbstractHelper({ t, c }: ToolProps) {
  const [d, setD] = useState(EXAMPLE);
  const [level, setLevel] = useState<Level>("intermediate");
  const [format, setFormat] = useState<Format>("talk");
  const [lim, setLim] = useState({ title: 80, pitch: 300, absMin: 100, absMax: 300 });
  const [exp, setExp] = useState<"md" | "txt">("md");
  const p = (x: Partial<typeof EXAMPLE>) => setD((o) => ({ ...o, ...x }));

  const outline = lines(d.outline);
  const takeaways = lines(d.takeaways);
  const absWords = countWords(d.abstract);
  const score = flesch(d.abstract);
  const planned = outline.reduce((n, l) => n + Number(/(\d+)\s*(?:min|m)\b/i.exec(l)?.[1] ?? 0), 0);
  const duration = FORMATS[format];
  const sentences = d.abstract.split(/[.!?]+(?:\s|$)/).map((s) => countWords(s)).filter(Boolean);
  const avgSentence = sentences.length ? Math.round(sentences.reduce((a, b) => a + b, 0) / sentences.length) : 0;
  const buzz = BUZZ.filter((b) => new RegExp(`\\b${b}\\b`, "i").test(`${d.title} ${d.pitch} ${d.abstract}`));

  const checks: [boolean, string][] = [
    [chars(d.title) > 0 && chars(d.title) <= lim.title, fmt(t.cTitle, { n: lim.title })],
    [Boolean(d.title.trim()) && !/[.]$/.test(d.title.trim()), t.cNoPeriod],
    [chars(d.pitch) > 0 && chars(d.pitch) <= lim.pitch, fmt(t.cPitch, { n: lim.pitch })],
    [absWords >= lim.absMin && absWords <= lim.absMax, fmt(t.cAbstract, { min: lim.absMin, max: lim.absMax })],
    [/\byou(r)?\b/i.test(d.abstract), t.cYou],
    [takeaways.length >= 3 && takeaways.length <= 5, t.cTakeaways],
    [outline.length >= 3, t.cOutline],
    [planned === 0 || planned <= duration, fmt(t.cTiming, { n: duration })],
    [avgSentence > 0 && avgSentence <= 25, t.cSentences],
    [buzz.length === 0, buzz.length ? fmt(t.cBuzzFound, { words: buzz.join(", ") }) : t.cBuzz],
    [Boolean(d.audience.trim()), t.cAudience],
  ];
  const passed = checks.filter(([ok]) => ok).length;

  const levelLabel = t[`l_${level}`];
  const formatLabel = `${t[`f_${format}`]} (${duration} min)`;
  const out = useMemo(() => {
    const num = (l: string[]) => l.map((x, i) => `${i + 1}. ${x}`);
    const bul = (l: string[]) => l.map((x) => `- ${x}`);
    if (exp === "md") {
      return [
        `# ${d.title.trim()}`,
        "",
        `**${t.format}:** ${formatLabel} · **${t.level}:** ${levelLabel}`,
        "",
        `## ${t.pitch}`,
        "",
        d.pitch.trim(),
        "",
        `## ${t.abstract}`,
        "",
        d.abstract.trim(),
        "",
        ...(outline.length ? [`## ${t.outline}`, "", ...num(outline), ""] : []),
        ...(takeaways.length ? [`## ${t.takeaways}`, "", ...bul(takeaways), ""] : []),
        ...(d.audience.trim() ? [`## ${t.audience}`, "", d.audience.trim(), ""] : []),
      ].join("\n");
    }
    const h = (s: string) => `${s.toUpperCase()}\n${"=".repeat([...s].length)}`;
    return [
      d.title.trim(),
      `${t.format}: ${formatLabel} | ${t.level}: ${levelLabel}`,
      "",
      h(t.pitch),
      d.pitch.trim(),
      "",
      h(t.abstract),
      d.abstract.trim(),
      "",
      ...(outline.length ? [h(t.outline), ...num(outline), ""] : []),
      ...(takeaways.length ? [h(t.takeaways), ...bul(takeaways), ""] : []),
      ...(d.audience.trim() ? [h(t.audience), d.audience.trim(), ""] : []),
    ].join("\n");
  }, [d, outline, takeaways, exp, t, formatLabel, levelLabel]);

  const counter = (n: number, max: number, unit: string, min = 0) => (
    <span className="block">
      <Meter n={n} max={max} min={min} />
      <span className={cn("mt-1 block tabular-nums", n > max ? "text-semantic-error" : "text-text-tertiary")}>
        {n} / {max} {unit}
      </span>
    </span>
  );

  const area = (key: keyof typeof EXAMPLE, label: string, rows: number, hint?: React.ReactNode) => (
    <Field label={label} htmlFor={`cfp-${key}`} hint={hint}>
      <textarea id={`cfp-${key}`} rows={rows} className="field resize-y" dir="auto" value={d[key]} onChange={(e) => p({ [key]: e.target.value })} />
    </Field>
  );

  return (
    <SplitLayout
      form={
        <>
          <Panel className="space-y-4">
            <Field label={t.title} htmlFor="cfp-title" hint={counter(chars(d.title), lim.title, t.chars)}>
              <input id="cfp-title" className="field" dir="auto" value={d.title} onChange={(e) => p({ title: e.target.value })} />
            </Field>
            <Chips label={t.format} value={format} onChange={setFormat} options={(Object.keys(FORMATS) as Format[]).map((f) => ({ value: f, label: <>{t[`f_${f}`]} <span className="opacity-70" dir="ltr">{FORMATS[f]} min</span></> }))} />
            <Chips label={t.level} value={level} onChange={setLevel} options={(["beginner", "intermediate", "advanced"] as Level[]).map((l) => ({ value: l, label: t[`l_${l}`] }))} />
            {area("pitch", t.pitch, 3, counter(chars(d.pitch), lim.pitch, t.chars))}
            {area("abstract", t.abstract, 8, <span>{counter(absWords, lim.absMax, t.words, lim.absMin)}<span className="text-text-tertiary">{fmt(t.charCount, { n: chars(d.abstract) })}</span></span>)}
          </Panel>
          <Panel className="space-y-4">
            {area("outline", t.outline, 5, t.outlineHint)}
            {area("takeaways", t.takeaways, 4, t.oneLine)}
            {area("audience", t.audience, 2)}
            <MoreOptions c={c} className="border-t border-border pt-3">
              <div className="grid w-full grid-cols-2 gap-4">
                <NumberField label={t.limTitle} value={lim.title} onChange={(v) => setLim({ ...lim, title: v ?? 80 })} min={10} max={500} suffix={t.chars} />
                <NumberField label={t.limPitch} value={lim.pitch} onChange={(v) => setLim({ ...lim, pitch: v ?? 300 })} min={50} max={2000} step={10} suffix={t.chars} />
                <NumberField label={t.limAbsMin} value={lim.absMin} onChange={(v) => setLim({ ...lim, absMin: v ?? 0 })} min={0} max={2000} step={10} suffix={t.words} />
                <NumberField label={t.limAbsMax} value={lim.absMax} onChange={(v) => setLim({ ...lim, absMax: v ?? 300 })} min={20} max={3000} step={10} suffix={t.words} />
              </div>
            </MoreOptions>
          </Panel>
        </>
      }
      result={
        <>
          <Panel className="space-y-4">
            <ScoreRing value={passed} total={checks.length} label={t.sChecks} tone={passed === checks.length ? "success" : passed >= checks.length - 2 ? "brand" : "warning"} />
            <SummaryLine
              items={[
                { value: absWords, label: t.sWords },
                { value: score ?? "-", label: `${t.sReadability} (${score == null ? t.needMore : score >= 60 ? t.rEasy : score >= 30 ? t.rOk : t.rHard})` },
                { value: `${planned}/${duration} min`, label: t.sPlanned, tone: planned > duration ? "error" : undefined },
              ]}
            />
          </Panel>
          <Panel>
            <h2 className="mb-3 text-sm font-semibold text-text-primary">{t.checklist}</h2>
            <ul className="space-y-2 text-sm">
              {[...checks].sort((a, b) => Number(a[0]) - Number(b[0])).map(([ok, label]) => (
                <li key={label} className="flex items-start gap-2">
                  {ok ? <CheckCircle size={17} className="mt-0.5 shrink-0 text-semantic-success" aria-label={t.ok} /> : <Circle size={17} className="mt-0.5 shrink-0 text-text-muted" aria-label={t.todo} />}
                  <span className={ok ? "text-text-secondary" : "text-text-primary"}>{label}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-text-tertiary">{t.englishNote}</p>
          </Panel>
          <div className="min-w-0">
            <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
              <LabeledSeg label={t.export} value={exp} onChange={setExp} options={[{ value: "md", label: "Markdown" }, { value: "txt", label: t.plain }]} />
              <div className="flex flex-wrap gap-1.5">
                <DownloadButton data={out} filename={exp === "md" ? "talk-proposal.md" : "talk-proposal.txt"} type={exp === "md" ? "text/markdown;charset=utf-8" : undefined} c={c} />
                <CopyButton text={out} c={c} variant="primary" />
              </div>
            </div>
            <textarea readOnly value={out} aria-label={t.export} dir="auto" rows={10} className="code-field bg-surface-section" />
          </div>
        </>
      }
    />
  );
}
