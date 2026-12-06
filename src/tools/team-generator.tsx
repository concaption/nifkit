"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Users } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, MoreOptions, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { shuffle } from "./_random/rng";

type Person = { name: string; skill: number | null; group: string };

/** "Name", "Name, 4", "Name, 4, Design" or tab-separated. */
function parse(text: string): Person[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const parts = l.split(/\s*[,\t;]\s*/);
      const name = parts[0];
      let skill: number | null = null;
      let group = "";
      for (const p of parts.slice(1)) {
        const n = Number(p);
        if (p !== "" && Number.isFinite(n) && skill === null) skill = n;
        else if (p) group = p;
      }
      return { name, skill, group };
    })
    .filter((p) => p.name);
}

function makeTeams(people: Person[], k: number, balanceSkill: boolean, spreadGroups: boolean): Person[][] {
  const teams: Person[][] = Array.from({ length: k }, () => []);
  const cap = Math.ceil(people.length / k);
  let order = shuffle(people);
  const freq = new Map<string, number>();
  for (const p of order) freq.set(p.group, (freq.get(p.group) ?? 0) + 1);
  // Strongest and biggest-group people are placed first so the greedy fill can even them out.
  order = order
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (spreadGroups && a.p.group !== b.p.group) {
        const fa = a.p.group ? freq.get(a.p.group)! : 0,
          fb = b.p.group ? freq.get(b.p.group)! : 0;
        if (fa !== fb) return fb - fa;
      }
      if (balanceSkill) return (b.p.skill ?? 0) - (a.p.skill ?? 0) || a.i - b.i;
      return a.i - b.i;
    })
    .map((x) => x.p);
  const sum = (tm: Person[]) => tm.reduce((s, p) => s + (p.skill ?? 0), 0);
  for (const p of order) {
    let best = -1;
    let bestKey: number[] = [];
    // Visit teams in random order so ties break randomly.
    for (const i of shuffle(teams.map((_, i) => i))) {
      const tm = teams[i];
      if (tm.length >= cap) continue;
      const key = [tm.length, spreadGroups && p.group ? tm.filter((q) => q.group === p.group).length : 0, balanceSkill ? sum(tm) : 0];
      // Size first keeps teams even; then group spread; then skill total.
      const d = key.findIndex((v, j) => v !== bestKey[j]);
      const better = best < 0 || (d >= 0 && key[d] < bestKey[d]);
      if (better) {
        best = i;
        bestKey = key;
      }
    }
    teams[best].push(p);
  }
  return teams;
}

export default function TeamGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState("Alice, 5\nBob, 3\nCharlie, 4\nDiana, 2\nEthan, 5\nFatima, 3\nGeorge, 1\nHana, 4\nIvan, 2\nJulia, 3");
  const [by, setBy] = useState<"count" | "size">("count");
  const [count, setCount] = useState<number | null>(2);
  const [size, setSize] = useState<number | null>(3);
  const [balance, setBalance] = useState(true);
  const [spread, setSpread] = useState(true);
  const [names, setNames] = useState("");
  const [teams, setTeams] = useState<Person[][]>([]);

  const people = parse(text);
  const hasSkill = people.some((p) => p.skill !== null);
  const hasGroup = people.some((p) => p.group);
  const k = Math.max(1, Math.min(people.length || 1, by === "count" ? count ?? 2 : Math.ceil(people.length / Math.max(1, size ?? 1))));
  const customNames = names
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const teamName = (i: number) => customNames[i] ?? fmt(t.team, { n: i + 1 });

  const run = () => {
    if (!people.length) return;
    setTeams(makeTeams(people, k, balance && hasSkill, spread && hasGroup));
  };

  const asText = teams.map((tm, i) => `${teamName(i)}\n${tm.map((p) => `- ${p.name}`).join("\n")}`).join("\n\n");
  const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const csv = [[t.colTeam, t.colName, t.colSkill, t.colGroup].map(csvCell).join(","), ...teams.flatMap((tm, i) => tm.map((p) => [teamName(i), p.name, p.skill ?? "", p.group].map((x) => csvCell(String(x))).join(",")))].join("\n");
  const totals = teams.map((tm) => tm.reduce((s, p) => s + (p.skill ?? 0), 0));
  const spreadGap = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.splitBy}>
          <Segmented size="field"
            value={by}
            onChange={setBy}
            label={t.splitBy}
            options={[
              { value: "count", label: t.byCount },
              { value: "size", label: t.bySize },
            ]}
          />
        </Field>
        <div className="w-36">
          {by === "count" ? (
            <NumberField label={t.teams} value={count} onChange={setCount} min={1} max={Math.max(1, people.length)} />
          ) : (
            <NumberField label={t.perTeam} value={size} onChange={setSize} min={1} max={Math.max(1, people.length)} />
          )}
        </div>
        <Check label={t.balanceSkill} v={balance} set={setBalance} disabled={!hasSkill} />
        <Check label={t.spreadGroups} v={spread} set={setSpread} disabled={!hasGroup} />
        <MoreOptions c={c} className="w-full">
          <Field label={t.teamNames} hint={t.teamNamesHint} className="w-full">
            <textarea className="field min-h-24 resize-y" dir="auto" value={names} onChange={(e) => setNames(e.target.value)} placeholder={t.teamNamesPlaceholder} aria-label={t.teamNames} />
          </Field>
        </MoreOptions>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel>
          <Field label={fmt(t.people, { n: people.length })} hint={t.peopleHint}>
            <textarea
              className="field min-h-80 resize-y"
              dir="auto"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && (e.preventDefault(), run())}
              aria-label={fmt(t.people, { n: people.length })}
            />
          </Field>
        </Panel>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="lg" className="gap-2" onClick={run} disabled={!people.length}>
              <Users size={18} aria-hidden="true" />
              {teams.length ? t.regenerate : fmt(t.make, { n: k })}
            </Button>
            {teams.length > 0 && (
              <>
                <CopyButton text={asText} c={c} />
                <DownloadButton data={csv} filename="teams.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
              </>
            )}
          </div>
          {teams.length > 0 ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
                {teams.map((tm, i) => (
                  <Panel key={i} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-semibold text-text-primary" dir="auto">
                        {teamName(i)}
                      </p>
                      <span className="text-xs text-text-tertiary">
                        {fmt(t.members, { n: tm.length })}
                        {hasSkill && ` · ${fmt(t.skillTotal, { n: +totals[i].toFixed(2) })}`}
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {tm.map((p, j) => (
                        <li key={j} className="flex items-center justify-between gap-2 rounded-lg bg-surface-section px-2.5 py-1.5 text-sm text-text-primary">
                          <span className="min-w-0 truncate" dir="auto">
                            {p.name}
                          </span>
                          <span className="flex shrink-0 gap-1.5 text-xs text-text-tertiary">
                            {p.group && <span dir="auto">{p.group}</span>}
                            {p.skill !== null && <span className="tabular-nums">{p.skill}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                ))}
              </div>
              {hasSkill && <p className="text-sm text-text-secondary">{fmt(t.gap, { n: +spreadGap.toFixed(2) })}</p>}
            </>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-text-tertiary">{t.empty}</p>
          )}
        </div>
      </div>
    </div>
  );
}
