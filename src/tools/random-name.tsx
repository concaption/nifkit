"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Shuffle } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Panel, type ToolProps } from "./kit";
import { randInt } from "./_utilities-2/num";
import { ADJ, FEMALE, LAST, MALE, NOUN } from "./_utilities-2/names";

type Kind = "full" | "first" | "username" | "email";
type Gender = "any" | "female" | "male";

const pick = <T,>(a: T[]) => a[randInt(a.length)];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function one(kind: Kind, g: Gender, middle: boolean): { first: string; last: string; value: string } {
  const pool = g === "female" ? FEMALE : g === "male" ? MALE : randInt(2) ? FEMALE : MALE;
  const first = pick(pool);
  const last = pick(LAST);
  const mid = middle ? ` ${pick(pool)[0]}.` : "";
  if (kind === "first") return { first, last: "", value: first };
  if (kind === "full") return { first, last, value: `${first}${mid} ${last}` };
  const styles = [
    () => `${pick(ADJ)}_${pick(NOUN)}${randInt(100)}`,
    () => `${cap(pick(ADJ))}${cap(pick(NOUN))}`,
    () => `${first.toLowerCase()}.${last.toLowerCase()}`,
    () => `${first.toLowerCase()}${last[0].toLowerCase()}${randInt(1000)}`,
    () => `${first[0].toLowerCase()}${last.toLowerCase()}`,
  ];
  const user = pick(styles)();
  if (kind === "username") return { first, last, value: user };
  return { first, last, value: `${user.toLowerCase().replace(/[^a-z0-9._]/g, "")}@example.com` };
}

export default function RandomName({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("full");
  const [gender, setGender] = useState<Gender>("any");
  const [count, setCount] = useState<number | null>(10);
  const [middle, setMiddle] = useState(false);
  const [unique, setUnique] = useState(true);
  const [list, setList] = useState<{ first: string; last: string; value: string }[]>([]);
  const gen = () => {
    const n = Math.max(1, Math.min(1000, count ?? 10));
    const seen = new Set<string>();
    const out: typeof list = [];
    for (let tries = 0; out.length < n && tries < n * 50; tries++) {
      const x = one(kind, gender, middle);
      if (unique && seen.has(x.value)) continue;
      seen.add(x.value);
      out.push(x);
    }
    setList(out);
  };
  useEffect(gen, [kind, gender, count, middle, unique]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = list.map((x) => x.value).join("\n");
  const csv = "first_name,last_name,value\n" + list.map((x) => [x.first, x.last, x.value].map((v) => `"${v}"`).join(",")).join("\n");
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.kind}
          value={kind}
          onChange={(v) => setKind(v as Kind)}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-44"
          options={[
            { value: "full", label: t.full },
            { value: "first", label: t.first },
            { value: "username", label: t.username },
            { value: "email", label: t.email },
          ]}
        />
        <Select
          label={t.gender}
          value={gender}
          onChange={(v) => setGender(v as Gender)}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-36"
          options={[
            { value: "any", label: t.any },
            { value: "female", label: t.female },
            { value: "male", label: t.male },
          ]}
        />
        <div className="w-32">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} />
        </div>
        {kind === "full" && <Check label={t.middle} v={middle} set={setMiddle} />}
        <Check label={t.unique} v={unique} set={setUnique} />
        <Button variant="primary" className="gap-1.5" onClick={gen}>
          <Shuffle size={16} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <Panel>
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
          <DownloadButton data={csv} filename="random-names.csv" type="text/csv" c={c} label="CSV" />
          <DownloadButton data={text} filename="random-names.txt" c={c} label="TXT" />
          <CopyButton text={text} c={c} />
        </div>
        <ol className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((x, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="w-8 shrink-0 text-end font-mono text-text-muted">{i + 1}</span>
              <span className="min-w-0 break-all text-text-primary" dir="ltr">
                {x.value}
              </span>
            </li>
          ))}
        </ol>
      </Panel>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
