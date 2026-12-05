"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_SRT, decodeEntities, serialize, stripTags, stripVttMarkup } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

type Opts = { brackets: boolean; parens: boolean; speakers: boolean; tags: boolean; music: boolean; dashes: boolean; caps: boolean; empty: boolean };

function cleanLine(line: string, o: Opts): string {
  let s = line;
  if (o.tags) s = decodeEntities(stripTags(stripVttMarkup(s)));
  if (o.brackets) s = s.replace(/\[[^\]]*\]/g, "");
  if (o.parens) s = s.replace(/\([^)]*\)/g, "");
  if (o.music) {
    // A line that is only music (lyrics between notes) goes; stray notes are removed.
    if (/^\s*(<[^>]+>)*\s*[♪♫♬♩#]/.test(s) && /[♪♫♬♩#]\s*(<\/[^>]+>)*\s*$/.test(s)) s = "";
    else s = s.replace(/[♪♫♬♩]+/g, "");
  }
  if (o.speakers) {
    // "JOHN:", "MAN 2:", "DR. SMITH:" or ">> NARRATOR:" at the start of a line (after a dialogue dash).
    s = s.replace(/^(\s*(?:<[^>]+>)*\s*-?\s*)(?:>>\s*)?[A-Z][A-Z0-9 .'&-]{0,30}\s*:(?!\d)\s*/, "$1");
    s = s.replace(/^(\s*-?\s*)>>\s*/, "$1");
  }
  if (o.caps && s === s.toUpperCase() && /[A-Z]{3}/.test(s)) s = s.toLowerCase().replace(/(^|[.!?]\s+|^-\s*)([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, "I");
  s = s.replace(/[ \t]{2,}/g, " ").trim();
  // A dash or tag left with nothing after it.
  if (/^(-|<[^>]+>|<\/[^>]+>|\s)*$/.test(s)) return "";
  return s;
}

export default function SubtitleCleaner({ t, c }: ToolProps) {
  const sub = useSubText();
  const [o, setO] = useState<Opts>({ brackets: true, parens: true, speakers: true, tags: false, music: true, dashes: false, caps: false, empty: true });
  const set = (k: keyof Opts) => (v: boolean) => setO((p) => ({ ...p, [k]: v }));

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    let changed = 0,
      removed = 0;
    const cues = [];
    for (const q of p.cues) {
      let lines = q.text.split("\n").map((l) => cleanLine(l, o)).filter((l) => l !== "");
      // Dialogue dashes go when asked, or when only one of two speakers is left.
      const lone = lines.length === 1 && q.text.split("\n").length > 1;
      if (o.dashes || lone) lines = lines.map((l) => l.replace(/^(\s*(?:<[^>]+>)*)-\s*/, "$1"));
      const text = lines.join("\n");
      if (text !== q.text) changed++;
      if (!text && o.empty) {
        removed++;
        continue;
      }
      cues.push({ ...q, text });
    }
    return { out: serialize(cues, p.format, { ids: true, header: p.header, blocks: p.blocks }), f: p.format, changed, removed, left: cues.length };
  }, [sub.parsed, o]);

  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.brackets} v={o.brackets} set={set("brackets")} />
        <Check label={t.parens} v={o.parens} set={set("parens")} />
        <Check label={t.speakers} v={o.speakers} set={set("speakers")} />
        <Check label={t.music} v={o.music} set={set("music")} />
        <Check label={t.tags} v={o.tags} set={set("tags")} />
        <Check label={t.dashes} v={o.dashes} set={set("dashes")} />
        <Check label={t.caps} v={o.caps} set={set("caps")} />
        <Check label={t.empty} v={o.empty} set={set("empty")} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="clean-in" />
        <SubOutput value={res?.out ?? ""} c={c} filename={outName(sub, "-clean", res?.f ?? "srt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
      {res && (
        <Stats>
          <Stat label={t.statChanged} value={res.changed} />
          <Stat label={t.statRemoved} value={res.removed} />
          <Stat label={t.statLeft} value={res.left} />
        </Stats>
      )}
    </div>
  );
}
