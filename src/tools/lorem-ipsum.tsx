"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Refresh } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, Presets, Segmented, usePresets, type ToolProps } from "./kit";
import { randomSeed, rng } from "./_text/text";

const W =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nulla gravida orci a odio nullam varius turpis et commodo pharetra est eros bibendum elit nec luctus magna felis sollicitudin mauris integer".split(
    " ",
  );

type Unit = "paragraphs" | "sentences" | "words" | "list";

export default function LoremIpsum({ t, c }: ToolProps) {
  const [n, setN] = useState<number | null>(3);
  const [unit, setUnit] = useState<Unit>("paragraphs");
  const [seed, setSeed] = useState(1);
  const [classic, setClassic] = useState(true);
  const [html, setHtml] = useState(false);

  const { text, parts } = useMemo(() => {
    const r = rng(seed);
    const pick = () => W[Math.floor(r() * W.length)];
    const sentence = () => {
      const k = 6 + Math.floor(r() * 10);
      const words = Array.from({ length: k }, pick);
      if (k > 9 && r() < 0.5) words[Math.floor(k / 2)] += ",";
      const s = words.join(" ");
      return s[0].toUpperCase() + s.slice(1) + ".";
    };
    const paragraph = () => Array.from({ length: 4 + Math.floor(r() * 4) }, sentence).join(" ");
    const k = Math.max(1, Math.min(1000, n || 1));
    let parts: string[];
    if (unit === "paragraphs") parts = Array.from({ length: k }, paragraph);
    else if (unit === "sentences") parts = [Array.from({ length: k }, sentence).join(" ")];
    else if (unit === "list") parts = Array.from({ length: k }, () => sentence().replace(/\.$/, ""));
    else parts = [Array.from({ length: k }, pick).join(" ")];
    if (classic) {
      const start = "Lorem ipsum dolor sit amet, consectetur adipiscing elit";
      if (unit === "words") parts[0] = start.replace(",", "").split(" ").concat(parts[0].split(" ")).slice(0, k).join(" ");
      else if (unit === "list") parts[0] = start;
      else parts[0] = parts[0].replace(/^[^.]*\./, start + ".");
    }
    if (unit === "words") parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
    const text = html
      ? unit === "list"
        ? `<ul>\n${parts.map((p) => `  <li>${p}</li>`).join("\n")}\n</ul>`
        : parts.map((p) => `<p>${p}</p>`).join("\n\n")
      : unit === "list"
        ? parts.map((p) => `- ${p}`).join("\n")
        : parts.join("\n\n");
    return { text, parts };
  }, [n, unit, seed, classic, html]);

  const words = text.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;

  const presets = usePresets(
    [
      { id: "headline", label: t.pHeadline ?? "Headline", hint: t.pHeadlineHint, values: { n: 8, unit: "words", html: false } },
      { id: "paragraph", label: t.pParagraph ?? "One paragraph", hint: t.pParagraphHint, values: { n: 1, unit: "paragraphs", html: false } },
      { id: "article", label: t.pArticle ?? "Article", hint: t.pArticleHint, values: { n: 5, unit: "paragraphs", html: false } },
      { id: "list", label: t.pList ?? "List", hint: t.pListHint, values: { n: 6, unit: "list", html: false } },
      { id: "html", label: "HTML", hint: t.pHtmlHint, values: { n: 5, unit: "paragraphs", html: true } },
    ],
    { n: [n, setN], unit: [unit, setUnit], html: [html, setHtml] },
  );

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="w-full" />
        <div className="w-32">
          <NumberField label={t.amount} value={n} onChange={setN} min={1} max={1000} />
        </div>
        <Field label={t.unit}>
          <Segmented
            label={t.unit}
            value={unit}
            onChange={setUnit}
            options={[
              { value: "paragraphs", label: t.paragraphs },
              { value: "sentences", label: t.sentences },
              { value: "words", label: t.words },
              { value: "list", label: t.list },
            ]}
          />
        </Field>
        <Check label={t.classic} v={classic} set={setClassic} />
        <Check label={t.html} v={html} set={setHtml} />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setSeed(randomSeed())}>
          <Refresh size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-secondary" aria-live="polite">
            {words.toLocaleString()} {t.words.toLowerCase()} · {text.length.toLocaleString()} {t.chars}
          </span>
          <div className="flex gap-1.5">
            <DownloadButton data={text} filename={html ? "lorem-ipsum.html" : "lorem-ipsum.txt"} c={c} />
            <CopyButton text={text} c={c} variant="primary" />
          </div>
        </div>
        {html ? (
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
            {text}
          </pre>
        ) : unit === "list" ? (
          <ul className="list-disc space-y-1 ps-6 text-[15px] leading-7 text-text-primary" lang="la">
            {parts.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        ) : (
          <div className="space-y-4 text-[15px] leading-7 text-text-primary" lang="la">
            {parts.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
