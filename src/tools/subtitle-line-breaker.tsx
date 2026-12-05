"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { SAMPLE_SRT, serialize, shortTime, stripTags, visibleLength, type Cue } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

/** Break words into exactly k lines, keeping lines under max and as even as possible; breaks after punctuation score better. */
function breakInto(words: string[], k: number, max: number, bottomHeavy: boolean): string[] | null {
  const n = words.length;
  if (k > n) return null;
  const len = words.map(visibleLength);
  const lineLen = (i: number, j: number) => len.slice(i, j).reduce((a, b) => a + b, 0) + (j - i - 1);
  const total = lineLen(0, n);
  const target = total / k;
  // best[i][l] = min cost to lay words[i..] on l lines
  const memo = new Map<string, { cost: number; cut: number }>();
  const solve = (i: number, l: number, row: number): { cost: number; cut: number } => {
    const key = `${i},${l}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let best = { cost: Infinity, cut: -1 };
    if (l === 1) {
      const L = lineLen(i, n);
      best = { cost: (L - target) ** 2 + (L > max ? 1e6 + (L - max) * 1e3 : 0), cut: n };
    } else {
      for (let j = i + 1; j <= n - (l - 1); j++) {
        const L = lineLen(i, j);
        if (L > max && j > i + 1) break;
        let cost = (L - target) ** 2 + (L > max ? 1e6 + (L - max) * 1e3 : 0);
        const last = words[j - 1];
        if (/[.,!?;:]$/.test(stripTags(last))) cost -= target * 2;
        // Do not end a line on a short function word.
        if (/^(a|an|the|of|to|and|or|in|on|at|for|with|my|your|his|her|I)$/i.test(stripTags(last))) cost += target * 1.5;
        if (bottomHeavy && L > lineLen(j, n) / (l - 1)) cost += 4;
        const rest = solve(j, l - 1, row + 1);
        if (cost + rest.cost < best.cost) best = { cost: cost + rest.cost, cut: j };
      }
    }
    memo.set(key, best);
    return best;
  };
  const out: string[] = [];
  let i = 0;
  for (let l = k; l >= 1; l--) {
    const { cut } = solve(i, l, k - l);
    if (cut < 0) return null;
    out.push(words.slice(i, cut).join(" "));
    i = cut;
  }
  return out;
}

function wrap(text: string, max: number, bottomHeavy: boolean): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const total = visibleLength(words.join(" "));
  if (total <= max) return [words.join(" ")];
  for (let k = Math.max(2, Math.ceil(total / max)); k <= words.length; k++) {
    const r = breakInto(words, k, max, bottomHeavy);
    if (r && r.every((l) => visibleLength(l) <= max)) return r;
  }
  return breakInto(words, Math.min(words.length, Math.ceil(total / max)), max, bottomHeavy) ?? [words.join(" ")];
}

type Issue = { n: number; start: number; cps: number; longest: number; lines: number; dur: number };

export default function SubtitleLineBreaker({ t, c }: ToolProps) {
  const sub = useSubText();
  const [maxChars, setMaxChars] = useState<number | null>(42);
  const [maxLines, setMaxLines] = useState<number | null>(2);
  const [maxCps, setMaxCps] = useState<number | null>(17);
  const [minDur, setMinDur] = useState<number | null>(0.833);
  const [splitLong, setSplitLong] = useState(true);
  const [keepDialog, setKeepDialog] = useState(true);
  const [bottomHeavy, setBottomHeavy] = useState(true);

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    const mc = Math.max(10, maxChars ?? 42),
      ml = Math.max(1, maxLines ?? 2);
    const out: Cue[] = [];
    let changed = 0,
      splitCount = 0;
    for (const q of p.cues) {
      const orig = q.text.split("\n");
      // Dialogue cues ("- Hi" / "- Hello") keep one speaker per line.
      const isDialog = keepDialog && orig.length > 1 && orig.filter((l) => /^\s*(<[^>]+>)*\s*-/.test(l)).length >= 2;
      const lines = isDialog ? orig.flatMap((l) => wrap(l, mc, bottomHeavy)) : wrap(orig.join(" "), mc, bottomHeavy);
      if (lines.length > ml && splitLong && !isDialog) {
        // Split into several cues, sharing the time by characters.
        const chunks: string[][] = [];
        for (let i = 0; i < lines.length; i += ml) chunks.push(lines.slice(i, i + ml));
        const sizes = chunks.map((ch) => visibleLength(ch.join(" ")));
        const sum = sizes.reduce((a, b) => a + b, 0) || 1;
        let s = q.start;
        chunks.forEach((ch, i) => {
          const e = i === chunks.length - 1 ? q.end : Math.round(s + ((q.end - q.start) * sizes[i]) / sum);
          out.push({ ...q, start: s, end: e, text: ch.join("\n") });
          s = e;
        });
        splitCount++;
        changed++;
        continue;
      }
      const text = lines.join("\n");
      if (text !== q.text) changed++;
      out.push({ ...q, text });
    }
    const issues: Issue[] = [];
    out.forEach((q, i) => {
      const dur = (q.end - q.start) / 1000;
      const chars = visibleLength(q.text.replace(/\n/g, " "));
      const cps = dur > 0 ? chars / dur : Infinity;
      const longest = Math.max(...q.text.split("\n").map(visibleLength));
      const lines = q.text.split("\n").length;
      if (cps > (maxCps ?? 17) || longest > mc || lines > ml || dur < (minDur ?? 0)) issues.push({ n: i + 1, start: q.start, cps, longest, lines, dur });
    });
    return { out: serialize(out, p.format, { ids: true, header: p.header, blocks: p.blocks }), f: p.format, changed, splitCount, issues, mc, ml, count: out.length };
  }, [sub.parsed, maxChars, maxLines, maxCps, minDur, splitLong, keepDialog, bottomHeavy]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-36">
          <NumberField label={t.maxChars} value={maxChars} onChange={setMaxChars} min={10} max={100} step={1} />
        </div>
        <div className="w-32">
          <NumberField label={t.maxLines} value={maxLines} onChange={setMaxLines} min={1} max={5} step={1} />
        </div>
        <div className="w-32">
          <NumberField label={t.maxCps} value={maxCps} onChange={setMaxCps} min={5} max={40} step={1} />
        </div>
        <div className="w-36">
          <NumberField label={t.minDur} value={minDur} onChange={setMinDur} min={0} max={10} step={0.1} suffix="s" />
        </div>
        <Check label={t.splitLong} v={splitLong} set={setSplitLong} />
        <Check label={t.keepDialog} v={keepDialog} set={setKeepDialog} />
        <Check label={t.bottomHeavy} v={bottomHeavy} set={setBottomHeavy} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="lb-in" />
        <SubOutput value={res?.out ?? ""} c={c} filename={outName(sub, "-rebalanced", res?.f ?? "srt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
      {res && (
        <>
          <Stats>
            <Stat label={t.statCues} value={res.count} />
            <Stat label={t.statChanged} value={res.changed} />
            <Stat label={t.statSplit} value={res.splitCount} />
            <Stat label={t.statIssues} value={res.issues.length} />
          </Stats>
          <div className="panel">
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t.issuesTitle}</h2>
            {res.issues.length === 0 ? (
              <p className="text-sm text-semantic-success">{t.noIssues}</p>
            ) : (
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-start text-xs text-text-tertiary">
                      <th className="py-1.5 pe-3 text-start font-medium">#</th>
                      <th className="py-1.5 pe-3 text-start font-medium">{t.colStart}</th>
                      <th className="py-1.5 pe-3 text-start font-medium">CPS</th>
                      <th className="py-1.5 pe-3 text-start font-medium">{t.colLongest}</th>
                      <th className="py-1.5 pe-3 text-start font-medium">{t.colLines}</th>
                      <th className="py-1.5 text-start font-medium">{t.colDuration}</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {res.issues.slice(0, 500).map((x) => {
                      const bad = "font-semibold text-semantic-error";
                      return (
                        <tr key={x.n} className="border-b border-border last:border-0">
                          <td className="py-1.5 pe-3">{x.n}</td>
                          <td className="py-1.5 pe-3" dir="ltr">
                            {shortTime(x.start)}
                          </td>
                          <td className={`py-1.5 pe-3 ${x.cps > (maxCps ?? 17) ? bad : ""}`}>{isFinite(x.cps) ? x.cps.toFixed(1) : "∞"}</td>
                          <td className={`py-1.5 pe-3 ${x.longest > res.mc ? bad : ""}`}>{x.longest}</td>
                          <td className={`py-1.5 pe-3 ${x.lines > res.ml ? bad : ""}`}>{x.lines}</td>
                          <td className={`py-1.5 ${x.dur < (minDur ?? 0) ? bad : ""}`}>{x.dur.toFixed(2)}s</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {res.issues.length > 500 && <p className="mt-2 text-xs text-text-tertiary">{fmt(t.moreIssues, { n: res.issues.length - 500 })}</p>}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
