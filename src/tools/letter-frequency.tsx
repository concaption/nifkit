"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, DownloadButton, CopyButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { ENGLISH_FREQ, bestCaesarShift, caesar, chiEnglish, indexOfCoincidence, letterCounts } from "./_text-3/logic";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";

const SAMPLE = "Wkh txlfn eurzq ira mxpsv ryhu wkh odcb grj. Iuhtxhqfb dqdobvlv lv wkh rogvw zdb wr euhdn d vxevwlwxwlrq flskhu, ehfdxvh hyhub ohwwhu nhhsv lwv vkduh ri wkh whaw.";

export default function LetterFrequency({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [latin, setLatin] = useState(true);
  const [caseSensitive, setCS] = useState(false);
  const [sort, setSort] = useState<"alpha" | "count">("alpha");
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const counts = letterCounts(text, latin, caseSensitive);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const az = latin ? letterCounts(text, true, false) : counts;
    let rows = [...counts.entries()].map(([ch, n]) => ({ ch, n, pct: total ? (n / total) * 100 : 0, en: ENGLISH_FREQ[ch.toLowerCase()] }));
    if (latin && !caseSensitive) for (const ch of Object.keys(ENGLISH_FREQ)) if (!counts.has(ch)) rows.push({ ch, n: 0, pct: 0, en: ENGLISH_FREQ[ch] });
    rows = rows.sort(sort === "count" ? (a, b) => b.n - a.n || a.ch.localeCompare(b.ch) : (a, b) => a.ch.localeCompare(b.ch));
    const shift = latin ? bestCaesarShift(az) : null;
    return { rows, total, distinct: counts.size, ic: indexOfCoincidence(az), chi: latin ? chiEnglish(az) : null, shift };
  }, [text, latin, caseSensitive, sort]);
  const max = Math.max(1, ...r.rows.map((x) => Math.max(x.pct, x.en ?? 0)));
  const csv = "letter,count,percent,english_percent\n" + r.rows.map((x) => `${x.ch},${x.n},${x.pct.toFixed(3)},${x.en ?? ""}`).join("\n");
  const decoded = r.shift && r.shift.shift ? caesar(text, r.shift.shift) : "";
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.latinOnly} v={latin} set={setLatin} />
        <Check label={t.caseSensitive} v={caseSensitive} set={setCS} />
        <Segmented label={t.sort} showLabel value={sort} onChange={setSort} options={[{ value: "alpha", label: t.sortAlpha }, { value: "count", label: t.sortCount }]} />
      </Controls>
      <MiniStats
        items={[
          [t.letters, r.total.toLocaleString()],
          [t.distinct, r.distinct.toLocaleString()],
          [t.ic, r.ic.toFixed(4)],
          [t.chi, r.chi === null || !isFinite(r.chi) ? "-" : r.chi.toFixed(1)],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} className="min-h-40" />
      <Panel className="min-w-0">
        <PaneHeader label={t.chart}>
          <DownloadButton data={csv} filename="letter-frequency.csv" type="text/csv" c={c} />
          <CopyButton text={csv} c={c} />
        </PaneHeader>
        <div className="mb-3 flex flex-wrap gap-4 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden /> {t.yourText}
          </span>
          {latin && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-text-tertiary/40" aria-hidden /> {t.english}
            </span>
          )}
        </div>
        <div className="max-h-[32rem] space-y-1 overflow-auto" role="table" aria-label={t.chart}>
          {r.rows.map((x) => (
            <div key={x.ch} role="row" className="grid grid-cols-[2rem_1fr_7rem] items-center gap-2 text-sm">
              <span role="cell" className="font-mono font-semibold text-text-primary">
                {x.ch}
              </span>
              <span role="cell" className="relative h-4 min-w-0">
                {x.en !== undefined && <span className="absolute inset-y-0 start-0 rounded-sm bg-text-tertiary/25" style={{ width: `${(x.en / max) * 100}%` }} />}
                <span className="absolute inset-y-1 start-0 rounded-sm bg-brand-primary" style={{ width: `${(x.pct / max) * 100}%` }} />
              </span>
              <span role="cell" dir="ltr" className="text-end tabular-nums text-text-secondary">
                {x.n} · {x.pct.toFixed(1)}%
              </span>
            </div>
          ))}
          {!r.rows.length && <p className="text-sm text-text-tertiary">{t.empty}</p>}
        </div>
      </Panel>
      {latin && r.total >= 20 && r.shift && (
        <Panel className="min-w-0 space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.cipherTitle}</h2>
          <p className="text-sm text-text-secondary">{r.ic > 0.055 ? t.icEnglish : r.ic < 0.045 ? t.icRandom : t.icMixed}</p>
          {r.shift.shift ? (
            <>
              <p className="text-sm text-text-secondary">{fmt(t.shiftGuess, { n: r.shift.shift })}</p>
              <p dir="ltr" className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] text-text-primary">
                {decoded.slice(0, 2000)}
              </p>
            </>
          ) : (
            <p className="text-sm text-text-secondary">{t.noShift}</p>
          )}
        </Panel>
      )}
    </div>
  );
}
