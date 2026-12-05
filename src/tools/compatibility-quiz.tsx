"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Heart, Link as LinkIcon, RotateCcw, Share2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, Field, fmt, type ToolProps } from "./kit";
import { lines } from "./_party-sc/deck";
import { Progress } from "./_party-sc/quiz";

const VERSION = "1";
type Q = { q: string; opts: string[] };

/** "#v=1&n=Sam&a=0213..." -> creator name + answers, or null. */
function readHash(n: number): { name: string; a: number[] } | null {
  if (typeof window === "undefined") return null;
  const p = new URLSearchParams(window.location.hash.slice(1));
  const a = p.get("a") ?? "";
  if (p.get("v") !== VERSION || a.length !== n || !/^[0-3]+$/.test(a)) return null;
  return { name: (p.get("n") ?? "").slice(0, 40), a: [...a].map(Number) };
}

export default function CompatibilityQuiz({ t, c }: ToolProps) {
  const qs: Q[] = useMemo(
    () =>
      lines(t.questions)
        .map((l) => {
          const [q, ...opts] = l.split("|").map((s) => s.trim());
          return { q, opts: opts.filter(Boolean).slice(0, 4) };
        })
        .filter((x) => x.q && x.opts.length >= 2),
    [t.questions],
  );
  const [friend, setFriend] = useState<{ name: string; a: number[] } | null>(null);
  const [name, setName] = useState("");
  const [ans, setAns] = useState<(number | undefined)[]>([]);
  const [stage, setStage] = useState<"answer" | "link" | "result">("answer");
  const [err, setErr] = useState("");

  useEffect(() => {
    const read = () => {
      const f = readHash(qs.length);
      setFriend(f);
      setAns([]);
      setStage("answer");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [qs.length]);

  const answered = ans.filter((x) => x != null).length;
  const complete = answered === qs.length;
  const link = useMemo(() => {
    if (!complete || typeof window === "undefined") return "";
    const p = new URLSearchParams({ v: VERSION, n: name.trim(), a: ans.join("") });
    return `${window.location.origin}${window.location.pathname}#${p.toString()}`;
  }, [complete, name, ans]);
  const matches = friend ? qs.map((_, i) => friend.a[i] === ans[i]) : [];
  const pct = friend ? Math.round((matches.filter(Boolean).length / qs.length) * 100) : 0;
  const band = pct >= 85 ? 0 : pct >= 65 ? 1 : pct >= 45 ? 2 : pct >= 25 ? 3 : 4;

  const finish = () => {
    if (!complete) return setErr(fmt(t.missing, { n: qs.length - answered }));
    setErr("");
    if (friend) setStage("result");
    else {
      if (!name.trim()) return setErr(t.needName);
      setStage("link");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const restartOwn = () => {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setFriend(null);
    setAns([]);
    setStage("answer");
  };
  const share = async () => {
    const nav = navigator as Navigator;
    if (nav.share) {
      try {
        await nav.share({ title: t.shareTitle, text: fmt(t.shareMsg, { n: name.trim() }), url: link });
      } catch {
        /* cancelled */
      }
    }
  };

  if (stage === "link")
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-8 text-center shadow-xs">
          <LinkIcon size={28} aria-hidden="true" className="mx-auto text-brand-primary" />
          <div className="mt-3 text-xl font-semibold text-text-primary">{t.linkReady}</div>
          <p className="mx-auto mt-2 max-w-lg text-sm text-text-secondary">{t.linkHint}</p>
        </div>
        <div className="panel space-y-3">
          <input readOnly className="field font-mono text-xs" dir="ltr" value={link} aria-label={t.yourLink} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={link} c={c} size="md" variant="primary" label={t.copyLink} />
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button variant="secondary" className="gap-1.5" onClick={share}>
                <Share2 size={16} aria-hidden="true" />
                {t.share}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setStage("answer")}>
              {t.changeAnswers}
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{t.privacy}</p>
        </div>
      </div>
    );

  if (stage === "result" && friend)
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-10 text-center shadow-xs">
          <Heart size={28} aria-hidden="true" className="mx-auto text-brand-primary" />
          <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">{fmt(t.matchWith, { n: friend.name || t.yourFriend })}</div>
          <div className="mt-1 text-7xl font-bold tabular-nums text-brand-primary">{pct}%</div>
          <div className="mt-3 text-xl font-semibold text-text-primary">{t[`b${band}`]}</div>
          <p className="mt-2 text-sm text-text-secondary">{fmt(t.sameN, { s: matches.filter(Boolean).length, n: qs.length })}</p>
        </div>
        <div className="panel p-0">
          <ul className="divide-y divide-border text-sm">
            {qs.map((q, i) => (
              <li key={i} className="px-4 py-2.5">
                <div className="text-text-primary" dir="auto">
                  {i + 1}. {q.q}
                </div>
                <div className="mt-1 grid gap-1 text-xs sm:grid-cols-2">
                  <span className={cn(matches[i] ? "text-semantic-success" : "text-text-secondary")} dir="auto">
                    {fmt(t.you, { a: q.opts[ans[i]!] })}
                  </span>
                  <span className={cn(matches[i] ? "text-semantic-success" : "text-text-secondary")} dir="auto">
                    {fmt(t.them, { n: friend.name || t.yourFriend, a: q.opts[friend.a[i]] ?? "-" })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <CopyButton text={fmt(t.resultShare, { p: pct, n: friend.name || t.yourFriend })} c={c} size="md" />
          <Button variant="primary" className="gap-1.5" onClick={restartOwn}>
            <RotateCcw size={16} aria-hidden="true" />
            {t.makeOwn}
          </Button>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      {friend ? (
        <div className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-6 text-center">
          <div className="text-lg font-semibold text-text-primary">{fmt(t.invited, { n: friend.name || t.yourFriend })}</div>
          <p className="mt-1 text-sm text-text-secondary">{t.invitedHint}</p>
        </div>
      ) : (
        <div className="panel space-y-3">
          <p className="text-sm text-text-secondary">{t.intro}</p>
          <Field label={t.yourName} htmlFor="cq-name" className="w-full sm:w-72">
            <input id="cq-name" className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} dir="auto" autoComplete="given-name" />
          </Field>
        </div>
      )}
      <div className="sticky top-2 z-10 rounded-xl border border-border bg-surface-card/95 px-4 py-3 shadow-xs backdrop-blur">
        <Progress done={answered} total={qs.length} label={t.progress} />
      </div>
      <ol className="space-y-3">
        {qs.map((q, i) => (
          <li key={i} className="panel">
            <div className="mb-2.5 text-sm font-medium text-text-primary" id={`cq-${i}`} dir="auto">
              {i + 1}. {q.q}
            </div>
            <div role="radiogroup" aria-labelledby={`cq-${i}`} className="grid gap-2 sm:grid-cols-2">
              {q.opts.map((o, k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={ans[i] === k}
                  onClick={() => setAns((a) => {
                    const n = [...a];
                    n[i] = k;
                    return n;
                  })}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-start text-sm transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    ans[i] === k ? "border-brand-primary bg-brand-primary-light/50 text-text-primary" : "border-border bg-surface-section text-text-secondary hover:border-border-hover hover:text-text-primary",
                  )}
                  dir="auto"
                >
                  {o}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <ErrorText msg={err} />
      <div className="flex justify-center">
        <Button variant="primary" size="lg" className="gap-1.5" onClick={finish}>
          {friend ? <Heart size={16} aria-hidden="true" /> : <LinkIcon size={16} aria-hidden="true" />}
          {friend ? t.seeMatch : t.makeLink}
        </Button>
      </div>
      {friend && (
        <p className="text-center text-xs text-text-tertiary">
          <button type="button" className="underline hover:text-text-primary" onClick={restartOwn}>
            {t.startOwn}
          </button>
        </p>
      )}
    </div>
  );
}
