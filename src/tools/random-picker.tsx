"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Shuffle } from "@/components/icons";
import { Check, Controls, CopyButton, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { randInt, shuffle } from "./_utilities-2/num";

type Mode = "pick" | "shuffle" | "teams";

export default function RandomPicker({ t, c }: ToolProps) {
  const [text, setText] = useState("Alice\nBob\nCharlie\nDiana\nEthan\nFatima\nGeorge\nHana");
  const [mode, setMode] = useState<Mode>("pick");
  const [n, setN] = useState<number | null>(1);
  const [teams, setTeams] = useState<number | null>(2);
  const [dedupe, setDedupe] = useState(true);
  const [removeWinners, setRemoveWinners] = useState(false);
  const [result, setResult] = useState<string[][]>([]);
  const [rolling, setRolling] = useState<string | null>(null);
  const timer = useRef<number>(0);
  useEffect(() => () => clearInterval(timer.current), []);

  let items = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (dedupe) items = [...new Set(items)];

  const run = () => {
    if (!items.length) return;
    clearInterval(timer.current);
    if (mode === "pick") {
      const k = Math.max(1, Math.min(items.length, n ?? 1));
      const winners = shuffle(items).slice(0, k);
      // Short visual roll before revealing; the result is already decided.
      let ticks = 0;
      timer.current = window.setInterval(() => {
        setRolling(items[randInt(items.length)]);
        if (++ticks >= 14) {
          clearInterval(timer.current);
          setRolling(null);
          setResult([winners]);
          if (removeWinners) {
            const w = new Set(winners);
            setText(text.split(/\r?\n/).filter((l) => !w.has(l.trim())).join("\n"));
          }
        }
      }, 60);
    } else if (mode === "shuffle") setResult([shuffle(items)]);
    else {
      const g = Math.max(1, Math.min(items.length, teams ?? 2));
      const s = shuffle(items);
      const out: string[][] = Array.from({ length: g }, () => []);
      s.forEach((x, i) => out[i % g].push(x));
      setResult(out);
    }
  };

  const copy = result.length > 1 ? result.map((g, i) => `${fmt(t.team, { n: i + 1 })}\n${g.join("\n")}`).join("\n\n") : (result[0] ?? []).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented size="field"
            value={mode}
            onChange={(m) => (setMode(m), setResult([]))}
            label={t.mode}
            options={[
              { value: "pick", label: t.pick },
              { value: "shuffle", label: t.shuffle },
              { value: "teams", label: t.teams },
            ]}
          />
        </Field>
        {mode === "pick" && (
          <div className="w-32">
            <NumberField label={t.winners} value={n} onChange={setN} min={1} max={Math.max(1, items.length)} />
          </div>
        )}
        {mode === "teams" && (
          <div className="w-32">
            <NumberField label={t.groups} value={teams} onChange={setTeams} min={1} max={Math.max(1, items.length)} />
          </div>
        )}
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        {mode === "pick" && <Check label={t.remove} v={removeWinners} set={setRemoveWinners} />}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <Field label={fmt(t.entries, { n: items.length })} hint={t.entriesHint}>
            <textarea className="field min-h-72 resize-y" dir="auto" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && (e.preventDefault(), run())} aria-label={fmt(t.entries, { n: items.length })} />
          </Field>
        </Panel>
        <Panel className="flex flex-col gap-4 self-start lg:sticky lg:top-20">
          <Button variant="primary" size="lg" className="gap-2" disabled={!items.length || rolling !== null} onClick={run}>
            <Shuffle size={18} aria-hidden="true" />
            {mode === "pick" ? t.pickBtn : mode === "shuffle" ? t.shuffleBtn : t.teamsBtn}
          </Button>
          {rolling !== null ? (
            <p className="py-8 text-center text-3xl font-semibold text-text-muted" dir="auto" aria-live="off">
              {rolling}
            </p>
          ) : result.length > 0 ? (
            <div className="space-y-4" aria-live="polite">
              {result.map((g, gi) => (
                <div key={gi}>
                  {result.length > 1 && <p className="mb-1.5 text-sm font-medium text-text-secondary">{fmt(t.team, { n: gi + 1 })}</p>}
                  <ol className="space-y-1.5">
                    {g.map((x, i) => (
                      <li key={i} className={`flex items-center gap-3 rounded-xl border border-border px-3 py-2 ${mode === "pick" ? "bg-brand-primary-light text-lg font-semibold text-text-primary" : "text-sm text-text-primary"}`}>
                        <span className="w-6 shrink-0 text-end font-mono text-xs text-text-tertiary">{i + 1}</span>
                        <span className="min-w-0 break-words" dir="auto">
                          {x}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
              <div className="flex justify-end">
                <CopyButton text={copy} c={c} />
              </div>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-text-tertiary">{t.empty}</p>
          )}
        </Panel>
      </div>
      <p className="text-sm text-text-tertiary">{t.fair}</p>
    </div>
  );
}
