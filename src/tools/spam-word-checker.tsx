"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CAT_ORDER, type SpamCat } from "./_outreach-2/data";
import { CatBadge, Highlighted, Meter } from "./_outreach-2/Highlight";
import { capsWords, findSpam, spamScore, wordCount } from "./_outreach-2/text";

const SAMPLE = `Subject: URGENT - Free trial ends today!!!

Dear friend,

Act now to get 100% guaranteed results. Our revolutionary lead generation solution will double your income with no risk and no obligation.

This is a limited time offer, so click here to claim your free gift and book a demo today. Don't miss out!`;

export default function SpamWordChecker({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const deferred = useDeferredValue(text);
  const r = useMemo(() => {
    const hits = findSpam(deferred);
    const score = spamScore(deferred, hits);
    const groups = new Map<SpamCat, Map<string, { n: number; alt?: string }>>();
    for (const h of hits) {
      const g = groups.get(h.cat) ?? new Map();
      const cur = g.get(h.w) ?? { n: 0, alt: h.alt };
      cur.n++;
      g.set(h.w, cur);
      groups.set(h.cat, g);
    }
    return { hits, score, groups, caps: capsWords(deferred), words: wordCount(deferred) };
  }, [deferred]);
  const catLabel = (k: SpamCat) => t[`cat_${k}`];
  const level = r.score.risk < 20 ? t.low : r.score.risk < 50 ? t.medium : t.high;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="o2-spam">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="o2-spam" className="code-field min-h-80" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} dir="auto" />
        </div>
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.highlighted} />
          <Highlighted text={deferred} hits={r.hits} catLabel={catLabel} />
          <div className="flex flex-wrap gap-1.5">
            {CAT_ORDER.map((k) => (
              <CatBadge key={k} cat={k}>
                {catLabel(k)}
              </CatBadge>
            ))}
          </div>
        </div>
      </div>
      <Meter value={r.score.risk} good={false} label={t.risk} sub={fmt(t.riskSub, { level })} />
      <Stats>
        <Stat label={t.words} value={r.words.toLocaleString()} />
        <Stat label={t.triggers} value={r.hits.length} />
        <Stat label={t.capsWords} value={r.caps.length} hint={r.caps.slice(0, 5).join(", ")} />
        <Stat label={t.exclaims} value={r.score.bangs} />
      </Stats>
      <Panel className="space-y-4">
        <p className="text-sm font-semibold text-text-primary">{t.found}</p>
        {r.hits.length === 0 && <p className="text-sm text-text-tertiary">{t.none}</p>}
        {CAT_ORDER.filter((k) => r.groups.has(k)).map((k) => (
          <div key={k} className="space-y-2">
            <div className="flex items-center gap-2">
              <CatBadge cat={k}>{catLabel(k)}</CatBadge>
              <span className="text-xs text-text-tertiary">{t[`why_${k}`]}</span>
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {[...r.groups.get(k)!.entries()].map(([w, v]) => (
                <li key={w} className="flex flex-wrap items-baseline gap-x-2 rounded-lg border border-border px-2.5 py-1.5 text-sm">
                  <span className="font-medium text-text-primary">{w}</span>
                  {v.n > 1 && <span className="text-xs text-text-tertiary">x{v.n}</span>}
                  <span className="text-text-tertiary">{v.alt ? fmt(t.tryInstead, { alt: v.alt }) : t.cut}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </Panel>
    </div>
  );
}
