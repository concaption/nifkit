"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, ChipGroup, Controls, CopyButton, DownloadButton, MoreOptions, PaneHeader, Segmented, TextInput, fmt, useUrlState, type ToolProps } from "./kit";
import { compareLists, splitList, type ListOpts } from "./_tk-dev/text";

type Bucket = "onlyA" | "onlyB" | "both" | "either";
const BUCKETS: Bucket[] = ["onlyA", "onlyB", "both", "either"];

const SAMPLE_A = `alice@example.com
bob@example.com
Carol@Example.com
dave@example.com
erin@example.com`;
const SAMPLE_B = `carol@example.com
dave@example.com
frank@example.com
bob@example.com
grace@example.com`;

export default function CompareLists({ t, c }: ToolProps) {
  const [a, setA] = useState(SAMPLE_A);
  const [b, setB] = useState(SAMPLE_B);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [trim, setTrim] = useState(true);
  const [skipEmpty, setSkipEmpty] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [sort, setSort] = useState<ListOpts["sort"]>("none");
  const [comma, setComma] = useState(false);
  const [view, setView] = useState<Bucket>("onlyA");
  useUrlState({
    view: {
      value: view,
      set: (v) => {
        if ((BUCKETS as string[]).includes(v)) setView(v as Bucket);
      },
      default: "onlyA",
    },
    case: { value: ignoreCase, set: setIgnoreCase, default: true },
  });

  const [deferred, setDeferred] = useState({ a, b });
  useEffect(() => {
    if (a.length + b.length < 300_000) return setDeferred({ a, b });
    const id = setTimeout(() => setDeferred({ a, b }), 300);
    return () => clearTimeout(id);
  }, [a, b]);

  const r = useMemo(
    () => compareLists(splitList(deferred.a, comma ? "comma" : "lines"), splitList(deferred.b, comma ? "comma" : "lines"), { ignoreCase, trim, skipEmpty, dedupe, sort }),
    [deferred, ignoreCase, trim, skipEmpty, dedupe, sort, comma],
  );
  const label: Record<Bucket, string> = { onlyA: t.onlyA, onlyB: t.onlyB, both: t.both, either: t.either };
  const hint: Record<Bucket, string> = { onlyA: t.onlyAHint, onlyB: t.onlyBHint, both: t.bothHint, either: t.eitherHint };
  const items = r[view];
  const text = items.join(comma ? ", " : "\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        <Segmented
          label={t.sort}
          showLabel
          value={sort}
          onChange={setSort}
          options={[
            { value: "none", label: t.sortNone },
            { value: "az", label: "A-Z" },
            { value: "za", label: "Z-A" },
          ]}
        />
        <MoreOptions c={c} className="basis-full">
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.skipEmpty} v={skipEmpty} set={setSkipEmpty} />
          <Check label={t.comma} v={comma} set={setComma} />
        </MoreOptions>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <TextInput id="cl-a" value={a} set={setA} c={c} label={fmt(t.listA, { n: r.countA.toLocaleString() })} mono example={SAMPLE_A} />
        </div>
        <div className="min-w-0">
          <TextInput id="cl-b" value={b} set={setB} c={c} label={fmt(t.listB, { n: r.countB.toLocaleString() })} mono example={SAMPLE_B} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5"
          onClick={() => {
            setA(b);
            setB(a);
          }}
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
        {(r.dupA > 0 || r.dupB > 0) && <span className="text-xs text-text-tertiary">{fmt(t.dupes, { a: r.dupA, b: r.dupB })}</span>}
      </div>

      <div className="panel space-y-3">
        <ChipGroup
          label={t.show}
          value={view}
          onChange={setView}
          options={BUCKETS.map((k) => ({ value: k, label: `${label[k]} (${r[k].length.toLocaleString()})`, title: hint[k] }))}
        />
        <p className="text-[13px] text-text-secondary" aria-live="polite">
          {fmt(t.result, { n: items.length.toLocaleString(), what: hint[view] })}
        </p>
        <div className="min-w-0">
          <PaneHeader label={label[view]} htmlFor="cl-out">
            <DownloadButton data={text} filename={`${view}.txt`} c={c} />
            <CopyButton text={text} c={c} variant="primary" />
          </PaneHeader>
          <textarea id="cl-out" readOnly value={text} className="code-field bg-surface-section" spellCheck={false} dir="auto" placeholder={t.emptyBucket} />
        </div>
      </div>
    </div>
  );
}
