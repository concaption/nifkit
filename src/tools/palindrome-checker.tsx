"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, Panel, Segmented, type ToolProps } from "./kit";
import { graphemeList, isPalindrome, longestPalindromeIn, normalizeForPalindrome } from "./_text-3/logic";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";

const SAMPLE = "A man, a plan, a canal: Panama\nWas it a car or a cat I saw?\nNever odd or even\n12321\nHello world\nMy level racecar kayak story";

export default function PalindromeChecker({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [scope, setScope] = useState<"lines" | "whole">("lines");
  const [ignoreCase, setIC] = useState(true);
  const [lettersOnly, setLO] = useState(true);
  const [ignoreAccents, setIA] = useState(true);
  const text = useDeferredValue(s);
  const o = { ignoreCase, ignoreAccents, lettersOnly };
  const r = useMemo(() => {
    const units = scope === "lines" ? text.split(/\r?\n/).filter((l) => l.trim()) : text.trim() ? [text] : [];
    const rows = units.slice(0, 2000).map((u) => {
      const norm = normalizeForPalindrome(u, o);
      return { u, norm, yes: isPalindrome(norm) };
    });
    const words = new Map<string, number>();
    for (const w of text.match(/[\p{L}\p{N}]+/gu) ?? []) {
      const n = normalizeForPalindrome(w, { ignoreCase, ignoreAccents, lettersOnly: true });
      if (graphemeList(n).length >= 3 && isPalindrome(n)) words.set(w.toLocaleLowerCase(), (words.get(w.toLocaleLowerCase()) ?? 0) + 1);
    }
    const longest = text.length <= 200_000 ? longestPalindromeIn(text, { ignoreCase, ignoreAccents }) : "";
    return { rows, words: [...words.entries()].sort((a, b) => b[0].length - a[0].length), longest };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, scope, ignoreCase, lettersOnly, ignoreAccents]);
  const yes = r.rows.filter((x) => x.yes).length;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.check} showLabel value={scope} onChange={setScope} options={[{ value: "lines", label: t.eachLine }, { value: "whole", label: t.wholeText }]} />
        <Check label={t.ignoreCase} v={ignoreCase} set={setIC} />
        <Check label={t.lettersOnly} v={lettersOnly} set={setLO} />
        <Check label={t.ignoreAccents} v={ignoreAccents} set={setIA} />
      </Controls>
      <MiniStats items={[[t.checked, r.rows.length.toLocaleString()], [t.palindromes, yes.toLocaleString()], [t.longest, r.longest ? graphemeList(normalizeForPalindrome(r.longest, { ignoreCase, ignoreAccents, lettersOnly: true })).length.toLocaleString() : "0", t.chars]]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput value={s} set={setS} c={c} openLabel={t.openFile} example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} className="min-h-56" />
        <Panel className="min-w-0 space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.results}</h2>
          {!r.rows.length && <p className="text-sm text-text-tertiary">{t.empty}</p>}
          <ul className="max-h-80 space-y-2 overflow-auto" aria-live="polite">
            {r.rows.map((x, i) => (
              <li key={i} className="rounded-xl border border-border p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span dir="auto" className="min-w-0 break-words text-sm text-text-primary">
                    {x.u.length > 300 ? x.u.slice(0, 300) + "..." : x.u}
                  </span>
                  <Badge variant={x.yes ? "success" : "default"}>{x.yes ? t.yes : t.no}</Badge>
                </div>
                <p dir="auto" className="mt-1 break-all font-mono text-xs text-text-tertiary">
                  {t.compared}: {x.norm.length > 120 ? x.norm.slice(0, 120) + "..." : x.norm || "-"}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="min-w-0">
          <h2 className="text-sm font-medium text-text-primary">{t.longestTitle}</h2>
          <p dir="auto" className="mt-2 break-words text-lg font-semibold text-text-primary">{r.longest || <span className="text-sm font-normal text-text-tertiary">{t.none}</span>}</p>
          <p className="mt-1 text-xs text-text-tertiary">{t.longestHint}</p>
        </Panel>
        <Panel className="min-w-0">
          <h2 className="text-sm font-medium text-text-primary">{t.wordsTitle}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {r.words.length ? r.words.slice(0, 200).map(([w, n]) => <Badge key={w} variant="default">{n > 1 ? `${w} x${n}` : w}</Badge>) : <span className="text-sm text-text-tertiary">{t.none}</span>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
