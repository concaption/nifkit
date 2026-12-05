"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { CheckList, type CheckItem } from "./_outreach-2/Highlight";
import { SAMPLE_SUBJECTS } from "./_outreach-2/samples";
import { capsWords, countSpin, findSpam, parseSpin, spinAll, VAR_RE, varKey } from "./_outreach-2/text";

const SAMPLE_VALUES: Record<string, string> = { firstname: "Sarah", first: "Sarah", name: "Sarah", lastname: "Connor", company: "Cyberdyne", companyname: "Cyberdyne", city: "Leeds", title: "VP Ops" };
const EMOJI = /\p{Extended_Pictographic}/gu;

// Approximate characters shown before the subject is cut (system font, default list density).
const CUTS = [
  { id: "gmailMobile", n: 33 },
  { id: "iphone", n: 41 },
  { id: "outlookDesktop", n: 55 },
  { id: "gmailDesktop", n: 70 },
];

function grade(raw: string) {
  let variants = 1;
  let s = raw.trim();
  try {
    const nodes = parseSpin(s);
    variants = countSpin(nodes);
    s = spinAll(nodes, 1)[0] ?? s;
  } catch {}
  const vars = [...s.matchAll(VAR_RE)].map((m) => m[1]);
  const shown = s.replace(VAR_RE, (_, n: string, fb?: string) => SAMPLE_VALUES[varKey(n)] ?? fb ?? `[${n.trim()}]`);
  const chars = [...shown].length;
  const words = shown.split(/\s+/).filter(Boolean).length;
  const caps = capsWords(shown);
  const allTitle = words >= 3 && shown.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).every((w) => /^\p{Lu}/u.test(w));
  const bangs = (shown.match(/!/g) ?? []).length;
  const qs = (shown.match(/\?/g) ?? []).length;
  const emoji = (shown.match(EMOJI) ?? []).length;
  const spam = findSpam(shown);
  const fakeReply = /^(re|fwd?|fw)\s*:/i.test(shown);
  const numbers = /\d/.test(shown);
  return { shown, variants, vars, chars, words, caps, allTitle, bangs, qs, emoji, spam, fakeReply, numbers };
}

export default function SubjectLineTester({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE_SUBJECTS);
  const deferred = useDeferredValue(text);
  const lines = useMemo(() => deferred.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 50), [deferred]);

  const results = useMemo(
    () =>
      lines.map((line) => {
        const g = grade(line);
        const items: CheckItem[] = [
          { id: "len", label: t.cLength, value: fmt(t.lenVal, { chars: g.chars, words: g.words }), status: g.chars === 0 ? "fail" : g.chars <= 45 && g.words <= 7 ? "pass" : g.chars <= 60 ? "warn" : "fail", tip: g.chars > 45 ? t.tLength : undefined },
          { id: "caps", label: t.cCaps, value: g.caps.length ? g.caps.join(", ") : g.allTitle ? t.titleCase : t.ok, status: g.caps.length ? "fail" : g.allTitle ? "warn" : "pass", tip: g.caps.length ? t.tCaps : g.allTitle ? t.tTitle : undefined },
          { id: "punct", label: t.cPunct, value: `${g.bangs} ! / ${g.qs} ?`, status: g.bangs > 1 || g.qs > 1 ? "fail" : g.bangs === 1 ? "warn" : "pass", tip: g.bangs ? t.tBang : undefined },
          { id: "emoji", label: t.cEmoji, value: String(g.emoji), status: g.emoji === 0 ? "pass" : g.emoji === 1 ? "warn" : "fail", tip: g.emoji ? t.tEmoji : undefined },
          { id: "spam", label: t.cSpam, value: g.spam.length ? [...new Set(g.spam.map((x) => x.w))].join(", ") : "0", status: g.spam.length === 0 ? "pass" : g.spam.length === 1 ? "warn" : "fail", tip: g.spam.length ? t.tSpam : undefined },
          { id: "fake", label: t.cFake, value: g.fakeReply ? t.yes : t.no, status: g.fakeReply ? "fail" : "pass", tip: g.fakeReply ? t.tFake : undefined },
          { id: "pers", label: t.cPers, value: g.vars.length ? g.vars.join(", ") : t.no, status: g.vars.length ? "pass" : "info" },
        ];
        if (g.variants > 1) items.push({ id: "spin", label: t.cSpin, value: g.variants.toLocaleString(), status: "info" });
        const pts = items.reduce((s, x) => s + (x.status === "pass" ? 1 : x.status === "warn" ? 0.5 : x.status === "info" ? (x.id === "pers" ? 0.6 : 1) : 0), 0);
        const score = Math.round((pts / items.length) * 100);
        return { line, g, items, score };
      }),
    [lines, t],
  );
  const best = results.length > 1 ? results.reduce((a, b) => (b.score > a.score ? b : a)) : null;

  return (
    <div className="space-y-4">
      <div>
          <PaneHeader label={t.input} htmlFor="o2-subj">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="o2-subj" className="code-field min-h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} dir="auto" />
        <p className="mt-1 text-xs text-text-tertiary">
          {t.hint} {t.cutNote}
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {results.map((r, i) => (
          <Panel key={i} className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-words text-[15px] font-semibold text-text-primary" dir="auto">
                {r.g.shown}
              </p>
              <span className="flex shrink-0 items-center gap-2">
                {best === r && <Badge variant="success">{t.best}</Badge>}
                <span className="text-2xl font-semibold tabular-nums text-text-primary">{r.score}</span>
              </span>
            </div>
            <div className="space-y-1.5">
              {CUTS.map((cut) => {
                const chars = [...r.g.shown];
                const cutOff = chars.length > cut.n;
                return (
                  <div key={cut.id} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2 text-[13px]">
                    <span className="text-text-tertiary">{t[cut.id]}</span>
                    <span className="truncate rounded-lg border border-border bg-surface-section px-2 py-1" dir="auto">
                      <span className={cutOff ? "text-semantic-error" : "text-text-primary"}>{cutOff ? chars.slice(0, cut.n).join("").trimEnd() + "..." : r.g.shown}</span>
                    </span>
                  </div>
                );
              })}
            </div>
            <CheckList items={r.items} />
          </Panel>
        ))}
        {!results.length && <p className="text-sm text-text-tertiary">{t.empty}</p>}
      </div>
    </div>
  );
}
