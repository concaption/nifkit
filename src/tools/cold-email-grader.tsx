"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CheckList, Highlighted, Meter, type CheckItem } from "./_outreach-2/Highlight";
import { SAMPLE_EMAIL } from "./_outreach-2/samples";
import { capsWords, findSpam, readability, wordCount, type SpamHit } from "./_outreach-2/text";

type S = CheckItem["status"];
const band = (v: number, pass: (v: number) => boolean, warn: (v: number) => boolean): S => (pass(v) ? "pass" : warn(v) ? "warn" : "fail");

const CTA = /\b(worth a|open to|interested|make sense|would you|are you|can we|could we|shall we|happy to|let me know|reply|chat|call|look next week|15 minutes|quick call|book|schedule|calendar|grab time|thoughts\?)/i;
const BAD_OPENERS = /^(hi[^\n]*\n+)?\s*(i hope (this|you)|hope (this|you)|my name is|i am reaching out|i'm reaching out|i wanted to (reach|introduce)|allow me to introduce|i am writing|i'm writing|just wanted to|let me introduce|we are a|we're a)/i;

function analyse(subject: string, body: string) {
  const words = wordCount(body);
  const read = readability(body);
  const you = (body.match(/\b(you|your|you're|yours|yourself|you've|you'll)\b/gi) ?? []).length;
  const me = (body.match(/\b(i|me|my|we|our|us|i'm|we're|i've|we've|mine|ours)\b/gi) ?? []).length;
  const questions = (body.match(/\?/g) ?? []).length;
  const links = (body.match(/https?:\/\/\S+|www\.\S+|<a\s/gi) ?? []).length;
  const images = (body.match(/<img\b|!\[[^\]]*\]\(|\[image[^\]]*\]/gi) ?? []).length;
  const vars = new Set((`${subject}\n${body}`.match(/\{\{[^{}]+\}\}|\{[a-z_ ]+\}|\[(first ?name|company|name|title|city)\]/gi) ?? []).map((v) => v.toLowerCase().replace(/\|.*$/, "")));
  const spam: SpamHit[] = findSpam(`${subject}\n${body}`);
  const paras = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const longestPara = Math.max(0, ...paras.map((p) => (p.match(/[^.!?]+[.!?]+/g) ?? [p]).length));
  const mobileLines = paras.reduce((s, p) => s + p.split("\n").reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 38)), 0), 0) + Math.max(0, paras.length - 1);
  const tail = paras.slice(-3).join("\n");
  const asks = (tail.match(/\?/g) ?? []).length + (CTA.test(tail) && !/\?/.test(tail) ? 1 : 0);
  const calendar = /calendly\.com|cal\.com|hubspot\.com\/meetings|savvycal/i.test(body);
  const caps = capsWords(`${subject} ${body}`).length;
  const bangs = (`${subject} ${body}`.match(/!/g) ?? []).length;
  const subjWords = subject.trim() ? subject.trim().split(/\s+/).length : 0;
  const opener = BAD_OPENERS.test(body.trim());
  return { words, read, you, me, questions, links, images, vars, spam, longestPara, mobileLines, asks, calendar, caps, bangs, subjWords, subjLen: [...subject.trim()].length, opener };
}

export default function ColdEmailGrader({ t, c }: ToolProps) {
  const [subject, setSubject] = useState("quick question about {{company}}");
  const [body, setBody] = useState(SAMPLE_EMAIL);
  const dSubject = useDeferredValue(subject);
  const dBody = useDeferredValue(body);
  const a = useMemo(() => analyse(dSubject, dBody), [dSubject, dBody]);

  const items: CheckItem[] = useMemo(() => {
    const ratio = a.me ? a.you / a.me : a.you ? 9 : 0;
    const list: (CheckItem & { w: number })[] = [
      { id: "length", w: 2, label: t.cLength, value: fmt(t.nWords, { n: a.words }), status: band(a.words, (v) => v >= 50 && v <= 125, (v) => v >= 25 && v <= 175), tip: a.words > 125 ? t.tLengthLong : t.tLengthShort },
      { id: "read", w: 2, label: t.cRead, value: fmt(t.grade, { n: a.read.grade }), status: band(a.read.grade, (v) => v <= 6, (v) => v <= 9), tip: t.tRead },
      { id: "you", w: 2, label: t.cYou, value: `${a.you} : ${a.me}`, status: a.you === 0 && a.me === 0 ? "warn" : band(ratio, (v) => v >= 1, (v) => v >= 0.5), tip: t.tYou },
      { id: "opener", w: 1.5, label: t.cOpener, value: a.opener ? t.weak : t.ok, status: a.opener ? "fail" : "pass", tip: t.tOpener },
      { id: "cta", w: 2, label: t.cCta, value: fmt(t.nAsks, { n: a.asks }), status: a.asks === 1 ? "pass" : a.asks === 2 ? "warn" : "fail", tip: a.asks === 0 ? t.tCtaNone : t.tCtaMany },
      { id: "questions", w: 1, label: t.cQuestions, value: String(a.questions), status: band(a.questions, (v) => v >= 1 && v <= 2, (v) => v <= 3), tip: t.tQuestions },
      { id: "personal", w: 1.5, label: t.cPersonal, value: fmt(t.nVars, { n: a.vars.size }), status: band(a.vars.size, (v) => v >= 2, (v) => v >= 1), tip: t.tPersonal },
      { id: "spam", w: 1.5, label: t.cSpam, value: String(a.spam.length), status: band(a.spam.length, (v) => v === 0, (v) => v <= 2), tip: a.spam.length ? fmt(t.tSpam, { words: [...new Set(a.spam.map((s) => s.w))].slice(0, 6).join(", ") }) : undefined },
      { id: "links", w: 1, label: t.cLinks, value: String(a.links), status: band(a.links, (v) => v <= 1, (v) => v <= 2), tip: a.calendar ? t.tCalendar : t.tLinks },
      { id: "images", w: 1, label: t.cImages, value: String(a.images), status: a.images ? "fail" : "pass", tip: t.tImages },
      { id: "mobile", w: 1, label: t.cMobile, value: fmt(t.nLines, { n: a.mobileLines }), status: band(a.mobileLines, (v) => v <= 16, (v) => v <= 24), tip: t.tMobile },
      { id: "paras", w: 1, label: t.cParas, value: fmt(t.nSentences, { n: a.longestPara }), status: band(a.longestPara, (v) => v <= 3, (v) => v <= 4), tip: t.tParas },
      { id: "shout", w: 1, label: t.cShout, value: `${a.caps} / ${a.bangs}`, status: a.caps === 0 && a.bangs === 0 ? "pass" : a.caps <= 1 && a.bangs <= 1 ? "warn" : "fail", tip: t.tShout },
      { id: "subject", w: 1.5, label: t.cSubject, value: fmt(t.subjVal, { words: a.subjWords, chars: a.subjLen }), status: a.subjWords === 0 ? "fail" : band(a.subjWords, (v) => v <= 6 && a.subjLen <= 50, (v) => v <= 9), tip: t.tSubject },
    ];
    return list;
  }, [a, t]);

  const score = useMemo(() => {
    const ws = items as (CheckItem & { w: number })[];
    const total = ws.reduce((s, x) => s + x.w, 0);
    const got = ws.reduce((s, x) => s + x.w * (x.status === "pass" ? 1 : x.status === "warn" ? 0.5 : 0), 0);
    return Math.round((got / total) * 100);
  }, [items]);
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 55 ? "D" : "F";
  const tips = items.filter((x) => x.status !== "pass" && x.tip);
  const passed = items.filter((x) => x.status === "pass");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Input label={t.subject} value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" />
          <div>
            <PaneHeader label={t.body} htmlFor="o2-body">
              <Button size="sm" variant="ghost" disabled={!body} onClick={() => setBody("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="o2-body" className="code-field min-h-80" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.placeholder} dir="auto" />
          </div>
          {a.spam.length > 0 && <Highlighted text={dBody} hits={findSpam(dBody)} catLabel={() => t.cSpam} />}
        </Panel>
        <div className="min-w-0 space-y-4">
          <Meter value={score} label={t.score} sub={fmt(t.gradeLine, { grade, pass: passed.length, total: items.length })} />
          <Stats className="lg:grid-cols-3">
            <Stat label={t.words} value={a.words} />
            <Stat label={t.readEase} value={a.read.ease} hint={t.readEaseHint} />
            <Stat label={t.readTime} value={fmt(t.secs, { n: Math.max(5, Math.round((a.words / 230) * 60)) })} />
          </Stats>
          {tips.length > 0 && (
            <Panel className="space-y-2">
              <p className="text-sm font-semibold text-text-primary">{t.fixFirst}</p>
              <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
                {tips.slice(0, 5).map((x) => (
                  <li key={x.id}>{x.tip}</li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
      <Panel>
        <p className="mb-3 text-sm font-semibold text-text-primary">{t.allChecks}</p>
        <CheckList items={items} />
      </Panel>
    </div>
  );
}
