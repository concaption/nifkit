"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { MoreBtn } from "./_social/ui";
import { Check, Controls, Output, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Button } from "@/components/ui/Button";
import { FILLERS, fillBlankLines, fillerChar, tidyLines } from "./_social/format";
import { HASHTAG_RE, findHashtags } from "./_social/text";

type TagMode = "keep" | "end" | "remove";
const BULLET = String.fromCodePoint(0x2022);

function format(s: string, o: { filler: string; collapse: boolean; tags: TagMode; spacer: boolean; dedupe: boolean; max: number; bullets: boolean; tidy: boolean }) {
  let body = s.replace(/\r\n?/g, "\n");
  let tags: string[] = [];
  if (o.tags !== "keep") {
    tags = findHashtags(body);
    body = body.replace(HASHTAG_RE, "$1");
    // drop lines that only held hashtags, and spaces they left behind
    body = body.replace(/[ \t]{2,}/g, " ").replace(/^[ \t]+$/gm, "");
  } else if (o.dedupe || o.max > 0) {
    const seen = new Set<string>();
    let count = 0;
    body = body.replace(HASHTAG_RE, (m, pre: string, tag: string) => {
      const k = tag.toLocaleLowerCase();
      if ((o.dedupe && seen.has(k)) || (o.max > 0 && count >= o.max)) return pre;
      seen.add(k);
      count++;
      return m;
    });
  }
  if (o.bullets) body = body.replace(/^[ \t]*[-*+][ \t]+/gm, `${BULLET} `);
  if (o.tidy)
    body = body
      .replace(/[ \t]{2,}/g, " ")
      .replace(/[ \t]+([,.!?;:])/g, "$1")
      .replace(/([,!?;:])(?=[\p{L}])/gu, "$1 ");
  body = tidyLines(body, o.collapse);
  if (o.tags === "end" && tags.length) {
    if (o.dedupe) {
      const seen = new Set<string>();
      tags = tags.filter((x) => (seen.has(x.toLocaleLowerCase()) ? false : (seen.add(x.toLocaleLowerCase()), true)));
    }
    if (o.max > 0) tags = tags.slice(0, o.max);
    const ch = fillerChar(o.filler) || ".";
    const spacer = o.spacer ? `\n\n${ch}\n${ch}\n${ch}\n\n` : "\n\n";
    body = body + spacer + tags.map((x) => "#" + x).join(" ");
  }
  return fillBlankLines(body, fillerChar(o.filler));
}

export default function CaptionFormatter({ t, c }: ToolProps) {
  const [text, setText] = useState(t.example ?? "");
  const [filler, setFiller] = useState("braille");
  const [collapse, setCollapse] = useState(true);
  const [tags, setTags] = useState<TagMode>("end");
  const [spacer, setSpacer] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [max, setMax] = useState<number | null>(0);
  const [bullets, setBullets] = useState(true);
  const [tidy, setTidy] = useState(true);
  const [more, setMore] = useState(false);

  const out = text ? format(text, { filler, collapse, tags, spacer, dedupe, max: max ?? 0, bullets, tidy }) : "";
  const n = Array.from(out).length;
  const tagCount = findHashtags(out).length;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.hashtags}
          value={tags}
          onChange={(v) => setTags(v as TagMode)}
          options={[
            { value: "keep", label: t.tagsKeep },
            { value: "end", label: t.tagsEnd },
            { value: "remove", label: t.tagsRemove },
          ]}
          containerClassName="w-full sm:w-56"
        />
        <div className="flex h-10 items-center self-end">
          <MoreBtn open={more} set={setMore} c={c} />
        </div>
        {more && (
          <>
            <NumberField label={t.maxTags} value={max} onChange={setMax} min={0} max={100} hint={t.maxTagsHint} className="w-36" />
            <Select label={t.filler} value={filler} onChange={setFiller} options={FILLERS.map((f) => ({ value: f.value, label: t[f.key] }))} containerClassName="w-full sm:w-64" />
            <div className="flex flex-wrap gap-x-4">
              <Check label={t.dedupe} v={dedupe} set={setDedupe} />
              {tags === "end" && <Check label={t.spacer} v={spacer} set={setSpacer} />}
              <Check label={t.collapse} v={collapse} set={setCollapse} />
              <Check label={t.bullets} v={bullets} set={setBullets} />
              <Check label={t.tidy} v={tidy} set={setTidy} />
            </div>
          </>
        )}
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="min-w-0">
          <PaneHeader label={t.inputLabel} htmlFor="cap-in">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="cap-in" className="field min-h-72 resize-y" value={text} onChange={(e) => setText(e.target.value)} dir="auto" placeholder={t.placeholder} />
        </Panel>
        <Panel className="min-w-0">
          <Output value={out} c={c} label={t.outputLabel} rows={12} mono={false} filename="caption.txt" />
        </Panel>
      </div>

      <Stats>
        <Stat label={t.statChars} value={`${n.toLocaleString()} / 2,200`} hint={n > 2200 ? fmt(t.overBy, { n: n - 2200 }) : t.igLimit} />
        <Stat label={t.statTags} value={tagCount} />
        <Stat label={t.statLines} value={out ? out.split("\n").length : 0} />
      </Stats>

      {out && (
        <Panel>
          <p className="label">{t.foldTitle}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-text-primary" dir="auto">
            {Array.from(out).slice(0, 125).join("")}
            {n > 125 && <span className="text-text-tertiary"> ... {t.more}</span>}
          </p>
          <p className="mt-2 text-xs text-text-tertiary">{t.foldHint}</p>
        </Panel>
      )}
    </div>
  );
}
