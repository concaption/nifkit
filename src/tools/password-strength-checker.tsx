"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { estimate, humanTime, SCENARIOS, weaknesses } from "./_security-2/password";

const COLORS = ["bg-semantic-error", "bg-semantic-error", "bg-semantic-warning", "bg-semantic-success", "bg-semantic-success"];

export default function PasswordStrengthChecker({ t }: ToolProps) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const d = useDeferredValue(pw);
  const e = useMemo(() => estimate(d), [d]);
  const weak = useMemo(() => (d ? weaknesses(d, e) : []), [d, e]);
  const units = { instant: t.instant, forever: t.forever, seconds: t.seconds, minutes: t.minutes, hours: t.hours, days: t.days, months: t.months, years: t.years, centuries: t.centuries };
  const scoreLabel = [t.s0, t.s1, t.s2, t.s3, t.s4][e.score];

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <label className="label" htmlFor="pw-in">
          {t.password}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="pw-in"
            className="field font-mono text-base"
            type={show ? "text" : "password"}
            value={pw}
            onChange={(ev) => setPw(ev.target.value)}
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            placeholder={t.placeholder}
          />
          <IconButton label={show ? t.hide : t.show} onClick={() => setShow(!show)} variant="secondary">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </IconButton>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={cn("h-2 flex-1 rounded-full", d && i <= e.score ? COLORS[e.score] : "bg-surface-section")} />
          ))}
        </div>
        <p className="text-sm font-medium text-text-primary" aria-live="polite">
          {d ? scoreLabel : t.empty}
        </p>
      </Panel>
      {d && (
        <>
          <Stats>
            <Stat label={t.score} value={`${e.score} / 4`} />
            <Stat label={t.guesses} value={<span dir="ltr">10^{e.log10.toFixed(1)}</span>} />
            <Stat label={t.entropy} value={fmt(t.bitsN, { n: e.bits.toFixed(1) })} hint={fmt(t.naive, { n: e.charsetBits.toFixed(0) })} />
            <Stat label={t.length} value={[...d].length} />
          </Stats>
          <Panel>
            <h2 className="mb-3 text-base font-semibold text-text-primary">{t.crackTimes}</h2>
            <div className="divide-y divide-border">
              {SCENARIOS.map((s) => (
                <div key={s.key} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <div>
                    <p className="text-sm text-text-primary">{t[`sc_${s.key}`]}</p>
                    <p className="text-xs text-text-tertiary">{t[`sch_${s.key}`]}</p>
                  </div>
                  <span className="font-semibold tabular-nums text-text-primary">{humanTime(e.guesses / 2 / s.rate, units)}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.avgNote}</p>
          </Panel>
          <Panel>
            <h2 className="mb-3 text-base font-semibold text-text-primary">{t.patterns}</h2>
            <div className="flex flex-wrap gap-2" dir="ltr">
              {e.sequence.map((m, i) => (
                <span key={i} className="inline-flex flex-col rounded-xl border border-border px-2.5 py-1.5">
                  <span className="font-mono text-sm text-text-primary">{show ? m.token : "•".repeat([...m.token].length)}</span>
                  <span className="text-[11px] text-text-tertiary">
                    {t[`k_${m.kind}`]} · 10^{Math.log10(Math.max(m.guesses, 1)).toFixed(1)}
                  </span>
                </span>
              ))}
            </div>
          </Panel>
          {weak.length > 0 && (
            <Panel>
              <h2 className="mb-3 text-base font-semibold text-text-primary">{t.issues}</h2>
              <ul className="space-y-2">
                {weak.map((w) => (
                  <li key={w} className="flex gap-2 text-sm text-text-primary">
                    <Badge variant={["common", "short", "digits"].includes(w) ? "error" : "warning"}>{t[`wl_${w}`]}</Badge>
                    <span className="text-text-secondary">{t[`w_${w}`]}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
