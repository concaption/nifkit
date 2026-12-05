"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_VTT, stripVttMarkup, toSrt } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

export default function VttToSrt({ t, c }: ToolProps) {
  const sub = useSubText();
  const [keepFormatting, setKeepFormatting] = useState(true);
  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    let markup = 0;
    const cues = p.cues
      .map((cue) => {
        const text = stripVttMarkup(cue.text, !keepFormatting);
        if (text !== cue.text) markup++;
        return { start: cue.start, end: cue.end, text: text.replace(/[ \t]+\n/g, "\n").trim() };
      })
      .filter((cue) => cue.text);
    return {
      out: toSrt(cues),
      settings: p.cues.filter((x) => x.settings).length,
      blocks: p.blocks.length,
      markup,
      dropped: p.cues.length - cues.length,
    };
  }, [sub.parsed, keepFormatting]);
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.keepFormatting} v={keepFormatting} set={setKeepFormatting} />
        <p className="pb-2.5 text-xs text-text-tertiary">{t.formattingHint}</p>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} label={t.inLabel} sample={SAMPLE_VTT} id="vtt-in" />
        <SubOutput value={res?.out ?? ""} c={c} label={t.outLabel} filename={outName(sub, "", "srt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
      {res && (
        <Stats>
          <Stat label={t.statSettings} value={res.settings} />
          <Stat label={t.statBlocks} value={res.blocks} />
          <Stat label={t.statMarkup} value={res.markup} />
          <Stat label={t.statEmpty} value={res.dropped} />
        </Stats>
      )}
    </div>
  );
}
