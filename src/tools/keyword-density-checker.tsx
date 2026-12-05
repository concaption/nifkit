"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Controls, DownloadButton, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { FreqTable } from "./_ai-writing/FreqTable";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ARTICLE } from "./_ai-writing/samples";
import { EN_STOP, htmlToText, looksLikeHtml, ngrams, toCsv, words } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";

type Mode = "auto" | "text" | "html";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function kwRegex(k: string) {
  return new RegExp(`(?<![\\p{L}\\p{N}])${k.trim().split(/\s+/).map(esc).join("[\\s\\-]+")}(?![\\p{L}\\p{N}])`, "giu");
}

export default function KeywordDensityChecker({ t, c }: ToolProps) {
  const [input, setInput] = useState(ARTICLE);
  const [mode, setMode] = useState<Mode>("auto");
  const [extras, setExtras] = useState(true);
  const [kws, setKws] = useState("remote work, communication, time zones");
  const [n, setN] = useState<"1" | "2" | "3">("1");
  const [stop, setStop] = useState(true);

  const src = useDeferredValue(input);
  const isHtml = mode === "html" || (mode === "auto" && looksLikeHtml(src));
  const doc = useMemo(() => {
    if (!isHtml || typeof DOMParser === "undefined") return null;
    return new DOMParser().parseFromString(src, "text/html");
  }, [isHtml, src]);
  const text = useMemo(() => (isHtml ? htmlToText(src, extras) : src), [isHtml, src, extras]);
  const total = useMemo(() => words(text).length, [text]);
  const first100 = useMemo(() => words(text).slice(0, 100).join(" "), [text]);
  const title = doc?.querySelector("title")?.textContent ?? "";
  const h1 = doc ? [...doc.querySelectorAll("h1")].map((h) => h.textContent ?? "").join(" ") : "";
  const desc = doc?.querySelector('meta[name="description" i]')?.getAttribute("content") ?? "";

  const keywords = useMemo(
    () =>
      [...new Set(kws.split(/[,\n;]/).map((k) => k.trim().toLocaleLowerCase()).filter(Boolean))].map((k) => {
        const re = kwRegex(k);
        const count = (text.match(re) ?? []).length;
        const len = k.split(/\s+/).length;
        const density = total ? (count * len) / total : 0;
        const inAt = (s: string) => {
          re.lastIndex = 0;
          return re.test(s);
        };
        return { k, count, density, first: inAt(first100), title: inAt(title), h1: inAt(h1), desc: inAt(desc) };
      }),
    [kws, text, total, first100, title, h1, desc],
  );

  const grams = useMemo(() => ngrams(text, +n, { stop: stop ? EN_STOP : null, minLen: 2, numbers: false }).filter((g) => g.count > 1 || +n === 1), [text, n, stop]);
  const unique = useMemo(() => new Set(words(text).map((w) => w.toLocaleLowerCase())).size, [text]);

  const status = (d: number, count: number) =>
    count === 0 ? { v: "default" as const, l: t.missing } : d < 0.005 ? { v: "info" as const, l: t.low } : d <= 0.025 ? { v: "success" as const, l: t.good } : d <= 0.03 ? { v: "warning" as const, l: t.highish } : { v: "error" as const, l: t.high };
  const yes = (b: boolean) => <span className={b ? "text-semantic-success" : "text-text-tertiary"}>{b ? t.yes : t.no}</span>;

  const csv = useMemo(
    () =>
      toCsv([
        [t.keyword, t.count, t.density, t.first100, ...(isHtml ? [t.inTitle, t.inH1, t.inDesc] : [])],
        ...keywords.map((k) => [k.k, k.count, (k.density * 100).toFixed(2) + "%", k.first ? t.yes : t.no, ...(isHtml ? [k.title ? t.yes : t.no, k.h1 ? t.yes : t.no, k.desc ? t.yes : t.no] : [])]),
        [],
        [n === "1" ? t.word : t.phrase, t.count, t.share],
        ...grams.slice(0, 500).map((g) => [g.term, g.count, total ? ((g.count * +n * 100) / total).toFixed(2) + "%" : "0%"]),
      ]),
    [keywords, grams, n, total, isHtml, t],
  );

  return (
    <div className="space-y-4">
      <TextInput value={input} set={setInput} c={c} label={t.content} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} accept=".txt,.md,.html,.htm,text/*" />
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "auto", label: isHtml && mode === "auto" ? t.autoHtml : t.auto },
            { value: "text", label: t.text },
            { value: "html", label: "HTML" },
          ]}
        />
        {isHtml && <Check label={t.extras} v={extras} set={setExtras} />}
        <div className="w-full">
          <Textarea label={t.keywords} value={kws} onChange={(e) => setKws(e.target.value)} rows={2} placeholder={t.keywordsPh} dir="auto" />
        </div>
      </Controls>

      <MiniStats
        items={[
          [t.totalWords, total.toLocaleString()],
          [t.uniqueWords, unique.toLocaleString()],
          [t.found, `${keywords.filter((k) => k.count).length} / ${keywords.length}`],
        ]}
      />

      {keywords.length > 0 && (
        <Panel className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{t.targetTitle}</p>
            <DownloadButton data={csv} filename="keyword-density.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
          </div>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-secondary">
                  <th className="py-2 pe-3 text-start font-medium">{t.keyword}</th>
                  <th className="py-2 pe-3 text-end font-medium">{t.count}</th>
                  <th className="py-2 pe-3 text-end font-medium">{t.density}</th>
                  <th className="py-2 pe-3 text-start font-medium">{t.status}</th>
                  <th className="py-2 pe-3 text-start font-medium">{t.first100}</th>
                  {isHtml && (
                    <>
                      <th className="py-2 pe-3 text-start font-medium">{t.inTitle}</th>
                      <th className="py-2 pe-3 text-start font-medium">{t.inH1}</th>
                      <th className="py-2 pe-3 text-start font-medium">{t.inDesc}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {keywords.map((k) => {
                  const s = status(k.density, k.count);
                  return (
                    <tr key={k.k} className="border-b border-border last:border-0">
                      <td className="py-2 pe-3 font-medium text-text-primary" dir="auto">
                        {k.k}
                      </td>
                      <td className="py-2 pe-3 text-end tabular-nums">{k.count}</td>
                      <td className="py-2 pe-3 text-end tabular-nums" dir="ltr">
                        {(k.density * 100).toFixed(2)}%
                      </td>
                      <td className="py-2 pe-3">
                        <Badge variant={s.v}>{s.l}</Badge>
                      </td>
                      <td className="py-2 pe-3">{yes(k.first)}</td>
                      {isHtml && (
                        <>
                          <td className="py-2 pe-3">{yes(k.title)}</td>
                          <td className="py-2 pe-3">{yes(k.h1)}</td>
                          <td className="py-2 pe-3">{yes(k.desc)}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{t.densityNote}</p>
        </Panel>
      )}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Segmented
            label={t.topPhrases}
            showLabel
            value={n}
            onChange={setN}
            options={[
              { value: "1", label: t.n1 },
              { value: "2", label: t.n2 },
              { value: "3", label: t.n3 },
            ]}
          />
          <Check label={t.stop} v={stop} set={setStop} />
        </div>
        <FreqTable
          rows={grams.map((g) => ({ term: g.term, count: g.count }))}
          total={total ? total / +n : 0}
          labels={{ rank: "#", term: n === "1" ? t.word : t.phrase, count: t.count, share: t.density, more: t.more, empty: fmt(t.empty, {}) }}
          step={50}
        />
      </Panel>
    </div>
  );
}
