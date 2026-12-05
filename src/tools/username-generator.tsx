"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check as CheckIcon, Copy, Shuffle } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, Panel, PaneHeader, copyText, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";
import { clampInt } from "./_random-2/util";
import { PLATFORMS, cleanKeywords, makeUsernames, type USep, type UStyle } from "./_random-2/username";

const STYLES: UStyle[] = ["cool", "cute", "gamer", "pro", "funny", "minimal"];

export default function UsernameGenerator({ t, c }: ToolProps) {
  const [keywords, setKeywords] = useState("luna, pixel");
  const [style, setStyle] = useState<UStyle>("cool");
  const [sep, setSep] = useState<USep>("none");
  const [numbers, setNumbers] = useState(false);
  const [platformId, setPlatformId] = useState("any");
  const [count, setCount] = useState<number | null>(24);
  const [list, setList] = useState<string[]>([]);
  const [copied, setCopied] = useState("");
  const platform = PLATFORMS.find((p) => p.id === platformId) ?? PLATFORMS[0];

  const run = useCallback(() => {
    setList(makeUsernames({ keywords, style, sep, numbers, platform, count: clampInt(count, 1, 100, 24) }, randInt));
  }, [keywords, style, sep, numbers, platform, count]);
  useEffect(() => {
    const id = setTimeout(run, 150);
    return () => clearTimeout(id);
  }, [run]);

  const noKw = keywords.trim() && !cleanKeywords(keywords).length;
  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-60 flex-1">
          <Input label={t.keywords} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder={t.keywordsPh} dir="ltr" />
        </div>
        <Select label={t.style} value={style} onChange={(v) => setStyle(v as UStyle)} containerClassName="w-44" options={STYLES.map((s) => ({ value: s, label: t[`s_${s}`] }))} />
        <Select
          label={t.platform}
          value={platformId}
          onChange={(v) => {
            setPlatformId(v);
            const p = PLATFORMS.find((x) => x.id === v)!;
            if (!p.seps.includes(sep)) setSep("none");
          }}
          containerClassName="w-44"
          options={PLATFORMS.map((p) => ({ value: p.id, label: t[`p_${p.id}`] }))}
        />
        <Select label={t.separator} value={sep} onChange={(v) => setSep(v as USep)} containerClassName="w-44" options={platform.seps.map((s) => ({ value: s, label: t[`sep_${s}`] }))} />
        <div className="w-32">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={100} />
        </div>
        <Check label={t.numbers} v={numbers} set={setNumbers} />
        <Button variant="primary" className="gap-1.5" onClick={run}>
          <Shuffle size={15} aria-hidden="true" />
          {t.more}
        </Button>
      </Controls>
      <p className="text-xs text-text-tertiary">{fmt(t.rules, { min: platform.min, max: platform.max })}</p>
      {noKw && <ErrorText msg={t.latinOnly} />}
      <Panel>
        <PaneHeader label={fmt(t.ideas, { n: list.length })}>
          <CopyButton text={list.join("\n")} c={c} label={t.copyAll} />
        </PaneHeader>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
          {list.map((u) => (
            <li key={u}>
              <button
                type="button"
                onClick={() => {
                  copyText(u);
                  setCopied(u);
                  setTimeout(() => setCopied((x) => (x === u ? "" : x)), 1200);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-section px-3 py-2 text-start transition-colors hover:border-brand-primary focus-visible:shadow-focus focus-visible:outline-none"
                aria-label={fmt(t.copyOne, { u })}
              >
                <span className="truncate font-medium text-text-primary" dir="ltr">
                  {u}
                </span>
                {copied === u ? <CheckIcon size={15} className="shrink-0 text-semantic-success" aria-hidden="true" /> : <Copy size={15} className="shrink-0 text-text-tertiary" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
