"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, ErrorText, Panel, PaneHeader, Segmented, copyText, fmt, type ToolProps } from "./kit";
import { randInt, shuffle } from "./_random/rng";
import { clampInt, joinWith } from "./_random-2/util";
import { EMOJI, EMOJI_CATS, type EmojiCat } from "./_random-2/emoji";

type Sep = "none" | "space" | "newline";

const codePoints = (e: string) =>
  [...e]
    .map((ch) => ch.codePointAt(0)!)
    .filter((cp) => cp !== 0xfe0f)
    .map((cp) => "U+" + cp.toString(16).toUpperCase())
    .join(" ");

export default function RandomEmojiGenerator({ t, c }: ToolProps) {
  const [cats, setCats] = useState<Set<EmojiCat>>(new Set(["smileys", "animals", "food"]));
  const [count, setCount] = useState<number | null>(5);
  const [repeat, setRepeat] = useState(false);
  const [codes, setCodes] = useState(false);
  const [sep, setSep] = useState<Sep>("space");
  const [list, setList] = useState<string[]>([]);
  const [copied, setCopied] = useState<number | null>(null);

  const pool = [...cats].flatMap((k) => EMOJI[k]);
  const run = useCallback(() => {
    const p = [...cats].flatMap((k) => EMOJI[k]);
    if (!p.length) return setList([]);
    const n = clampInt(count, 1, 200, 5);
    setList(repeat ? Array.from({ length: n }, () => p[randInt(p.length)]) : shuffle(p).slice(0, n));
  }, [cats, count, repeat]);
  useEffect(() => {
    run();
  }, [run]);

  const toggle = (k: EmojiCat) =>
    setCats((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const text = joinWith(list, sep);
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="label mb-0">{t.categories}</span>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setCats(new Set(EMOJI_CATS))}>
              {t.all}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCats(new Set())}>
              {t.none}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.categories}>
          {EMOJI_CATS.map((k) => {
            const on = cats.has(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(k)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                )}
              >
                <span aria-hidden="true">{EMOJI[k][0]}</span>
                {t[`cat_${k}`]}
                <span className="text-xs text-text-tertiary tabular-nums">{EMOJI[k].length}</span>
              </button>
            );
          })}
        </div>
      </Panel>
      <Controls>
        <div className="w-36">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={200} />
        </div>
        <Check label={t.repeat} v={repeat} set={setRepeat} />
        <Check label={t.showCodes} v={codes} set={setCodes} />
        <Segmented
          showLabel
          label={t.separator}
          value={sep}
          onChange={setSep}
          options={[
            { value: "space", label: t.sepSpace },
            { value: "none", label: t.sepNone },
            { value: "newline", label: t.sepLine },
          ]}
        />
        <Button variant="primary" className="gap-1.5" onClick={run} disabled={!pool.length}>
          <Shuffle size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      {!pool.length && <ErrorText msg={t.pickOne} />}
      {!repeat && clampInt(count, 1, 200, 5) > pool.length && pool.length > 0 && <p className="text-xs text-text-tertiary">{fmt(t.limited, { n: pool.length })}</p>}
      {list.length > 0 && (
        <Panel>
          <PaneHeader label={fmt(t.picked, { n: list.length })}>
            <CopyButton text={text} c={c} label={t.copyAll} />
          </PaneHeader>
          <p className="mb-3 text-xs text-text-tertiary">{t.tapToCopy}</p>
          <ul className="flex flex-wrap gap-2" aria-live="polite">
            {list.map((e, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => {
                    copyText(e);
                    setCopied(i);
                    setTimeout(() => setCopied((x) => (x === i ? null : x)), 1200);
                  }}
                  aria-label={fmt(t.copyOne, { e })}
                  className="flex min-w-16 flex-col items-center gap-1 rounded-xl border border-border bg-surface-section px-2 py-2 transition-colors hover:border-brand-primary focus-visible:shadow-focus focus-visible:outline-none"
                >
                  <span className="text-4xl leading-none">{e}</span>
                  {codes && (
                    <span className="font-mono text-[11px] text-text-tertiary" dir="ltr">
                      {codePoints(e)}
                    </span>
                  )}
                  <span className={cn("text-[11px] text-semantic-success", copied === i ? "visible" : "invisible")}>{c.copied}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
