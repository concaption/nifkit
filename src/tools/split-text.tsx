"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Check, Controls, CopyButton, download, DownloadButton, Field, fmt, type ToolProps } from "./kit";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ARTICLE } from "./_ai-writing/samples";
import { sentencesAt, words } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";

type Mode = "chars" | "words" | "tokens" | "sentences" | "lines" | "paragraphs";
const DEFAULTS: Record<Mode, number> = { chars: 2000, words: 500, tokens: 1000, sentences: 10, lines: 50, paragraphs: 3 };
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Rough token count for LLMs (about 4 characters per token in English; one per CJK character). */
function estTokens(s: string) {
  let n = 0;
  for (const m of s.matchAll(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)) {
    const w = m[0];
    if (CJK.test(w)) n += [...w].length;
    else if (/[\p{L}\p{N}]/u.test(w)) n += Math.max(1, Math.round([...w].length / 4));
    else n += 1;
  }
  return n;
}

type Unit = { text: string; w: number };

function units(text: string, mode: Mode, size: number): Unit[] {
  switch (mode) {
    case "words":
      return (text.match(/\s*\S+\s*/g) ?? []).map((x) => ({ text: x, w: 1 }));
    case "tokens":
    case "chars": {
      const out: Unit[] = [];
      for (const x of text.match(/\s*\S+\s*/g) ?? []) {
        const w = mode === "chars" ? [...x].length : estTokens(x);
        // A single word longer than a chunk is split by characters.
        if (mode === "chars" && w > size) {
          const cps = [...x];
          for (let i = 0; i < cps.length; i += size) out.push({ text: cps.slice(i, i + size).join(""), w: Math.min(size, cps.length - i) });
        } else out.push({ text: x, w });
      }
      return out;
    }
    case "sentences": {
      const ss = sentencesAt(text);
      return ss.map((s, i) => ({ text: text.slice(i === 0 ? 0 : s.start, i + 1 < ss.length ? ss[i + 1].start : text.length), w: 1 }));
    }
    case "lines":
      return (text.match(/[^\n]*\n|[^\n]+$/g) ?? []).map((x) => ({ text: x, w: 1 }));
    case "paragraphs":
      return (text.match(/[\s\S]+?(?:\n\s*\n|$)/g) ?? []).filter((x) => x.trim()).map((x) => ({ text: x, w: 1 }));
  }
}

function chunk(us: Unit[], size: number, overlap: number): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < us.length) {
    let w = 0;
    let j = i;
    while (j < us.length && (j === i || w + us[j].w <= size)) w += us[j++].w;
    out.push(us.slice(i, j).map((u) => u.text).join("").trim());
    if (j >= us.length) break;
    // Step back so the next chunk repeats about `overlap` units, but always move forward.
    let back = j;
    let ow = 0;
    while (overlap > 0 && back > i + 1 && ow + us[back - 1].w <= overlap) ow += us[--back].w;
    i = back;
  }
  return out.filter(Boolean);
}

/** Plain character slicing (no word boundaries). */
function sliceChars(text: string, size: number, overlap: number) {
  const cps = [...text];
  const out: string[] = [];
  const step = Math.max(1, size - overlap);
  for (let i = 0; i < cps.length; i += step) {
    out.push(cps.slice(i, i + size).join(""));
    if (i + size >= cps.length) break;
  }
  return out;
}

const SHOW = 60;

export default function SplitText({ t, c }: ToolProps) {
  const [text, setText] = useState(ARTICLE);
  const [mode, setMode] = useState<Mode>("words");
  const [size, setSize] = useState<number | null>(DEFAULTS.words);
  const [overlap, setOverlap] = useState<number | null>(0);
  const [whole, setWhole] = useState(true);
  const [usePrefix, setUsePrefix] = useState(false);
  const [prefix, setPrefix] = useState(t.prefixDefault);
  const [shown, setShown] = useState(SHOW);
  const deferred = useDeferredValue(text);

  const chunks = useMemo(() => {
    const s = Math.max(1, size ?? 1);
    const o = Math.min(Math.max(0, overlap ?? 0), s - 1);
    if (!deferred.trim()) return [];
    const raw = mode === "chars" && !whole ? sliceChars(deferred, s, o) : chunk(units(deferred, mode, s), s, o);
    return usePrefix && prefix ? raw.map((x, i) => `${fmt(prefix, { n: i + 1, total: raw.length })}\n${x}`) : raw;
  }, [deferred, mode, size, overlap, whole, usePrefix, prefix]);

  const sep = "\n\n----------\n\n";
  const all = chunks.join(sep);
  const avg = chunks.length ? Math.round(chunks.reduce((a, x) => a + [...x].length, 0) / chunks.length) : 0;
  const unitLabel = t[`u_${mode}`];

  async function zip() {
    const { default: JSZip } = await import("jszip");
    const z = new JSZip();
    const pad = String(chunks.length).length;
    chunks.forEach((x, i) => z.file(`part-${String(i + 1).padStart(pad, "0")}.txt`, x));
    download(await z.generateAsync({ type: "blob" }), "text-parts.zip");
  }

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} />
      <Controls>
        <Select
          label={t.splitBy}
          value={mode}
          onChange={(v) => {
            setMode(v as Mode);
            setSize(DEFAULTS[v as Mode]);
            setOverlap(0);
            setShown(SHOW);
          }}
          containerClassName="w-44"
          options={(["chars", "words", "tokens", "sentences", "lines", "paragraphs"] as Mode[]).map((m) => ({ value: m, label: t[`m_${m}`] }))}
        />
        <NumberField label={fmt(t.size, { u: unitLabel })} value={size} onChange={setSize} min={1} className="w-36" />
        <NumberField label={fmt(t.overlap, { u: unitLabel })} value={overlap} onChange={setOverlap} min={0} className="w-36" />
        {mode === "chars" && <Check label={t.whole} v={whole} set={setWhole} />}
        <Check label={t.usePrefix} v={usePrefix} set={setUsePrefix} />
        {usePrefix && (
          <Field label={t.prefix} hint={t.prefixHint} className="min-w-56 flex-1">
            <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} dir="auto" aria-label={t.prefix} />
          </Field>
        )}
      </Controls>
      {mode === "tokens" && <p className="text-[13px] text-text-secondary">{t.tokenNote}</p>}

      {chunks.length > 0 && (
        <>
          <MiniStats
            items={[
              [t.parts, chunks.length.toLocaleString()],
              [t.avgChars, avg.toLocaleString()],
              [t.totalWords, words(deferred).length.toLocaleString()],
              [t.totalTokens, `~${estTokens(deferred).toLocaleString()}`],
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={all} c={c} size="md" />
            <DownloadButton data={all} filename="text-parts.txt" c={c} size="md" label={t.downloadTxt} />
            <Button type="button" variant="secondary" className="gap-1.5" onClick={zip}>
              <Download size={15} aria-hidden="true" />
              {t.downloadZip}
            </Button>
          </div>
          <ol className="space-y-3">
            {chunks.slice(0, shown).map((x, i) => (
              <li key={i} className="panel min-w-0 space-y-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-text-primary">
                    {fmt(t.part, { n: i + 1 })}
                    <span className="ms-2 text-xs font-normal text-text-tertiary">{fmt(t.partInfo, { w: words(x).length, ch: [...x].length, tk: estTokens(x) })}</span>
                  </p>
                  <CopyButton text={x} c={c} />
                </div>
                <textarea readOnly value={x} rows={4} dir="auto" aria-label={fmt(t.part, { n: i + 1 })} className="field resize-y bg-surface-section text-[13px] leading-5" />
              </li>
            ))}
          </ol>
          {chunks.length > shown && (
            <Button type="button" variant="ghost" onClick={() => setShown((s) => s + SHOW * 3)}>
              {fmt(t.more, { n: chunks.length - shown })}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
